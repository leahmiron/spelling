"""Finds spellings that people really use and that the app calls a mistake. Usage:
  other_spellings.py LIST [LIST ...]          each line of a list: a word, a space, how often it is written

The lists that were used: he_full.txt from github.com/hermitdave/FrequencyWords (film subtitles), and the Python package
wordfreq (web, news, books and more):
  python -c "import wordfreq as f; [print(w, x * 1e9) for w, x in f.get_frequency_dict('he', 'large').items()]" > wordfreq.txt

It looks for the word with ו or י added or doubled, with א for ה at the end, with an added א (in words of five letters
or more), and with ב for וו. It prints what could be read like the word, is refused by spell.js, and is written at least
once for every 50 times that the word is. Most of the lines are other words (עדין, עדיין) or mistakes worth learning
about (אצלינו). Read them, and add to _dev/words only what many people would not call a mistake: שיגרתי, מצויין, דוגמא.
Needs node."""
import json
import re
import subprocess
import sys
from collections import defaultdict

from common import SITE, bare, left_out, load_spoken
from spelling_sounds import line_up

SHARE = 1 / 50
skeleton = lambda t: re.sub('[וי]', '', t)
single = lambda t: re.sub('([וי])\\1+', r'\1', t)


def near(w):
    """The word with one letter in another way: דוגמא for דוגמה, גלובאלי for גלובלי, סנדביץ for סנדוויץ."""
    if w[-1] == 'ה':
        yield w[:-1] + 'א'
    for i in range(1, len(w)):
        if len(w) > 4:
            yield w[:i] + 'א' + w[i:]
        if w[i] == 'ב':
            yield w[:i] + 'וו' + w[i + 1:]
        if w[i:i + 2] == 'וו':
            yield w[:i] + 'ב' + w[i + 2:]


lists = []
for name in sys.argv[1:]:
    rows = (line.split() for line in open(name, encoding='utf-8'))
    lists.append({r[0]: float(r[1]) for r in rows if len(r) == 2})
if not lists:
    sys.exit(__doc__)
words = load_spoken()
wanted, alike = {skeleton(bare(w['word'])) for w in words}, defaultdict(set)
for t in set().union(*lists):
    if skeleton(t) in wanted:
        alike[skeleton(t)].add(t)

found = []
for w in words:
    word = bare(w['word'])
    price = line_up(word, w['say'])[0]
    more = {t for t in alike[skeleton(word)] if left_out(t, word) or single(t) == single(word)}
    for t in (more | set(near(word))) - {word}:
        share = max(known.get(t, 0) / known.get(word, 1) if known.get(t, 0) >= 2 else 0 for known in lists)
        silent = .01 if t in more and single(t) != single(word) else .21      # a letter that is not heard costs .2
        if share >= SHARE and line_up(t, w['say'])[0] <= price + silent:
            found.append((share, w, t))
ask = ('const { check } = require(process.argv[1]); const list = JSON.parse(require("fs").readFileSync(0));'
       'console.log(JSON.stringify(list.map(([t, word, others]) => check(t, word, others).ok)));')
right = subprocess.run(['node', '-e', ask, str(SITE / 'spell.js')], capture_output=True, text=True, check=True,
                       input=json.dumps([(t, w['word'], w['others']) for _, w, t in found])).stdout
refused = [f for f, ok in zip(found, json.loads(right)) if not ok]
for share, w, t in sorted(refused, key=lambda f: -f[0]):
    print(f"{100 * share:8.1f}%  L{w['level']:02d}:{w['line']:<4} {w['word']} {t}")
print(len(refused), 'spellings')
