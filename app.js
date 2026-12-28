// Screens and flow. Words come from words.js, the comparison from spell.js.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const LEVELS = 10;
  const STORE = 'kan-kotvim-1';
  const PRAISE = ['נכון!', 'מצוין!', 'יפה מאוד!', 'כל הכבוד!'];

  // ---- words -------------------------------------------------------------
  const words = WORDS.map(([word, others, sentence, level, clip, sentenceClip, soft]) => ({
    word, others: others ? others.split('/') : [], sentence, level, clip, sentenceClip, soft,
  }));
  const levelWords = n => words.filter(w => w.level === n);
  const any = list => list[Math.floor(Math.random() * list.length)];

  // ---- progress, kept only on this device ----------------------------------
  // saved.w[word] = [times seen, times still to get right, when to come back]
  let saved = { level: 0, count: 0, right: 0, w: {} };
  try { saved = { ...saved, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch { /* start fresh */ }
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* private window */ } };
  const mark = w => saved.w[w.word] || (saved.w[w.word] = [0, 0, 0]);
  const missedWords = () => words.filter(w => (saved.w[w.word] || [])[1] > 0);

  // ---- sound ---------------------------------------------------------------
  const player = new Audio();
  const clips = new Map();
  let turn = 0;
  const clipUrl = id => `audio/${id[0]}/${id}.mp3`;
  function load(id) {
    if (!clips.has(id)) {
      clips.set(id, fetch(clipUrl(id)).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(b => URL.createObjectURL(b)));
      clips.get(id).catch(() => clips.delete(id));
      if (clips.size > 60) {                       // forget the oldest
        const [old, url] = clips.entries().next().value;
        clips.delete(old); url.then(u => URL.revokeObjectURL(u), () => {});
      }
    }
    return clips.get(id);
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const quiet = () => { turn++; player.pause(); $('speak').classList.remove('on'); };
  // say(['clip', 400, 'clip']): numbers are pauses in milliseconds
  async function say(list, rate = 1) {
    quiet();
    const me = turn;
    $('speak').classList.add('on');
    try {
      for (const part of list) {
        if (typeof part === 'number') await wait(part);
        else {
          const url = await load(part);
          if (me !== turn) return;
          player.src = url;
          player.preservesPitch = true;
          player.playbackRate = rate;
          await player.play();
          await new Promise(done => { player.onended = player.onpause = done; });
        }
        if (me !== turn) return;
      }
      soundTrouble(false);
    } catch (e) {
      if (me === turn && e.name !== 'AbortError') soundTrouble(true);
    } finally {
      if (me === turn) $('speak').classList.remove('on');
    }
  }
  function soundTrouble(on) {
    const text = 'הקול לא נטען. בדקו את החיבור לאינטרנט ולחצו שוב על הרמקול.';
    if (on) $('nudge').textContent = text;
    else if ($('nudge').textContent === text) $('nudge').textContent = '';
  }
  let bell;
  function chime() {                               // two soft notes for a right answer
    try {
      bell = bell || new (window.AudioContext || window.webkitAudioContext)();
      [[660, 0], [880, .11]].forEach(([f, at]) => {
        const o = bell.createOscillator(), g = bell.createGain(), t = bell.currentTime + at;
        o.frequency.value = f; o.connect(g).connect(bell.destination);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .35);
        o.start(t); o.stop(t + .4);
      });
    } catch { /* no sound, no harm */ }
  }

  // ---- choosing words --------------------------------------------------------
  let queue = [], recent = [], current = null, review = null;
  function pick() {
    const busy = new Set([current, ...queue, ...recent]);
    if (saved.count > 0 && Math.random() < .4) {    // words from earlier days that were missed
      const back = missedWords().filter(w => !busy.has(w) && w.level <= saved.level + 1 && mark(w)[2] <= saved.count);
      if (back.length) return any(back);
    }
    let pool = levelWords(saved.level).filter(w => !busy.has(w));
    if (!pool.length) pool = levelWords(saved.level).filter(w => !queue.includes(w));
    if (!pool.length) return null;
    const seen = w => (saved.w[w.word] || [0])[0];
    const least = Math.min(...pool.map(seen));
    return any(pool.filter(w => seen(w) === least));
  }
  function fill() {
    while (!review && queue.length < 4) {
      const w = pick();
      if (!w) break;
      queue.push(w);
    }
    queue.slice(0, 4).forEach(w => { load(w.clip).catch(() => {}); load(w.sentenceClip).catch(() => {}); });
  }

  // ---- the practice screen -----------------------------------------------------
  // step: write (first try) | right | wrong | again (writing it once more) | fixed | done
  let step = 'write', typed = '', result = null, run = 0, peek = false;

  function begin(level) {
    if (level) { saved.level = level; save(); }
    review = null; queue = []; run = 0;
    show('play');
    next();
    keepLevel();
  }
  function beginReview() {
    review = missedWords().sort(() => Math.random() - .5);
    queue = review.slice(); run = 0;
    show('play');
    next();
  }
  function next() {
    if (review && !queue.length) { finishReview(); return; }
    fill();
    current = queue.shift();
    fill();
    recent = [...recent, current].slice(-12);
    typed = ''; result = null; peek = false; step = 'write';
    draw();
    say([current.clip, 500, current.sentenceClip, 600, current.clip]);
  }
  function finishReview() {
    quiet();
    current = null; step = 'done'; draw();
  }
  function changeLevel(by) {
    const level = Math.min(LEVELS, Math.max(1, saved.level + by));
    if (level === saved.level && !review) return;
    begin(level);
    $('nudge').textContent = by > 0 ? 'עוברים למילים קשות יותר.' : 'עוברים למילים קלות יותר.';
  }

  function checkNow() {
    if (!typed) return;
    result = Spell.check(typed, current.word, current.others);
    if (step === 'write') answered(result.ok);
    step = result.ok ? (step === 'again' ? 'fixed' : 'right') : 'wrong';
    if (result.ok) chime();
    draw();
  }
  function giveUp() {                              // "show me the answer"
    typed = '';
    result = Spell.check('', current.word, []);
    if (step === 'write') answered(false);
    step = 'wrong';
    draw();
    say([current.clip]);
  }
  function answered(ok) {
    const m = mark(current);
    m[0]++; saved.count++;
    if (ok) {
      saved.right++;
      if (m[1] > 0) m[1]--;
      run = run > 0 ? run + 1 : 1;
      $('scoreBox').classList.remove('up'); void $('scoreBox').offsetWidth; $('scoreBox').classList.add('up');
    } else {
      m[1] = 2;
      run = run < 0 ? run - 1 : -1;
      queue.splice(Math.min(3, queue.length), 0, current);     // meet it again soon
    }
    m[2] = saved.count + 15;
    save();
    const low = saved.level === 1, high = saved.level === LEVELS;
    $('nudge').textContent =
      saved.right % 10 === 0 && ok ? `כבר ${saved.right} מילים נכונות!` :
      run >= 5 && !high && !review ? 'הולך מצוין. רוצים לנסות מילים קשות יותר?' :
      run <= -3 && !low && !review ? 'קשה? אפשר לבקש מילים קלות יותר.' : '';
    $('harder').classList.toggle('hint', run >= 5 && !high && !review);
    $('easier').classList.toggle('hint', run <= -3 && !low && !review);
  }
  function again() { typed = ''; result = null; peek = false; step = 'again'; draw(); say([current.clip]); }

  // The main button and the small one next to it, for each step.
  const BUTTONS = {
    write: ['בדיקה', checkNow, 'לא יודעים? לראות את התשובה', giveUp],
    again: ['בדיקה', checkNow, 'להציץ במילה', () => { peek = !peek; draw(); }],
    wrong: ['לכתוב שוב', again, 'למילה הבאה', next],
    right: ['למילה הבאה', next],
    fixed: ['למילה הבאה', next],
    done: ['להמשיך ברמה שלי', () => begin(saved.level), 'לדף הראשון', () => show('home')],
  };

  // ---- drawing ---------------------------------------------------------------
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const tile = (letter, cls, k) => { const t = el('span', 'tile ' + (cls || ''), letter); if (k != null) t.style.setProperty('--k', k); return t; };
  function row(label, tiles) {
    const r = el('div', 'row');
    if (label) r.append(el('span', 'lab', label));
    r.append(...tiles);
    return r;
  }
  function draw() {
    const writing = step === 'write' || step === 'again';
    $('levelName').textContent = review ? 'חזרה' : `רמה ${saved.level}`;
    [...$('dots').children].forEach((d, k) => d.classList.toggle('on', !review && k < saved.level));
    $('easier').disabled = saved.level === 1 && !review;
    $('harder').disabled = saved.level === LEVELS && !review;
    $('score').textContent = saved.right;
    document.querySelector('.listen').hidden = step === 'done';
    $('keys').hidden = !writing;

    const ask = $('ask');
    ask.className = 'ask' + (step === 'right' || step === 'fixed' ? ' good' : step === 'wrong' ? ' bad' : '');
    ask.textContent = {
      write: 'כתבו את המילה ששמעתם',
      again: 'עכשיו כותבים אותה שוב',
      right: any(PRAISE),
      fixed: 'עכשיו זה נכון!',
      done: 'סיימתם לחזור על המילים',
      wrong: !typed ? 'ככה כותבים את המילה:' : result && result.mistakes === 1 ? 'כמעט! יש טעות אחת' : `יש ${result ? result.mistakes : ''} טעויות. בואו נראה`,
    }[step];

    const [main, act, small, smallAct] = BUTTONS[step];
    $('go').textContent = main; $('go').onclick = act;
    $('go').disabled = writing && !typed;
    $('alt').hidden = !small;
    if (small) { $('alt').textContent = step === 'again' && peek ? 'להסתיר' : small; $('alt').onclick = smallAct; }

    if (writing) drawTyped(); else drawResult();
  }
  function drawTyped(pop) {
    const box = $('answer'), list = [...typed];
    const tiles = list.map((c, k) => tile(c, pop && k === list.length - 1 ? 'pop' : ''));
    tiles.push(tile('', 'next'));
    box.style.setProperty('--n', Math.max(6, tiles.length));
    box.replaceChildren(row('', tiles));
    box.setAttribute('aria-label', typed ? 'כתבתם: ' + typed : '');
    $('go').disabled = !typed;
    $('notes').replaceChildren(...(step === 'again' && peek ? [note([bold(current.word)])] : []));
  }
  const bold = t => el('b', 'l', t);
  const note = (parts, cls) => { const p = el('p', cls); p.append(...parts); return p; };
  // Makes the letters inside an explanation stand out: "כותבים ח ולא כ."
  const withLetters = line => line.split(/((?<![א-ת])[א-ת](?![א-ת]))/).map((s, k) => k % 2 ? bold(s) : s);

  function drawResult() {
    const box = $('answer'), notes = [];
    if (step === 'done') { box.replaceChildren(); $('notes').replaceChildren(); return; }
    if (step === 'wrong') {
      const cells = result.cells;
      box.style.setProperty('--n', Math.max(6, cells.length));
      const top = { ok: '', opt: 'none', miss: 'gap', extra: 'bad', sub: 'bad', final: 'bad', swap: 'bad' };
      const bottom = { ok: '', opt: 'may', miss: 'fix', extra: 'none', sub: 'fix', final: 'fix', swap: 'fix' };
      const right = row(typed ? 'נכון' : '', cells.map((c, k) => tile(c.r, c.more ? 'may' : bottom[c.kind], k)));
      box.replaceChildren(...(typed ? [row('כתבת', cells.map(c => tile(c.w || (c.kind === 'miss' ? '?' : ''), top[c.kind]))), right] : [right]));
      box.setAttribute('aria-label', `${typed ? 'כתבתם ' + typed + '. ' : ''}נכון: ${current.word}`);
      if (typed) Spell.explain(cells, current.soft).slice(0, 3).forEach(l => notes.push(note(withLetters(l))));
      const may = [...new Set(cells.filter(c => c.kind === 'opt' || c.more).map(c => c.r))];
      if (may.length) notes.push(note(['אפשר לכתוב עם ', ...may.flatMap((c, k) => k ? [' ועם ', bold(c)] : [bold(c)]), ' ואפשר בלי.']));
    } else {
      const list = [...typed];
      box.style.setProperty('--n', Math.max(6, list.length));
      box.replaceChildren(row('', list.map(c => tile(c, 'good'))));
      box.setAttribute('aria-label', typed);
      if (!result.exact) {                         // a shorter spelling, or another one that many people use
        const shorter = result.cells.some(c => c.kind === 'opt') && !result.cells.some(c => c.more);
        notes.push(note([shorter ? 'בכתיב מלא: ' : 'כותבים גם כך: ', bold(current.word)], 'full'));
      }
    }
    notes.push(sentence());
    $('notes').replaceChildren(...notes);
  }
  function sentence() {                            // the sentence, with the word in bold
    const p = el('p', 'sent'), s = current.sentence, at = Spell.place(s, current.word);
    if (at < 0) p.textContent = s;
    else p.append(s.slice(0, at), el('b', '', current.word), s.slice(at + current.word.length));
    return p;
  }

  // ---- typing ---------------------------------------------------------------
  const ROWS = ['קראטוןםפ', 'שדגכעיחלךף', 'זסבהנמצתץ'];
  const CODES = { KeyE: 'ק', KeyR: 'ר', KeyT: 'א', KeyY: 'ט', KeyU: 'ו', KeyI: 'ן', KeyO: 'ם', KeyP: 'פ', KeyA: 'ש', KeyS: 'ד', KeyD: 'ג', KeyF: 'כ', KeyG: 'ע', KeyH: 'י', KeyJ: 'ח', KeyK: 'ל', KeyL: 'ך', Semicolon: 'ף', KeyZ: 'ז', KeyX: 'ס', KeyC: 'ב', KeyV: 'ה', KeyB: 'נ', KeyN: 'מ', KeyM: 'צ', Comma: 'ת', Period: 'ץ' };
  function type(c) {
    if (step === 'wrong') again();                 // starting to type means "write it again"
    if (step !== 'write' && step !== 'again') return;
    if (typed.length >= 16) return;
    typed += c; peek = false;
    if (step === 'again') $('alt').textContent = BUTTONS.again[2];
    drawTyped(true);
  }
  function erase() {
    if (step !== 'write' && step !== 'again') return;
    typed = typed.slice(0, -1);
    drawTyped();
  }
  function buildKeys() {
    ROWS.forEach((letters, k) => {
      const r = el('div');
      [...letters].forEach(c => {
        const b = el('button', '', c);
        b.dataset.c = c; b.onclick = () => type(c);
        r.append(b);
      });
      if (k === 0) {
        const d = el('button', 'del');
        d.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.5h11a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-11L3 12zM11 9.5l5 5M16 9.5l-5 5"/></svg>';
        d.setAttribute('aria-label', 'מחיקה'); d.onclick = erase;
        r.append(d);
      }
      $('keys').append(r);
    });
  }
  addEventListener('keydown', e => {
    if ($('play').hidden || e.ctrlKey || e.altKey || e.metaKey) return;
    const f = document.activeElement;
    const onButton = f && f.tagName === 'BUTTON' && f.matches(':focus-visible') && f.id !== 'go';
    if (e.key === 'Enter' || e.key === ' ') {
      if (onButton) return;                        // someone is moving with Tab
      e.preventDefault();
      if (e.repeat) return;
      if (e.key === ' ') { if (current) say([current.clip]); } else if (!$('go').disabled) $('go').click();
      return;
    }
    const c = /^[א-ת]$/.test(e.key) ? e.key : CODES[e.code];
    if (!c && e.key !== 'Backspace') return;
    e.preventDefault();
    // Writing takes the focus off the button that was clicked before, so that Enter checks the word.
    if (f && f !== document.body) f.blur();
    if (!c) { erase(); return; }
    type(c);
    const b = document.querySelector(`#keys [data-c="${c}"]`);
    if (b) { b.classList.add('down'); setTimeout(() => b.classList.remove('down'), 130); }
  });

  // ---- other screens -----------------------------------------------------------
  function show(id) {
    if (id !== 'play') quiet();
    ['home', 'play', 'list', 'about'].forEach(s => { $(s).hidden = s !== id; });
    if (id === 'home') drawHome();
    if (id === 'list') drawList();
    scrollTo(0, 0);
  }
  function drawHome() {
    const back = saved.level > 0;
    $('resume').hidden = !back;
    $('resume').textContent = `להמשיך ברמה ${saved.level}`;
    $('askLevel').textContent = back ? 'או לבחור רמה אחרת' : 'באיזו רמה להתחיל?';
    $('tip').hidden = back;
    [...$('pick').children].forEach((b, k) => b.classList.toggle('mine', k + 1 === saved.level));
    const n = missedWords().length;
    $('openList').hidden = !n;
    $('openList').textContent = `מילים לחזרה: ${n}`;
  }
  function drawList() {
    const list = missedWords();
    $('practise').hidden = !list.length;
    $('missed').replaceChildren(...list.map(w => {
      const li = el('li', '', w.word), b = el('button');
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 9.2h3.8L12.5 5v14l-5.2-4.2H3.5zM15 8.5a5 5 0 0 1 0 7z"/></svg>';
      b.setAttribute('aria-label', 'להשמיע: ' + w.word); b.onclick = () => say([w.clip]);
      li.append(b);
      return li;
    }));
  }
  for (let k = 1; k <= LEVELS; k++) {
    const b = el('button', '', k);
    b.style.setProperty('--k', k);
    b.setAttribute('aria-label', `רמה ${k}`); b.onclick = () => begin(k);
    $('pick').append(b);
    $('dots').append(el('i'));
  }
  buildKeys();
  $('resume').onclick = () => begin();
  $('easier').onclick = () => changeLevel(-1);
  $('harder').onclick = () => changeLevel(1);
  $('speak').onclick = () => current && say([current.clip]);
  $('slow').onclick = () => current && say([current.clip], .65);
  $('withSentence').onclick = () => current && say([current.clip, 500, current.sentenceClip, 600, current.clip]);
  $('openList').onclick = () => show('list');
  $('openAbout').onclick = () => show('about');
  $('practise').onclick = beginReview;
  document.querySelectorAll('[data-home]').forEach(b => { b.onclick = () => show('home'); });
  $('howMany').textContent = `${words.length.toLocaleString('he')} מילים ב־${LEVELS} רמות, כל אחת עם משפט.`;
  let sure = false;
  $('reset').onclick = () => {
    if (!sure) { sure = true; $('reset').textContent = 'בטוחים? לחצו שוב כדי למחוק'; return; }
    saved = { level: 0, count: 0, right: 0, w: {} }; save(); sure = false;
    $('reset').textContent = 'ההתקדמות נמחקה';
  };

  // ---- installing and working without internet ---------------------------------
  let installer = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; $('install').hidden = false; });
  addEventListener('appinstalled', () => { $('install').hidden = true; });
  $('install').onclick = async () => { if (!installer) return; installer.prompt(); await installer.userChoice; installer = null; $('install').hidden = true; };
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    // The page opens from what is stored on the device, and a new version is fetched meanwhile. When it is ready, move to
    // it at once, but only from the first page: never in the middle of a word.
    const opened = navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (opened && !$('home').hidden) location.reload(); });
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  // Once a level is opened, its recordings are stored in the background for use without internet.
  function keepLevel() {
    if (navigator.connection && navigator.connection.saveData) return;
    const list = levelWords(saved.level).flatMap(w => [clipUrl(w.clip), clipUrl(w.sentenceClip)]);
    navigator.serviceWorker && navigator.serviceWorker.ready.then(r => r.active && r.active.postMessage({ keep: list })).catch(() => {});
  }

  drawHome();
})();
