"""For reading over the pronunciations before recording. Usage:
  pronunciations.py words 1,2,3        each word with its pronunciation, for these levels
  pronunciations.py sentences 1,2,3    the pronunciation of each sentence
  pronunciations.py compare            words that sound different alone and inside their sentence
  pronunciations.py fit                words whose letters and sounds do not go together
  pronunciations.py variants           the same written word, said differently in different places
  pronunciations.py attached           words with ה, ב and so on attached that do not end like the word alone
The last two list many good ones (words with two readings), and still find mistakes that the others miss.
Corrections go into voice/fixes.json: "words" replaces the pronunciation of a word, "sub" is a search and replace."""
import re
import sys
from collections import defaultdict

from common import PREFIX, bare, holds, load_spoken
from spelling_sounds import line_up


def no_marks(p):
    return re.sub(r'[.,!?;:"]', '', p)


def said(R):
    """Every written word of the lists and of the sentences: {word: {pronunciation: [where]}}. Without ʔ."""
    out = defaultdict(lambda: defaultdict(list))
    for r in R:
        out[bare(r['word'])][r['say'].replace('ʔ', '')].append('the word itself')
        tokens, sounds = bare(r['sentence']).split(), no_marks(r['say_sentence']).replace('ʔ', '').split()
        if len(tokens) == len(sounds):
            for token, p in zip(tokens, sounds):
                out[token][p].append(r['sentence'])
    return out


def ends_like(p, alone):
    """Does `p` end with the sounds and the stress of `alone`? ב, כ and פ may be soft after an attached letter."""
    soft = {'b': 'v', 'k': 'χ', 'p': 'f'}
    a, b = alone.replace('ˈ', ''), p.replace('ˈ', '')
    if len(b) < len(a) or b[len(b) - len(a) + 1:] != a[1:]:
        return False
    first = b[len(b) - len(a)]
    return soft.get(first, first) == soft.get(a[0], a[0]) and p[::-1].find('ˈ') == alone[::-1].find('ˈ')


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
elif kind == 'variants':
    for token, ways in sorted(said(R).items()):
        if len(ways) > 1:
            n += 1
            print(token, ' | '.join(f'{p} ({len(at)}: {at[-1]})' for p, at in ways.items()))
    print(n, 'to look at')
elif kind == 'attached':
    known = said(R)
    for token, ways in known.items():
        alone = [token[k:] for k in (1, 2) if len(token) > k + 1 and set(token[:k]) <= set(PREFIX) and token[k:] in known]
        for p, at in ways.items():
            if alone and not any(ends_like(p, q) for w in alone for q in known[w]):
                n += 1
                print(token, p, '|', ' / '.join(f"{w} {', '.join(known[w])}" for w in alone), '|', at[-1])
    print(n, 'to look at')
