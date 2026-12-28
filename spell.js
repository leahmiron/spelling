// Compares what the child wrote with the accepted spellings of a word.
// Pure functions, no page code, so they can be tested with `node --test`.
(function (root) {
  'use strict';

  const TO_FINAL = { 'כ': 'ך', 'מ': 'ם', 'נ': 'ן', 'פ': 'ף', 'צ': 'ץ' };
  const FROM_FINAL = Object.fromEntries(Object.entries(TO_FINAL).map(([a, b]) => [b, a]));
  // Letters that sound the same, and letters that look alike.
  const SOUND = ['אעה', 'טת', 'כק', 'חכ', 'בו', 'סש'];
  const LOOK = ['דר', 'החת', 'וזן', 'סם', 'בכ', 'נג', 'יו', 'עצ', 'טמ', 'דך'];
  const VOWEL = 'אהוי';

  const base = c => FROM_FINAL[c] || c;
  const inGroup = (groups, a, b) => groups.some(g => g.includes(a) && g.includes(b));
  const soundAlike = (a, b) => inGroup(SOUND, base(a), base(b));
  const lookAlike = (a, b) => inGroup(LOOK, a, b);
  // Geresh (צ'יפס) and other marks never count as a mistake.
  const letters = s => (s || '').replace(/[^א-ת]/g, '');

  function swapCost(w, r) {                       // price of writing w where r belongs
    if (base(w) === base(r)) return 0.5;          // מ / ם
    if (soundAlike(w, r)) return 0.8;
    if (lookAlike(w, r)) return 0.95;
    return 1.15;
  }

  // Lines the written letters up against one pattern (see below). Returns { cost, cells }.
  // cell: { w: written letter or '', r: right letter or '', kind, more: true for a letter that another spelling adds }
  // kind: ok | opt (left out, allowed) | sub | final | miss | extra | swap
  // strict: letters can only be left out or added, never stand in place of each other
  function align(typed, pat, strict) {
    const n = typed.length, m = pat.length;
    const D = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity));
    const B = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
    D[0][0] = 0;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const go = (cost, from) => { if (cost < D[i][j] - 1e-9) { D[i][j] = cost; B[i][j] = from; } };
      if (i && j) {
        const w = typed[i - 1], p = pat[j - 1];
        if (w === p.c) go(D[i - 1][j - 1], 'both');
        else if (!strict && !p.more) go(D[i - 1][j - 1] + swapCost(w, p.c), 'both');
      }
      if (!strict && i > 1 && j > 1 && typed[i - 1] !== typed[i - 2] &&
          typed[i - 1] === pat[j - 2].c && typed[i - 2] === pat[j - 1].c) go(D[i - 2][j - 2] + 1, 'swap');
      if (j) go(D[i][j - 1] + (pat[j - 1].opt ? 0.01 : VOWEL.includes(pat[j - 1].c) ? 0.75 : 0.9), 'miss');
      if (i) go(D[i - 1][j] + (VOWEL.includes(typed[i - 1]) ? 0.75 : 0.9), 'extra');
    }
    const cells = [];
    let i = n, j = m;
    const add = (w, p, kind) => cells.push({ w, r: p ? p.c : '', kind, ...(p && p.more && { more: true }) });
    while (i || j) {
      const from = B[i][j];
      if (from === 'both') {
        const w = typed[--i], p = pat[--j];
        add(w, p, w === p.c ? 'ok' : base(w) === base(p.c) ? 'final' : 'sub');
      } else if (from === 'swap') {
        add(typed[i - 1], pat[j - 1], 'swap'); add(typed[i - 2], pat[j - 2], 'swap');
        i -= 2; j -= 2;
      } else if (from === 'miss') {
        j--; add('', pat[j], pat[j].opt ? 'opt' : 'miss');
      } else add(typed[--i], null, 'extra');
    }
    return { cost: D[n][m], cells: cells.reverse() };
  }

  // The accepted spellings of a word as patterns. A pattern is a list of letters: { c, opt, more }.
  //   שולחן, שלחן    ->  ש (ו) ל ח ן     a letter that another spelling leaves out is optional (opt)
  //   שגרתי, שיגרתי  ->  ש י ג ר ת י     a letter that another spelling adds is marked (more)
  //   דוגמה, דוגמא   ->  ד ו ג מ א       any other spelling is a pattern of its own
  const plain = s => [...s].map(c => ({ c, opt: false, more: false }));
  function patterns(word, others) {
    const full = plain(letters(word));
    return [full, ...(others || []).map(letters).map(other => {
      const { cells } = align(other, full, true);
      if (!cells.every(({ w, r, kind }) => kind === 'ok' || 'וי'.includes(w || r))) return plain(other);
      return cells.map(({ w, r, kind }) => ({ c: r || w, opt: kind === 'miss', more: kind === 'extra' }));
    })];
  }

  // The answer for one attempt.
  function check(typed, word, others) {
    const t = letters(typed);
    let best = null;
    patterns(word, others).forEach((p, k) => {
      const a = align(t, p);
      if (!best || a.cost < best.cost - 1e-9) best = { ...a, which: k };
    });
    const wrong = best.cells.filter(c => c.kind !== 'ok' && c.kind !== 'opt');
    const swaps = wrong.filter(c => c.kind === 'swap').length / 2;      // two letters, one mistake
    return { ok: wrong.length === 0, exact: t === letters(word), cells: best.cells, mistakes: wrong.length - swaps };
  }

  // Do the two letters really sound the same in this word? `soft` has '1' for every letter of the word
  // that has its soft sound: ב = v, כ = kh, ש = s, ו = v. Without it we go by the letters alone.
  function sameSound(w, r, soft) {
    if (!soundAlike(w, r)) return false;
    const b = base(r), t = base(w);
    if (soft === undefined || !'בכשו'.includes(b)) return true;
    return b === 'כ' && t === 'ק' ? soft !== '1' : soft === '1';
  }

  // One short line for each mistake, in the order of the word.
  function explain(cells, soft) {
    const out = [];
    const last = cells.length - 1;
    const known = soft && soft.length === cells.filter(c => c.r && !c.more).length;     // letters that `soft` knows
    let at = -1;
    cells.forEach((c, k) => {
      const { w, r, kind } = c;
      if (r && !c.more) at++;
      if (kind === 'final') {
        out.push(FROM_FINAL[r] ? `בסוף המילה כותבים ${r} ולא ${w}.` : `באמצע המילה כותבים ${r} ולא ${w}.`);
      } else if (kind === 'sub') {
        if (sameSound(w, r, known ? soft[at] : undefined)) out.push(`כותבים ${r} ולא ${w}. הן נשמעות אותו דבר.`);
        else if (lookAlike(w, r)) out.push(`כותבים ${r} ולא ${w}. הן נראות דומות.`);
        else out.push(`כותבים ${r} ולא ${w}.`);
      } else if (kind === 'miss') {
        if (r === 'ה' && k === last) out.push('בסוף המילה יש ה שלא שומעים.');
        else if ('אעה'.includes(r)) out.push(`חסרה ${r}. כמעט לא שומעים אותה.`);
        else out.push(`חסרה ${r}.`);
      } else if (kind === 'extra') {
        out.push('אהוי'.includes(w) ? `כאן לא כותבים ${w}.` : `האות ${w} מיותרת.`);
      } else if (kind === 'swap' && !(k && cells[k - 1].kind === 'swap' && cells[k - 1].w === r && cells[k - 1].r === w && cells[k - 1].told)) {
        c.told = true;
        out.push(`הסדר התהפך: קודם ${r} ואחר כך ${w}.`);
      }
    });
    cells.forEach(c => delete c.told);
    return out;
  }

  // Where the word itself stands in its sentence, perhaps with letters such as ה or ב attached before it. Not simply
  // the first place where its letters appear: in "אבא בא הביתה" the word בא is the second one. -1 if it is not there.
  function place(sentence, word) {
    const m = new RegExp(`(^|[^א-ת])[והבכלמש]*${word}(?![א-ת])`).exec(sentence);
    return m ? m.index + m[0].length - word.length : -1;
  }

  const api = { check, explain, patterns, letters, place };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Spell = api;
})(typeof self !== 'undefined' ? self : this);
