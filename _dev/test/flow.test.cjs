// Goes through the app in a real browser, the way a child would.
//   node --test _dev/test/flow.test.cjs
// It serves the site itself, from a subfolder like the real address. It needs Playwright; if that is not in
// node_modules, give its folder in PLAYWRIGHT.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const SITE = path.resolve(__dirname, '../..');
const KEY = Object.fromEntries(Object.entries({
  KeyE: 'ק', KeyR: 'ר', KeyT: 'א', KeyY: 'ט', KeyU: 'ו', KeyI: 'ן', KeyO: 'ם', KeyP: 'פ', KeyA: 'ש', KeyS: 'ד', KeyD: 'ג', KeyF: 'כ', KeyG: 'ע',
  KeyH: 'י', KeyJ: 'ח', KeyK: 'ל', KeyL: 'ך', Semicolon: 'ף', KeyZ: 'ז', KeyX: 'ס', KeyC: 'ב', KeyV: 'ה', KeyB: 'נ', KeyN: 'מ', KeyM: 'צ', Comma: 'ת', Period: 'ץ',
}).map(([code, letter]) => [letter, code]));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

let server, browser, root, second = false;             // second: the server gives another version of the app
test.before(async () => {
  server = http.createServer((q, r) => {
    const name = decodeURIComponent(q.url.split('?')[0]).replace(/^\/spelling\//, '') || 'index.html';
    const file = path.join(SITE, name);
    if (!q.url.startsWith('/spelling/') || !file.startsWith(SITE) || !fs.existsSync(file)) { r.writeHead(404).end(); return; }
    let body = fs.readFileSync(file);
    if (second && name === 'sw.js') body = String(body).replace("VERSION = '", "VERSION = 'second-");
    if (second && name === 'index.html') body = String(body).replace('<body', '<body data-second');
    r.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(body);
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  root = `http://127.0.0.1:${server.address().port}/spelling/`;
  browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
});
test.after(async () => { await browser.close(); server.close(); });

// A page in which window.now is the word that the app is asking for, and window.heard is what it played.
async function open({ width = 1366, height = 657, sw = 'block', touch = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: sw, hasTouch: touch });
  await context.addInitScript(() => {
    const shift = Array.prototype.shift;
    Array.prototype.shift = function () { const x = shift.call(this); if (x && x.clip && x.sentenceClip) window.now = x; return x; };
    window.heard = [];
    const made = new Map(), create = URL.createObjectURL, ask = window.fetch;
    window.fetch = async (...a) => { const r = await ask(...a), blob = r.blob.bind(r); r.blob = async () => { const b = await blob(); b.from = String(a[0]); return b; }; return r; };
    URL.createObjectURL = b => { const u = create.call(URL, b); made.set(u, b.from); return u; };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const it = { clip: made.get(this.src), rate: this.playbackRate, ended: false };
      window.heard.push(it); this.addEventListener('ended', () => { it.ended = true; }, { once: true });
      return play.call(this);
    };
  });
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') page.errors.push(m.text()); });
  await page.goto(root);
  return page;
}
const start = (page, level) => page.click(`#pick button:nth-child(${level})`);
const now = page => page.evaluate(() => window.now);
const keys = async (page, text) => { for (const c of text) await page.keyboard.press(KEY[c]); };
const plain = w => w.word.replace(/[^א-ת]/g, '');
const ask = page => page.textContent('#ask');
const level = page => page.textContent('#levelName');
const score = async page => Number(await page.textContent('#score'));
const answer = page => page.$$eval('#answer .row', rows => rows.map(r => [...r.querySelectorAll('.tile')].map(t => t.textContent).join('')));
async function close(page) { assert.deepEqual(page.errors, []); await page.context().close(); }

test('a right answer, with the keyboard in English or in Hebrew', async () => {
  const page = await open();
  await start(page, 4);
  assert.equal(await level(page), 'רמה 4');
  let w = await now(page);
  await keys(page, plain(w));
  assert.deepEqual((await answer(page))[0], plain(w));
  await page.keyboard.press('Enter');
  assert.match(await ask(page), /נכון|מצוין|יפה|כל הכבוד/);
  assert.equal(await score(page), 1);
  await page.keyboard.press('Enter');                  // on to the next word
  w = await now(page);
  for (const c of plain(w)) await page.evaluate(([key, code]) => dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true })), [c, KEY[c]]);
  await page.keyboard.press('Enter');
  assert.equal(await score(page), 2);
  await close(page);
});

