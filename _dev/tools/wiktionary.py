"""Compares the pronunciations with the Hebrew Wiktionary, whose headings are written with vowel marks. Usage:
  wiktionary.py words|sentences FILE      FILE: data/train.parquet of OzLabs/hebrew-wiktionary-articles on huggingface.co
  wiktionary.py unknown FILE              prints the words of the bank that it does not have
Prints the words that are said in a way that fits none of the headings with the same letters. Needs pyarrow.

This is the only check here that does not come from the machine that made the pronunciations. It knows about 60% of the
words, says nothing about stress, and a line in the report is not always a mistake: a heading may be another word, or
the way that nobody speaks (הֵחְלִיט)."""
import re
import sys
from collections import defaultdict

from common import PREFIX, bare, load_spoken

VOWEL = {'ְ': 'e?', 'ֱ': 'e', 'ֲ': 'a', 'ֳ': 'o', 'ִ': 'i', 'ֵ': 'ej?', 'ֶ': 'e',
         'ַ': 'a', 'ָ': '[ao]', 'ֹ': 'o', 'ֺ': 'o', 'ֻ': 'u', 'ׇ': 'o'}
SOUND = {'א': '', 'ב': 'v', 'ג': 'ɡ', 'ד': 'd', 'ה': 'h', 'ו': 'v', 'ז': 'z', 'ח': 'χ', 'ט': 't', 'י': 'j', 'כ': 'χ', 'ך': 'χ',
         'ל': 'l', 'מ': 'm', 'ם': 'm', 'נ': 'n', 'ן': 'n', 'ס': 's', 'ע': '', 'פ': 'f', 'ף': 'f', 'צ': 'ts', 'ץ': 'ts', 'ק': 'k',
         'ר': 'ʁ', 'ש': 'ʃ', 'ת': 't'}
HARD = {'ב': 'b', 'כ': 'k', 'ך': 'k', 'פ': 'p', 'ף': 'p'}
FOREIGN = {'ג': 'dʒ', 'ז': 'ʒ', 'צ': 'tʃ', 'ץ': 'tʃ'}
DOT, SIN = 'ּ', 'ׂ'


def pattern(marked):
    """A regular expression for the ways to say a word that is written with vowel marks."""
    parts = re.findall("([א-ת])([֑-ׇ]*)(['׳]?)", marked)

    def vowel(i):
        return next((VOWEL[m] for m in parts[i][1] if m in VOWEL), '')

    def vav(i):                                     # is letter i a ו that only carries the vowel of the letter before it?
        if not 0 < i < len(parts) or parts[i][0] != 'ו':
            return ''
        v = vowel(i)
        if v == 'o' and not vowel(i - 1):
            return 'o'
        if not v and DOT in parts[i][1] and not vowel(i - 1) and not vav(i + 1):
            return 'u'
        return ''

    out = ''
    for i, (letter, marks, foreign) in enumerate(parts):
        last, v = i == len(parts) - 1, vowel(i)
        before = vowel(i - 1) if i else ''
        if vav(i):
            out += vav(i)
        elif letter == 'ו' and not marks and before == 'o':
            pass
        elif letter == 'י' and not v and not vav(i + 1) and (before[:1] in ('i', 'e') and before != 'e?' or parts[i + 1:] and parts[i + 1][0] == 'ו' and i == len(parts) - 2):
            out += 'j?'
        elif last and v == 'a' and letter in 'חעה':
            out += 'a' + SOUND[letter] + ('?' if letter == 'ה' else '')
        elif letter == 'ה' and not v and not vav(i + 1):
            out += 'h?' if DOT in marks or not last else ''
        else:
            sound = FOREIGN.get(letter) if foreign else HARD.get(letter) if DOT in marks else None
            out += (sound or ('s' if SIN in marks else SOUND[letter])) + v
    return out


def headings(path):
    import pyarrow.parquet as pq
    found = defaultdict(dict)
    table = pq.read_table(path, columns=['title', 'section']).to_pydict()
    for title, section in zip(table['title'], table['section']):
        for marked in re.split('[,/;]| או ', section or ''):
            marked = marked.strip(' =')
            if re.search('[ְ-ׇּ]', marked) and ' ' not in marked and '־' not in marked:
                for key in {bare(title), bare(re.sub('[֑-ׇ]', '', marked))}:
                    found[key][marked] = pattern(marked)
    return found


ATTACHED = {'ה': 'h[ae]', 'ו': '(?:v[eai]|u)', 'ב': '[bv][aei]?', 'ל': 'l[aei]', 'כ': '[kχ][aei]?', 'מ': 'm[ei]', 'ש': 'ʃe'}
SOFT = {'b': '[bv]', 'v': '[bv]', 'k': '[kχ]', 'χ': '[kχ]', 'p': '[pf]', 'f': '[pf]'}


def ways_of(text, known, attached):
    """The headings with these letters. If there are none, also after one or two attached letters such as ה or וב."""
    if text in known:
        return known[text]
    for n in (1, 2) if attached else ():
        rest = text[n:]
        if len(rest) > 2 and rest in known and set(text[:n]) <= set(PREFIX):
            before = ''.join(ATTACHED[c] for c in text[:n])
            return {m: before + SOFT.get(p[:1], p[:1]) + p[1:] for m, p in known[rest].items()}
    return {}


def plain(say):
    return re.sub('[ˈʔ.,!?;:"]', '', say)


def fits(say, ways):
    return any(re.fullmatch(w, say) for w in ways)


if __name__ == '__main__':
    kind, known = sys.argv[1], headings(sys.argv[2])
    if kind == 'unknown':
        print(' ; '.join(f"{r['word']} {r['say']}" for r in load_spoken() if not any(bare(s) in known for s in [r['word'], *r['others']])))
        sys.exit()
    seen, odd, total = set(), 0, 0
    for r in load_spoken():
        if kind == 'words':
            pairs = [(r['word'], r['say'], [r['word'], *r['others']])]
        else:
            text, say = bare(r['sentence']).split(), r['say_sentence'].split()
            pairs = [(t, s, [t]) for t, s in zip(text, say)] if len(text) == len(say) else []
        for text, say, spellings in pairs:
            if (text, plain(say)) in seen:
                continue
            seen.add((text, plain(say)))
            ways = {m: p for s in spellings for m, p in ways_of(bare(s), known, kind == 'sentences').items()}
            if not ways:
                continue
            total += 1
            if not fits(plain(say), ways.values()):
                odd += 1
                print(f"L{r['level']:<2} {text} | {say} | {' '.join(ways)}" + (f" | {r['sentence']}" if kind == 'sentences' else ''))
    print(odd, 'of', total, 'that Wiktionary knows, out of', len(seen))
