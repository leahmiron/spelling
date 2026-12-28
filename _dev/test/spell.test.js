const test = require('node:test');
const assert = require('node:assert');
const { readFileSync } = require('node:fs');
const { check, explain, leftOut, place } = require('../../spell.js');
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
test('leftOut finds only vav and yod', () => {
  assert.deepEqual(leftOut('עוגייה', 'עוגיה').length, 1);
  assert.equal(leftOut('שולחן', 'שולח'), null);
  assert.deepEqual(leftOut('מטרייה', 'מטריה').length, 1);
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
