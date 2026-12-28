"""Shared by all the tools: where things are, reading the word lists, and the name of each recording."""
import hashlib
import json
import os
import re
import sys
from pathlib import Path

DEV = Path(__file__).resolve().parents[1]
SITE = DEV.parent
WORDS = DEV / 'words'
VOICE = DEV / 'voice'
SPEAKER = 'sara'                    # the voice that Leah chose
PREFIX = 'והבכלמש'                  # letters that can be attached before a word


def setting(name):
    """A folder or file of a model, given in an environment variable."""
    value = os.environ.get(name, '')
    if not value or not Path(value).exists():
        sys.exit(f'{name} should hold the path of a model. See _dev/CLAUDE.md, "Adding words".')
    return value


def read_json(path, otherwise):
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else otherwise


def write_json(path, data):
    """One entry per line, sorted, so that a change shows up as a small difference in git."""
    text = json.dumps(data, ensure_ascii=False, indent=0, sort_keys=True)
    part = path.with_suffix('.part')
    part.write_text(text + '\n', encoding='utf-8')
    part.replace(path)


def load_words(folder=WORDS):
    """The lines of L01.txt to L10.txt:  full spelling | other accepted spellings, with / between them | sentence"""
    out = []
    for level in range(1, 11):
        f = Path(folder) / f'L{level:02d}.txt'
        for n, line in enumerate(f.read_text(encoding='utf-8').splitlines(), 1):
            if not line.strip():
                continue
            parts = [p.strip() for p in line.split('|')]
            if len(parts) != 3:
                raise ValueError(f'{f.name}:{n}: {line}')
            word, others, sentence = parts
            others = [a.strip() for a in others.split('/') if a.strip() and a.strip() != word]
            out.append(dict(level=level, line=n, word=word, others=others, sentence=sentence))
    return out


def bare(text):
    """Only Hebrew letters and spaces."""
    return re.sub('[^א-ת ]', '', text.replace('־', ' ').replace('-', ' '))


def holds(token, word):
    """Is `token` the word itself, perhaps with letters such as ה or וב attached before it?"""
    if token == word:
        return True
    for w in (word, 'ו' + word if word[0] == 'ו' else word):        # a ו that opens a word is doubled after a prefix
        if token.endswith(w) and set(token[:-len(w)]) <= set(PREFIX):
            return True
    return False


def left_out(full, short):
    """Can `short` be made from `full` by leaving out only ו and י?"""
    i = 0
    for c in full:
        if i < len(short) and short[i] == c:
            i += 1
        elif c not in 'וי':
            return False
    return i == len(short)


def load_spoken():
    """The words, each with the pronunciation of the word ('say') and of its sentence ('say_sentence').
    The machine's pronunciations are in voice/ipa.json; voice/fixes.json corrects them."""
    raw = read_json(VOICE / 'ipa.json', {})
    fixes = read_json(VOICE / 'fixes.json', {'sub': [], 'words': {}})
    rules = [(re.compile(a), b) for a, b in fixes['sub']]

    def fixed(text):
        p = raw.get(text)
        if p is None:
            return None
        for a, b in rules:
            p = a.sub(b, p)
        return p.strip()

    out = []
    for w in load_words():
        say = fixes['words'].get(w['word'])
        if not say:
            say = fixed(w['word'])
            if say and w['level'] >= 7 and w['word'].endswith('יות') and say.endswith('ijˈot'):
                say = say[:-3] + 'ˈut'                              # קיצוניות and the like are not plurals
        out.append(dict(w, say=say, say_sentence=fixed(w['sentence'])))
    return out


_seeds = read_json(VOICE / 'seeds.json', {})


def seed_of(say):
    return _seeds.get(say, 7)


def clip(say):
    """The name of a recording. It depends on the voice, the pronunciation and the seed, so a recording that
    changes gets a new name, and the app may keep the old ones on the device for good."""
    return hashlib.sha1(f'{SPEAKER}|{say}|{seed_of(say)}'.encode()).hexdigest()[:10]


def clip_file(name):
    return SITE / 'audio' / name[0] / f'{name}.mp3'
