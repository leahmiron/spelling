"""Records every word and sentence that has no recording yet. Usage: record.py [processes]
Writes audio/<first character>/<name>.mp3. Needs blue-onnx, ffmpeg and the BlueV3 model:
  BLUE_MODEL = the folder with the onnx files     BLUE_VOICE = the voice file (voices/sara.json)
About 0.4 s for each recording with 2 processes of 2 threads. It can be stopped and started again."""
import subprocess
import sys
import time
from multiprocessing import Pool

import numpy as np

from common import clip, clip_file, load_spoken, seed_of, setting
from volume import even_out


def start(model, voice):
    global tts, style
    from blue_onnx import load_text_to_speech, load_voice_style
    tts = load_text_to_speech(model)
    style = load_voice_style([voice])


def trim(x, rate):
    loud = np.flatnonzero(np.abs(x) > .01)
    return x[max(0, loud[0] - int(.03 * rate)):loud[-1] + int(.08 * rate)]


def one(say):
    from blue_onnx import limit_peak
    text = say if say[-1] in '.!?' else say + '.'
    x, _ = tts(text, lang='he', style=style, total_step=8, text_is_phonemes=True, seed=seed_of(say))
    x = trim(limit_peak(np.asarray(x, dtype=np.float32).reshape(-1)), tts.sample_rate)
    out = clip_file(clip(say))
    out.parent.mkdir(parents=True, exist_ok=True)
    part = out.with_suffix('.part')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(tts.sample_rate), '-ac', '1', '-i', '-',
                    '-af', 'loudnorm=I=-18:TP=-2', '-ar', '24000', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '48k',
                    '-map_metadata', '-1', '-f', 'mp3', str(part)], input=x.astype('<f4').tobytes(), check=True)
    even_out(part)
    part.replace(out)


if __name__ == '__main__':
    says = [s for r in load_spoken() for s in (r['say'], r['say_sentence'])]
    if None in says:
        sys.exit('some words have no pronunciation yet: run pronounce.py')
    todo = [s for s in dict.fromkeys(says) if not clip_file(clip(s)).exists()]
    t0 = time.time()
    if todo:
        with Pool(int(sys.argv[1]) if len(sys.argv) > 1 else 2, start, (setting('BLUE_MODEL'), setting('BLUE_VOICE'))) as pool:
            for n, _ in enumerate(pool.imap_unordered(one, todo, 2), 1):
                if n % 50 == 0:
                    print(n, '/', len(todo), round(time.time() - t0), 's', flush=True)
    print('done,', len(todo), 'new recordings', round(time.time() - t0), 's')
