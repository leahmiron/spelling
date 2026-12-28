const test = require('node:test');
const assert = require('node:assert');
const { readFileSync } = require('node:fs');
const { check, explain, patterns, place } = require('../../spell.js');
const WORDS = new Function(readFileSync(require.resolve('../../words.js'), 'utf8') + 'return WORDS;')();
const kinds = r => r.cells.map(c => c.kind).join(' ');
const bad = r => r.cells.filter(c => !['ok', 'opt'].includes(c.kind)).map(c => `${c.w || '-'}>${c.r || '-'}`).join(' ');

test('full and defective spelling are both right, also mixed', () => {
  for (const t of ['שולחן', 'שלחן']) assert.ok(check(t, 'שולחן', ['שלחן']).ok, t);
  for (const t of ['לוויין', 'לוין', 'לויין', 'לווין']) assert.ok(check(t, 'לוויין', ['לוין']).ok, t);
  assert.ok(check('שולחן', 'שולחן', ['שלחן']).exact);
  assert.ok(!check('שלחן', 'שולחן', ['שלחן']).exact);
});
test('without a listed defective form a missing vav is a mistake', () => {
  const r = check('שען', 'שעון', []);
  assert.ok(!r.ok); assert.equal(bad(r), '->ו');
});
test('an added letter that many people write is right too', () => {
  assert.ok(check('שיגרתי', 'שגרתי', ['שיגרתי']).ok);
  assert.ok(!check('שיגרתי', 'שגרתי', ['שיגרתי']).exact);
  assert.ok(!check('שיגרתי', 'שגרתי', []).ok);
  assert.ok(!check('שגירתי', 'שגרתי', ['שיגרתי']).ok);
  // beside another mistake the added letter is still fine, and the sounds of the other letters are still known
  const r = check('שיגרטי', 'שגרתי', ['שיגרתי']);
  assert.equal(bad(r), 'ט>ת');
  assert.deepEqual(r.cells.filter(c => c.more).map(c => c.w), ['י']);
  assert.deepEqual(explain(r.cells, '00000'), ['כותבים ת ולא ט. הן נשמעות אותו דבר.']);
  // no added letter: nothing about it
  assert.deepEqual(check('שגרטי', 'שגרתי', ['שיגרתי']).cells.filter(c => c.more), []);
  assert.equal(check('גשרתי', 'שגרתי', ['שיגרתי']).mistakes, 1);
});
test('one spelling can both add a letter and leave one out', () => {
  for (const t of ['שוויון', 'שויון', 'שיוויון', 'שיויון']) assert.ok(check(t, 'שוויון', ['שויון', 'שיויון']).ok, t);
  assert.ok(!check('מציינת', 'מצוינת', ['מצינת', 'מצויינת']).ok);
});
test('each shorter spelling stands by itself', () => {
  for (const t of ['ניווט', 'נווט', 'ניוט']) assert.ok(check(t, 'ניווט', ['נווט', 'ניוט']).ok, t);
  assert.ok(!check('נוט', 'ניווט', ['נווט', 'ניוט']).ok);
  for (const t of ['צוהריים', 'צהריים', 'צהרים', 'צוהרים']) assert.ok(check(t, 'צוהריים', ['צהריים', 'צהרים']).ok, t);
  assert.ok(!check('צוהוריים', 'צוהריים', ['צהריים', 'צהרים']).ok);
});
test('another accepted spelling that is not shorter', () => {
  assert.ok(check('גיאומטריה', 'גאומטריה', ['גיאומטריה']).ok);
  assert.ok(check('גאומטריה', 'גאומטריה', ['גיאומטריה']).ok);
  assert.equal(bad(check('גאומתריה', 'גאומטריה', ['גיאומטריה'])), 'ת>ט');
  assert.equal(bad(check('גיאומתריה', 'גאומטריה', ['גיאומטריה'])), 'ת>ט');
});
test('letters that sound alike line up with each other', () => {
  assert.equal(bad(check('שולכן', 'שולחן', ['שלחן'])), 'כ>ח');
  assert.equal(bad(check('שלכן', 'שולחן', ['שלחן'])), 'כ>ח');
  assert.equal(bad(check('קיטה', 'כיתה', ['כתה'])), 'ק>כ ט>ת');
  assert.equal(bad(check('אבודה', 'עבודה', [])), 'א>ע');
  assert.equal(bad(check('עכשב', 'עכשיו', ['עכשו'])), 'ב>ו');
});
test('final letters', () => {
  const r = check('שלומ', 'שלום', []);
  assert.equal(kinds(r), 'ok ok ok final');
  assert.deepEqual(explain(r.cells), ['בסוף המילה כותבים ם ולא מ.']);
  assert.deepEqual(explain(check('שםש', 'שמש', []).cells), ['באמצע המילה כותבים מ ולא ם.']);
});
test('missing, extra and swapped letters', () => {
  assert.equal(bad(check('רש', 'ראש', [])), '->א');
  assert.equal(bad(check('מיספר', 'מספר', [])), 'י>-');
  assert.equal(bad(check('ילד', 'ילדה', [])), '->ה');
  assert.equal(bad(check('דרוך', 'דרך', [])), 'ו>-');
  const r = check('מרקפת', 'מרפסת', []);
  assert.ok(!r.ok);
  const s = check('קרמ', 'מרק', []);
  assert.ok(!s.ok);
  const x = check('מרפתס', 'מרפסת', []);
  assert.equal(kinds(x), 'ok ok ok swap swap');
  assert.deepEqual(explain(x.cells), ['הסדר התהפך: קודם ס ואחר כך ת.']);
});
test('geresh is never a mistake', () => {
  assert.ok(check('ציפס', "צ'יפס", []).ok);
  assert.ok(check("ג'ירפה", "ג'ירפה", []).ok);
});
test('explanations', () => {
  assert.deepEqual(explain(check('שולכן', 'שולחן', []).cells), ['כותבים ח ולא כ. הן נשמעות אותו דבר.']);
  assert.deepEqual(explain(check('שמלא', 'שמלה', []).cells), ['כותבים ה ולא א. הן נשמעות אותו דבר.']);
  assert.deepEqual(explain(check('מיטרייה', 'מטרייה', ['מטריה']).cells), ['כאן לא כותבים י.']);
  assert.deepEqual(explain(check('סור', 'סוד', []).cells), ['כותבים ד ולא ר. הן נראות דומות.']);
});
test('two separate swaps give two lines', () => {
  const r = check('בגדל', 'גבלד', []);
  assert.equal(explain(r.cells).length, 2);
});
test('the word is found in its sentence, not inside another word', () => {
  assert.equal(place('אבא בא הביתה.', 'בא'), 4);
  assert.equal(place('מהחלון רואים ים כחול.', 'ים'), 13);
  assert.equal(place('הדבקתי את התמונה בדבק.', 'דבק'), 18);
  assert.equal(place('הוותרנות שלו מנעה ריב.', 'ותרנות'), 2);
  assert.equal(place("אכלתי סנדוויץ' בהפסקה.", "סנדוויץ'"), 6);
  for (const [word, , text] of WORDS) assert.ok(place(text, word) >= 0, `${word}: ${text}`);
});
test('every accepted spelling in the bank is accepted', () => {
  for (const [word, others] of WORDS) {
    const list = others ? others.split('/') : [];
    for (const t of [word, ...list]) assert.ok(check(t, word, list).ok, `${t} for ${word}`);
  }
});
test('nothing written', () => {
  const r = check('', 'ראש', []);
  assert.ok(!r.ok); assert.equal(kinds(r), 'miss miss miss');
});
test('only vav and yod can be optional or added; any other spelling is a pattern of its own', () => {
  const show = (word, ...others) => patterns(word, others).map(p => p.map(x => x.opt ? `(${x.c})` : x.more ? `${x.c}+` : x.c).join(''));
  assert.deepEqual(show('שולחן', 'שלחן'), ['שולחן', 'ש(ו)לחן']);
  assert.deepEqual(show('שגרתי', 'שיגרתי'), ['שגרתי', 'שי+גרתי']);
  assert.deepEqual(show('דוגמה', 'דגמה', 'דוגמא'), ['דוגמה', 'ד(ו)גמה', 'דוגמא']);
  assert.equal(show('עוגייה', 'עוגיה')[1].match(/\(י\)/g).length, 1);
});
test('"sound the same" is said only when it is true in this word', () => {
  assert.deepEqual(explain(check('חלב', 'כלב', []).cells, '001'), ['כותבים כ ולא ח.']);
  assert.deepEqual(explain(check('מחתב', 'מכתב', []).cells, '0101'), ['כותבים כ ולא ח. הן נשמעות אותו דבר.']);
  assert.deepEqual(explain(check('קדור', 'כדור', []).cells, '0000'), ['כותבים כ ולא ק. הן נשמעות אותו דבר.']);
  assert.deepEqual(explain(check('סולחן', 'שולחן', []).cells, '00000'), ['כותבים ש ולא ס.']);
  assert.deepEqual(explain(check('סמלה', 'שמלה', []).cells, '1000'), ['כותבים ש ולא ס. הן נשמעות אותו דבר.']);
});
test('two letters that changed places are one mistake', () => {
  assert.equal(check('מרפתס', 'מרפסת', []).mistakes, 1);
  assert.equal(check('קיטה', 'כיתה', []).mistakes, 2);
});