test('the letters on the screen, and erasing', async () => {
  const page = await open({ width: 360, height: 640, touch: true });
  await start(page, 1);
  const w = await now(page);
  await page.tap('#keys [data-c="ץ"]');
  await page.tap('#keys .del');
  for (const c of plain(w)) await page.tap(`#keys [data-c="${c}"]`);
  await page.tap('#go');
  assert.equal(await score(page), 1);
  assert.equal(await page.isHidden('#keys'), true);
  await close(page);
});

test('defective spelling is right too, and the full spelling is shown', async () => {
  const page = await open();
  await start(page, 5);
  for (let k = 0; k < 40; k++) {
    const w = await now(page);
    const short = w.others.find(o => o.length < plain(w).length);
    await keys(page, short || plain(w));
    await page.keyboard.press('Enter');
    assert.equal(await score(page), k + 1, `${short} for ${w.word}`);
    if (short) {
      assert.match(await page.textContent('#notes'), new RegExp('בכתיב מלא: ' + w.word));
      return close(page);
    }
    await page.keyboard.press('Enter');
  }
  assert.fail('no word with a defective spelling came up');
});

test('the first page asks for a level and says nothing about grades', async () => {
  const page = await open();
  assert.deepEqual(await page.$$eval('#pick button', all => all.map(b => b.textContent)), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  assert.ok(!/כית/.test(await page.evaluate(() => document.body.innerText)));
  await start(page, 10);
  assert.equal(await level(page), 'רמה 10');
  await page.click('#play [data-home]');
  assert.match(await page.textContent('#resume'), /ברמה 10/);
  assert.deepEqual(await page.$$eval('#pick .mine', all => all.map(b => b.textContent)), ['10']);
  await close(page);
});

test('another spelling that many people use is right, and the usual one is shown', async () => {
  const page = await open();
  await start(page, 10);
  for (let k = 0; k < 60; k++) {
    const w = await now(page);
    const longer = w.others.find(o => o.length > w.word.length);
    await keys(page, longer || plain(w));
    await page.keyboard.press('Enter');
    assert.equal(await score(page), k + 1, `${longer} for ${w.word}`);
    if (longer) {
      assert.match(await page.textContent('#notes'), new RegExp('כותבים גם כך: ' + w.word));
      return close(page);
    }
    await page.keyboard.press('Enter');
  }
  assert.fail('no word with a longer spelling came up');
});

test('a mistake: both words are shown, the child writes it again, and the word comes back', async () => {
  const page = await open();
  await start(page, 3);
  const w = await now(page), right = plain(w), wrong = right.slice(0, -1) + (right.endsWith('ץ') ? 'ם' : 'ץ');
  await keys(page, wrong);
  await page.keyboard.press('Enter');
  assert.match(await ask(page), /טעות אחת/);
  assert.deepEqual(await answer(page), [wrong, right]);
  assert.equal(await page.locator('#answer .tile.bad').count(), 1);
  assert.equal(await page.locator('#answer .tile.fix').count(), 1);
  assert.match(await page.textContent('#notes'), /כותבים/);
  assert.equal(await score(page), 0);
  await keys(page, right);                             // just start typing: it means "again"
  assert.equal(await ask(page), 'עכשיו כותבים אותה שוב');
  await page.keyboard.press('Enter');
  assert.equal(await ask(page), 'עכשיו זה נכון!');
  assert.equal(await score(page), 0);                  // a copied word is not counted
  let back = 0;
  for (let k = 1; k <= 12 && back < 2; k++) {
    await page.keyboard.press('Enter');
    const n = await now(page);
    if (n.word === w.word) { back++; if (back === 1) assert.equal(k, 4); }
    await keys(page, plain(n));
    await page.keyboard.press('Enter');
  }
  assert.ok(back >= 1);
  await close(page);
});

test('asking for the answer, peeking, and skipping', async () => {
  const page = await open();
  await start(page, 6);
  let w = await now(page);
  await page.click('#alt');
  assert.equal(await ask(page), 'ככה כותבים את המילה:');
  assert.deepEqual(await answer(page), [plain(w)]);
  await page.click('#go');
  assert.equal(await page.isDisabled('#go'), true);
  await page.click('#alt');
  assert.equal(await page.textContent('#notes'), w.word);
  await page.click('#alt');
  assert.equal(await page.textContent('#notes'), '');
  await keys(page, 'ץץ');
  await page.keyboard.press('Enter');
  await page.click('#alt');                            // the next word
  assert.notEqual((await now(page)).word, w.word);
  assert.equal(await ask(page), 'כתבו את המילה ששמעתם');
  await close(page);
});

test('Enter checks the word also after a button was clicked', async () => {
  const page = await open();
  await start(page, 2);
  for (const [k, id] of ['speak', 'slow', 'withSentence', 'harder', 'easier'].entries()) {
    await page.click('#' + id);
    const w = await now(page);
    await keys(page, plain(w));
    await page.keyboard.press('Enter');
    assert.equal(await score(page), k + 1, id);
    await page.keyboard.press('Enter');
    assert.equal(await ask(page), 'כתבו את המילה ששמעתם');
  }
  assert.equal(await level(page), 'רמה 2');
  await close(page);
});

test('easier and harder, from the first level to the last', async () => {
  const page = await open();
  await start(page, 8);
  await page.click('#harder'); await page.click('#harder');
  assert.equal(await level(page), 'רמה 10');
  assert.equal(await page.isDisabled('#harder'), true);
  assert.equal((await now(page)).level, 10);
  for (let k = 9; k >= 1; k--) { await page.click('#easier'); assert.equal(await level(page), `רמה ${k}`); assert.equal((await now(page)).level, k); }
  assert.equal(await page.isDisabled('#easier'), true);
  await page.click('#harder');
  for (let k = 0; k < 5; k++) { const w = await now(page); await keys(page, plain(w)); await page.keyboard.press('Enter'); if (k < 4) await page.keyboard.press('Enter'); }
  assert.match(await page.textContent('#nudge'), /קשות יותר/);
  for (let k = 0; k < 3; k++) { await page.keyboard.press('Enter'); await keys(page, 'ץץ'); await page.keyboard.press('Enter'); await page.click('#alt'); }
  await close(page);
});

test('progress stays after closing, and the list of words to repeat works', async () => {
  const page = await open();
  await start(page, 2);
  const missed = [];
  for (let k = 0; k < 2; k++) {
    missed.push((await now(page)).word);
    await page.click('#alt');
    await page.click('#alt');
  }
  await page.reload();
  assert.equal(await page.textContent('#resume'), 'להמשיך ברמה 2');
  assert.equal(await page.textContent('#openList'), 'מילים לחזרה: 2');
  await page.click('#openList');
  assert.deepEqual((await page.$$eval('#missed li', l => l.map(x => x.textContent))).sort(), [...missed].sort());
  for (let round = 0; round < 2; round++) {            // twice right, and the list is empty
    if (round) await page.click('#openList');
    await page.click('#practise');
    assert.equal(await level(page), 'חזרה');
    for (let k = 0; k < 2; k++) { const w = await now(page); assert.ok(missed.includes(w.word)); await keys(page, plain(w)); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); }
    assert.equal(await ask(page), 'סיימתם לחזור על המילים');
    await page.click('#alt');
  }
  assert.equal(await page.isHidden('#openList'), true);
  await page.click('#openAbout');
  await page.click('#reset'); await page.click('#reset');
  await page.click('#about [data-home]');
  assert.equal(await page.isHidden('#resume'), true);
  await close(page);
});

