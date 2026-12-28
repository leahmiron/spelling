"""For reading over the pronunciations before recording. Usage:
  pronunciations.py words 1,2,3        each word with its pronunciation, for these levels
  pronunciations.py sentences 1,2,3    the pronunciation of each sentence
  pronunciations.py compare            words that sound different alone and inside their sentence
  pronunciations.py fit                words whose letters and sounds do not go together
Corrections go into voice/fixes.json: "words" replaces the pronunciation of a word, "sub" is a search and replace."""
import re
import sys

from common import bare, holds, load_spoken
from spelling_sounds import line_up


def no_marks(p):
    return re.sub(r'[.,!?;:"]', '', p)


kind = sys.argv[1]
levels = [int(x) for x in sys.argv[2].split(',')] if len(sys.argv) > 2 else range(1, 11)
R = [r for r in load_spoken() if r['level'] in levels]
missing = [r['word'] for r in R if not r['say'] or not r['say_sentence']]
if missing:
    print('no pronunciation yet (run pronounce.py):', *missing)
    R = [r for r in R if r['say'] and r['say_sentence']]
n = 0
if kind == 'words':
    print(' ; '.join(f"{r['word']} {r['say']}" for r in R))
elif kind == 'sentences':
    for r in R:
        print(f"{r['level']}.{r['line']} {r['say_sentence']}")
elif kind == 'compare':
    def plain(p):
        return p.replace('ʔ', '')
    for r in R:
        tokens, sounds = bare(r['sentence']).split(), no_marks(r['say_sentence']).split()
        if len(tokens) != len(sounds):
            print('length', r['level'], r['line'], r['sentence'], r['say_sentence'])
            continue
        token, p = next((t, p) for t, p in zip(tokens, sounds) if holds(t, bare(r['word'])))
        a, b = plain(r['say']), plain(p)
        if a != b and not (b.replace('ˈ', '').endswith(a.replace('ˈ', '')) and b.endswith(a.lstrip('ˈ'))):
            n += 1
            print(f"{r['level']}.{r['line']} {r['word']} {r['say']} | {token} {p}")
    print(n, 'to look at')
elif kind == 'fit':
    for r in R:
        pairs = [(bare(r['word']), r['say'])]
        tokens, sounds = bare(r['sentence']).split(), no_marks(r['say_sentence']).split()
        if len(tokens) == len(sounds):
            pairs += zip(tokens, sounds)
        else:
            print('length', r['sentence'], r['say_sentence'])
        for text, p in pairs:
            price, _ = line_up(text, p)
            if price >= 1.3:
                n += 1
                print(r['level'], text, p, round(price, 1), '|', r['sentence'])
    print(n, 'to look at')
