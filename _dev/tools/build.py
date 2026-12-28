"""Puts the site together: words.js, and in sw.js the list of files that the app keeps for use without internet.
Run it after any change to the words, the recordings or the app itself, so that devices get the new version."""
import hashlib
import json
import re

from common import SITE, clip, clip_file, load_spoken
from spelling_sounds import soft_letters

HEAD = '''// Made by _dev/tools/build.py from _dev/words. Do not edit by hand.
// [word, other accepted spellings, sentence, level, recording of the word, recording of the sentence, letters with a soft sound]
const WORDS = [
'''

rows, used, missing = [], set(), []
for r in load_spoken():
    names = [clip(r['say']), clip(r['say_sentence'])]
    for n in names:
        used.add(clip_file(n))
        if not clip_file(n).exists():
            missing.append(r['word'])
    rows.append([r['word'], '/'.join(r['others']), r['sentence'], r['level'], *names, soft_letters(r['word'], r['say'])])
if missing:
    raise SystemExit(f'{len(missing)} recordings are missing (run record.py): {missing[:10]}')
for f in (SITE / 'audio').rglob('*.mp3'):
    if f not in used:
        f.unlink()
        print('removed a recording that no word uses:', f.name)
(SITE / 'words.js').write_text(HEAD + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in rows) + '\n];\n', encoding='utf-8')

shell = ['./', 'index.html', 'style.css', 'app.js', 'spell.js', 'words.js', 'manifest.webmanifest']
shell += sorted(str(p.relative_to(SITE)) for d in ('fonts', 'icons') for p in (SITE / d).iterdir())
version = hashlib.sha1(b''.join((SITE / f).read_bytes() for f in shell if f != './')).hexdigest()[:8]
sw = (SITE / 'sw.js').read_text(encoding='utf-8')
sw = re.sub("const VERSION = '.*?';", f"const VERSION = '{version}';", sw)
sw = re.sub(r'const SHELL = \[.*?\];', 'const SHELL = ' + json.dumps(shell).replace('"', "'") + ';', sw, flags=re.S)
(SITE / 'sw.js').write_text(sw, encoding='utf-8')
print(len(rows), 'words,', len(used), 'recordings,', round(sum(f.stat().st_size for f in used) / 1e6, 1), 'MB, version', version)
