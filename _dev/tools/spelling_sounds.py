"""Which sound does each letter of a word have? The app needs it to say truthfully that two letters sound the same:
ב and ו only where the ב is soft, ק and כ only where the כ is hard."""
import re

SOUNDS = {'א': 'ʔ', 'ב': 'b v', 'ג': 'ɡ dʒ', 'ד': 'd', 'ה': 'h', 'ו': 'v o u', 'ז': 'z ʒ', 'ח': 'χ', 'ט': 't', 'י': 'j i e',
          'כ': 'k χ', 'ך': 'k χ', 'ל': 'l', 'מ': 'm', 'ם': 'm', 'נ': 'n', 'ן': 'n', 'ס': 's', 'ע': 'ʔ', 'פ': 'p f', 'ף': 'p f',
          'צ': 'ts tʃ', 'ץ': 'ts tʃ', 'ק': 'k', 'ר': 'ʁ', 'ש': 'ʃ s', 'ת': 't'}
SOUNDS = {letter: set(s.split()) for letter, s in SOUNDS.items()}
SOFT = {'ב': 'v', 'כ': 'χ', 'ך': 'χ', 'ש': 's', 'ו': 'v'}
MISFIT = 3                          # the price of a letter without a sound, or a sound without a letter


def line_up(word, say):
    """Returns (price, the sound of each letter or ''). A price of about 1.3 or more means that they do not fit."""
    letters = [c for c in word if 'א' <= c <= 'ת']
    together = 'ts|dʒ' if 'תש' in word else 'ts|tʃ|dʒ'              # in תשובה these are two sounds
    sounds = re.findall(together + r'|[^ˈ\s.,!?]', say)
    n, m = len(letters), len(sounds)
    D = [[(1e9, None)] * (m + 1) for _ in range(n + 1)]
    D[0][0] = (0, None)
    for i in range(n + 1):
        for j in range(m + 1):
            ways = [D[i][j]]
            if i and j and sounds[j - 1] in SOUNDS[letters[i - 1]]:
                ways.append((D[i - 1][j - 1][0], 'both'))
            if i:
                ways.append((D[i - 1][j][0] + (.2 if letters[i - 1] in 'אהעוי' else MISFIT), 'letter'))
            if j:
                s = sounds[j - 1]
                ways.append((D[i][j - 1][0] + (0 if s in 'aeiou' else .1 if s == 'ʔ' else .5 if s == 'j' else MISFIT), 'sound'))
            if i or j:
                D[i][j] = min(ways, key=lambda x: x[0])
    out, i, j = [''] * n, n, m
    while i or j:
        way = D[i][j][1]
        if way == 'both':
            i, j = i - 1, j - 1
            out[i] = sounds[j]
        elif way == 'letter':
            i -= 1
        else:
            j -= 1
    return D[n][m][0], out


def soft_letters(word, say):
    """'1' for each letter with its soft sound (ב = v, כ = kh, ש = s, ו = v), '0' for the others."""
    letters = [c for c in word if 'א' <= c <= 'ת']
    return ''.join('1' if SOFT.get(c) == s else '0' for c, s in zip(letters, line_up(word, say)[1]))