test('the sound: word, sentence, word; again with the space bar; slowly', async () => {
  const page = await open();
  await start(page, 1);
  const w = await now(page), file = id => `audio/${id[0]}/${id}.mp3`;
  await page.waitForFunction(() => window.heard.length === 3 && window.heard.every(h => h.ended), null, { timeout: 20000 });
  assert.deepEqual(await page.evaluate(() => window.heard.map(h => h.clip)), [file(w.clip), file(w.sentenceClip), file(w.clip)]);
  await page.keyboard.press('Space');
  await page.click('#slow');
  await page.waitForFunction(() => window.heard.length === 5 && window.heard[4].ended, null, { timeout: 10000 });
  assert.deepEqual(await page.evaluate(() => window.heard.slice(3).map(h => [h.clip, h.rate])), [[file(w.clip), 1], [file(w.clip), .65]]);
  await close(page);
});

test('without internet: the app opens and the open level can be played', async () => {
  const page = await open({ sw: 'allow' });
  await start(page, 1);
  const total = await page.evaluate(() => new Set(WORDS.filter(w => w[3] === 1).flatMap(w => [w[4], w[5]])).size);     // בן and בין share one
  const stored = () => page.evaluate(async () => (await (await caches.open('kan-kotvim-sound')).keys()).length);
  for (let k = 0; k < 300 && await stored() < total; k++) await page.waitForTimeout(200);
  assert.ok(await stored() >= total);
  await page.context().setOffline(true);
  server.closeAllConnections();
  await page.reload();
  await page.click('#resume');
  await page.waitForFunction(() => window.heard.length === 3 && window.heard.every(h => h.ended), null, { timeout: 20000 });
  const w = await now(page);
  await keys(page, plain(w));
  await page.keyboard.press('Enter');
  assert.equal(await score(page), 1);
  assert.equal(await page.textContent('#nudge'), '');
  page.errors = page.errors.filter(e => !/Failed to load resource/.test(e));      // recordings of other levels
  await close(page);
});

