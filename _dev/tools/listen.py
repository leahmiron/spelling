"""Listens to the recordings with a speech recogniser and reports what does not match the text. Usage:
  listen.py words|sentences [processes]    listens to what was not checked yet, writes voice/heard.json
  listen.py report words|sentences         prints the recordings that sound different from the text
  listen.py alone words|sentences          listens again to those, each one with silence around it
  listen.py letters words|sentences        prints words that were heard with other letters than the text
Needs faster-whisper, ffmpeg and the ivrit-ai turbo model (folder in WHISPER). About 1 s for each recording.

The report compares only the skeleton of consonants, because words that sound the same are written in different ways.
So it misses wrong vowels: "letters" finds many of those (קוראים heard for קורים), next to many good recordings.
A line in the report is not always a bad recording. After judging one as good, add its name to voice/heard_ok.json.
For a bad one: correct its pronunciation in voice/fixes.json, or give it another seed in voice/seeds.json."""
import re
import subprocess
import sys
import time
from difflib import SequenceMatcher
from multiprocessing import Pool

from common import VOICE, bare, clip, clip_file, load_spoken, read_json, setting, write_json

HEARD, FINE = VOICE / 'heard.json', VOICE / 'heard_ok.json'
RATE = 16000


def bones(text):
    text = bare(text).translate(str.maketrans('ךםןףץ', 'כמנפצ'))
    return re.sub('[אעהוי ]', '', text).translate(str.maketrans('טקחס', 'תככש'))


def distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        corner, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            corner, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, corner + (x != y))
    return row[-1]


def differences(kind):
    heard, fine, out = read_json(HEARD, {}), set(read_json(FINE, [])), []
    for r in load_spoken():
        say, text = (r['say'], r['word']) if kind == 'words' else (r['say_sentence'], r['sentence'])
        name = clip(say)
        if name in heard and name not in fine:
            d = distance(bones(text), bones(heard[name]))
            if d:
                out.append((d / max(1, len(bones(text))), r['level'], text, say, heard[name], name))
    return sorted(out, key=lambda x: (-x[0], x[1]))


def other_letters(kind):
    """The words that were heard with other letters, not counting ו and י."""
    heard, fine, out = read_json(HEARD, {}), set(read_json(FINE, [])), []
    plain = str.maketrans('', '', 'וי ')
    for r in load_spoken():
        say, text = (r['say'], r['word']) if kind == 'words' else (r['say_sentence'], r['sentence'])
        if clip(say) not in heard or clip(say) in fine:
            continue
        a, b = bare(text).split(), bare(heard[clip(say)]).split()
        for op, i, j, k, l in SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
            was, now = ' '.join(a[i:j]), ' '.join(b[k:l])
            if op != 'equal' and was.translate(plain) != now.translate(plain):
                out.append((r['level'], was, now, say, text))
    return out


def start(folder):
    global model
    from faster_whisper import WhisperModel
    model = WhisperModel(folder, device='cpu', compute_type='int8', cpu_threads=2)


def sound(name):
    import numpy as np
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(clip_file(name)), '-ar', str(RATE), '-ac', '1', '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def group(job):
    """Puts several recordings in one stretch of 29 seconds, which is what the recogniser reads at a time, and gives
    each word that was heard to the recording that was playing then."""
    import numpy as np
    names, gap = job
    parts, at, slots = [np.zeros(int(RATE * .3), np.float32)], int(RATE * .3), []
    for name in names:
        x = sound(name)
        slots.append((name, at / RATE, (at + len(x)) / RATE))
        parts += [x, np.zeros(int(RATE * gap), np.float32)]
        at += len(x) + int(RATE * gap)
    found, _ = model.transcribe(np.concatenate(parts), language='he', beam_size=5, condition_on_previous_text=False, word_timestamps=True)
    got = {name: [] for name in names}
    for piece in found:
        for w in piece.words:
            middle = (w.start + w.end) / 2
            name = min(slots, key=lambda s: 0 if s[1] - .25 <= middle <= s[2] + .35 else min(abs(middle - s[1]), abs(middle - s[2])))[0]
            got[name].append(w.word.strip())
    return {name: ' '.join(words) for name, words in got.items()}


def groups(names, gap):
    """At most 14 recordings and 29 seconds in each group. An MP3 of 48 kbit/s has 6,000 bytes for each second."""
    job, length = [], .3
    for name in names:
        seconds = clip_file(name).stat().st_size / 6000 + gap
        if job and (len(job) == 14 or length + seconds > 29):
            yield job, gap
            job, length = [], .3
        job.append(name)
        length += seconds
    if job:
        yield job, gap


if __name__ == '__main__':
    mode, kind = (sys.argv[1], sys.argv[2]) if sys.argv[1] in ('report', 'alone', 'letters') else ('new', sys.argv[1])
    if mode == 'letters':
        for level, was, now, say, text in other_letters(kind):
            print(f'L{level:<2} {was} > {now} | {say}' + (f' | {text}' if kind == 'sentences' else ''))
        sys.exit()
    if mode != 'report':
        heard = read_json(HEARD, {})
        if mode == 'alone':
            jobs = [([x[5]], 1.5) for x in differences(kind)]
        else:
            names = dict.fromkeys(clip(r['say'] if kind == 'words' else r['say_sentence']) for r in load_spoken())
            jobs = list(groups([n for n in names if n not in heard and clip_file(n).exists()], .75))
        t0 = time.time()
        with Pool(int(sys.argv[2 if mode == 'new' else 3]) if len(sys.argv) > (2 if mode == 'new' else 3) else 2, start, (setting('WHISPER'),)) as pool:
            for n, got in enumerate(pool.imap_unordered(group, jobs), 1):
                heard.update(got)
                write_json(HEARD, heard)
                print(n, '/', len(jobs), 'groups', round(time.time() - t0), 's', flush=True)
        print('done')
    found = differences(kind)
    print(len(found), 'to look at')
    for share, level, text, say, was, name in found:
        print(f'{share:.2f} L{level:<2} {text} | {say} | {was} | {name}')
