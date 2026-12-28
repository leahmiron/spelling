# כאן כותבים: notes for whoever changes the app

A spelling (dictation) app in Hebrew for children in grades 1 to 8, made for Leah. The app says a word, the child writes
it, and the app shows where the mistakes are. Plain HTML, CSS and JavaScript: no framework and no build step for the
code. GitHub Pages serves `main` as it is, so a push to `main` updates https://leahmiron.github.io/spelling/.

## What Leah decided (28 December 2026)

- The Chromebook comes first, Android second. Text on screen is Hebrew only.
- A free computer voice, recorded ahead of time. Leah chose the voice "sara".
- A short sentence after each word. Full and defective spelling are both right.
- An extra י that many people write, such as שיגרתי, is not a mistake either.
- The child chooses a level on the first page and never a school grade. No grade is shown anywhere in the app, because it
  may influence the child. Grades belong only behind the scenes, as here.
- "Easier" and "harder" are buttons.
- After a mistake: the child's word above the right word with the wrong letters marked, then the child writes it again.
- No lists from parents or teachers, because there is no weekly dictation at school.
- The size of the word bank matters most, so keep adding words.

The name "כאן כותבים" was my suggestion, after the maths site "כאן חשבון".

## Files

| File | What it does |
|---|---|
| `index.html`, `style.css` | The four screens (first page, practice, words to repeat, about) and the look: a school notebook with a blue cover |
| `app.js` | Screens, sound, choosing words, typing, progress |
| `spell.js` | Compares what was written with the accepted spellings and explains the mistakes. Pure functions |
| `words.js` | **Generated.** All words with their level, sentence and recordings |
| `sw.js` | Keeps the app on the device for use without internet. `VERSION` and `SHELL` are **generated** |
| `audio/` | The recordings. The name of a file depends on voice, pronunciation and seed, so it never changes its content |
| `_dev/words/` | The word lists, one file for each level. **Words are changed here** |
| `_dev/voice/` | Pronunciations (`ipa.json`), corrections (`fixes.json`), other seeds (`seeds.json`), what the recogniser heard (`heard.json`) |
| `_dev/tools/` | The tools below. Each file explains itself at its top |
| `_dev/test/` | The tests |

## After any change

```
python3 _dev/tools/build.py                                   # new version number, or devices keep the old app
node --test _dev/test/spell.test.js
PLAYWRIGHT=/path/to/playwright node --test _dev/test/flow.test.cjs     # a real browser, about 20 seconds
```

## The word lists

One line for each word: `full spelling | other accepted spellings, with / between them | sentence`. For example:

```
שולחן|שלחן|האוכל כבר על השולחן.
```

- The full spelling follows the rules of the Academy of the Hebrew Language from 2017 (אימא, תוכנית, אמיתי, צוהריים). When
  in doubt, look in https://hebrew-academy.org.il/wp-content/uploads/klalei-haktiv-2017.pdf: most word lists are older.
- The defective spelling is the one that is written with niqqud: שֻׁלְחָן gives שלחן, סִפּוּר gives ספור. A ו that stays in the
  spelling with niqqud is not optional: אוֹכֵל and שׁוֹטֵר have no defective form. Mixed forms are accepted by themselves,
  because every ו or י that only the full form has is optional.
- Spellings that are not official are accepted too when about 1 writer in 50 or more uses them and few would call them a
  mistake: an added י (שיגרתי, ריצפה, מסיכה), a doubled ו or י (ווילון, מצויין), another letter (דוגמא, גלובאלי).
  `other_spellings.py` finds them. What hardly anyone writes (מיכתב) and what is known as a mistake (אצלינו, הסטוריה,
  אינטיליגנציה) stays a mistake.
- How `spell.js` reads an alternative: when it differs from the word only in ו and י, each letter that it leaves out or
  adds may be written or not. So the mixed form שיויון also allows שיוויון. Where the mixed form is another word, list the
  long one alone (מגוון|מגון/מיגוון, because מיגון is another word). Any other alternative (דוגמא) is a spelling of its own.
- The sentence has the word itself (letters such as ה or ב may be attached), nine words at most, and makes clear which
  word is meant: אור or עור, קנה or כנה.
- Levels: 1 to 3 short, common words that are written as they sound; 4 to 6 letters that sound the same (ט/ת, כ/ק, ח/כ,
  א/ע) and longer words; 7 to 10 patterns, rare roots, loan words and words from textbooks. Behind the scenes, level n is
  meant for grade n.
- No words that do not suit children, and no brand names.

## Adding words

The tools need Python with `blue-onnx`, `renikud-plus` and `faster-whisper`, and ffmpeg. The models are on
huggingface.co: `notmax123/BlueV3-onnx` (voice and pronunciation) and `ivrit-ai/whisper-large-v3-turbo-ct2` (listening).

1. Add lines to `_dev/words/L??.txt`, then `python3 _dev/tools/check_words.py` (with the two dictionaries it also finds
   typing mistakes).
2. `RENIKUD=…/frontend/renikud/model.onnx python _dev/tools/pronounce.py`
3. **Read the new pronunciations** with `pronunciations.py words` and `sentences`, then `compare`, `fit`, `variants` and
   `attached`. The machine is wrong in about one word of 10, mostly in words with two readings and in stress. Correct
   them in `_dev/voice/fixes.json`, and mind that a "sub" also changes the old words: before recording, see which old
   recordings would be made again. Then run `wiktionary.py words` and `sentences`, which compare the pronunciations
   with a dictionary that people wrote. It finds what nothing after it can: the recogniser writes o and u with the same
   letter, so a wrong o or u in a recording looks right to it.
4. `BLUE_MODEL=…/onnx BLUE_VOICE=…/voices/sara.json python _dev/tools/record.py`
5. `WHISPER=… python _dev/tools/listen.py words`, then `sentences`. Read the report at the end, and also
   `listen.py letters sentences`, which finds wrong vowels that the report misses.
6. Build, test, commit, push.