test('a new version replaces the old one from the first page, not in the middle of a word', async () => {
  const page = await open({ sw: 'allow' });
  const isSecond = () => page.evaluate(() => document.body.hasAttribute('data-second'));
  const names = () => page.evaluate(async () => (await caches.keys()).filter(k => k.includes('-app-')).join());
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  assert.equal(await isSecond(), false);
  try {
    second = true;
    await start(page, 1);
    const word = (await now(page)).word;
    await page.evaluate(() => navigator.serviceWorker.ready.then(r => r.update()));
    for (let k = 0; k < 50 && !/^kan-kotvim-app-second-\w+$/.test(await names()); k++) await page.waitForTimeout(100);
    assert.match(await names(), /^kan-kotvim-app-second-\w+$/);
    assert.equal(await isSecond(), false);
    assert.equal((await now(page)).word, word);
    second = false;                                    // and back, this time from the first page
    await page.reload();
    await page.waitForFunction(() => !document.body.hasAttribute('data-second'), null, { timeout: 5000 });
    assert.equal(await page.isHidden('#home'), false);
  } finally { second = false; }
  await close(page);
});

test('Chrome agrees to install it', async () => {
  const page = await open({ sw: 'allow' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await page.context().newCDPSession(page);
  const { errors, data } = await cdp.send('Page.getAppManifest');
  assert.deepEqual(errors, []);
  assert.equal(JSON.parse(data).name, 'כאן כותבים');
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors.filter(e => e.errorId !== 'in-incognito'), []);
  await close(page);
});

test('nothing runs off the side of the screen, from a small phone to a Chromebook', async () => {
  const page = await open();
  const long = await page.evaluate(() => WORDS.map(w => w[0]).sort((a, b) => b.length - a.length)[0]);
  const wide = () => page.evaluate(() => {
    const over = [...document.querySelectorAll('main:not([hidden]) *')].filter(e => { const b = e.getBoundingClientRect(); return b.width && getComputedStyle(e).position !== 'absolute' && (b.left < -1 || b.right > innerWidth + 1); }).map(e => e.id || e.className || e.tagName);
    return [document.documentElement.scrollWidth - innerWidth, ...over];
  });
  for (const [width, height] of [[320, 568], [360, 640], [412, 780], [768, 1000], [1024, 600], [1366, 657]]) {
    await page.setViewportSize({ width, height });
    await page.goto(root);
    assert.deepEqual(await wide(), [0], `home at ${width}`);
    await start(page, 8);
    assert.deepEqual(await wide(), [0], `play at ${width}`);
    await keys(page, 'אבגדהוזחטיכלמנסע');              // the longest that can be typed
    assert.deepEqual(await wide(), [0], `16 letters at ${width}`);
    await page.keyboard.press('Enter');
    assert.deepEqual(await wide(), [0], `answer at ${width}`);
    if (width >= 1024) assert.ok(await page.evaluate(() => document.querySelector('#go').getBoundingClientRect().bottom <= innerHeight), `the button is in view at ${width}`);
    await page.click('#play [data-home]');
    await page.click('#openAbout');
    assert.deepEqual(await wide(), [0], `about at ${width}`);
  }
  assert.ok(long.length <= 16, long);
  await close(page);
});
