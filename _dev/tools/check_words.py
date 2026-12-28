"""Checks the word lists. Usage: check_words.py [frequency list] [Hspell index.dic]

Finds: words that appear twice, a sentence without its word or with two words of the bank, long sentences, odd
characters, and other spellings that are not just the full spelling without some ו or י (allowed, but worth a look).
With the two lists it also prints every word that neither of them knows, which is how typing mistakes show up:
  he_50k.txt  from github.com/hermitdave/FrequencyWords      index.dic  from the npm package dictionary-he"""
import re
import sys
from collections import Counter

from common import PREFIX, bare, holds, left_out, load_words

words = load_words()
notes = 0


def say(kind, w, more=''):
    global notes
    notes += 1
    print(f"{kind:9} L{w['level']:02d}:{w['line']:<4} {w['word']} {more}")


seen, sentences = {}, {}
for w in words:
    if not re.fullmatch("[א-ת'׳]+", w['word']):
        say('letters', w)
    for form in {w['word'], *w['others']}:
        if form in seen:
            say('twice', w, f"{form} = L{seen[form]['level']:02d} {seen[form]['word']}")
        else:
            seen[form] = w
    for o in w['others']:
        if not left_out(w['word'], o):
            say('other', w, o)
    if not any(holds(t, bare(w['word'])) for t in bare(w['sentence']).split()):
        say('sentence', w, w['sentence'])
    if sentences.setdefault(bare(w['sentence']), w) is not w:
        say('shared', w, f"{w['sentence']} = {sentences[bare(w['sentence'])]['word']}")
    if len(w['sentence'].split()) > 9:
        say('long', w, w['sentence'])
    if not re.search('[.!?]$', w['sentence']):
        say('ending', w, w['sentence'])
print(dict(Counter(w['level'] for w in words)), len(words), 'words,', notes, 'notes')

if len(sys.argv) > 2:
    known = {line.split()[0] for line in open(sys.argv[1], encoding='utf-8')}
    known |= {line.split('/')[0].strip() for line in open(sys.argv[2], encoding='utf-8')}

    def is_known(t):
        if t in known:
            return True
        return any(set(t[:k]) <= set(PREFIX) and (t[k:] in known or t[k:].startswith('וו') and t[k + 1:] in known)
                   for k in range(1, min(4, len(t) - 1)))

    print('--- not in the lists')
    told = set()
    for w in words:
        for t in [bare(w['word']), *bare(w['sentence']).split()]:
            if t not in told and not is_known(t):
                told.add(t)
                print(f"L{w['level']:02d}:{w['line']:<4} {t} | {w['sentence']}")
