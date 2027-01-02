// Drives the built site headlessly: node test/browser.cjs [folder for screenshots] [site file]
// Needs Playwright and its Chromium. Not part of npm test.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { chromium } = require('playwright');

const site = `file://${path.resolve(process.argv[3] ?? path.join(__dirname, '../site/index.html'))}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'storefront-'));
const shots = process.argv[2];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async (size, more) => {
    const p = await (await browser.newContext({ viewport: size, ...more })).newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    return p;
  };
  const p = await open({ width: 1360, height: 860 });
  const shot = async (n, q = p) => { if (shots) { await q.waitForTimeout(250); await q.screenshot({ path: path.join(shots, `${n}.png`) }); } };
  const act = (a, arg, q = p) => q.click(`#editor [data-act="${a}"]${arg === undefined ? '' : `[data-arg="${arg}"]`}`);
  const pane = async (n, q = p) => { if (await q.locator('#editor .back').count()) await q.click('#editor .back'); await act('tab', n, q); };
  const login = async (q) => { await q.fill('#login-user', 'owner'); await q.fill('#login-pass', 'testing-pass-1'); await q.click('#login .main'); await q.waitForSelector('aside'); };

  await p.goto(site);
  assert.equal(await p.locator('[contenteditable]').count(), 0, 'visitors cannot edit text');
  // Make a login, replacing a built-in one if there is one, and stay logged in after a reload.
  await act('open');
  if (await p.textContent('#login-title') === 'Log in') await act('newlogin'); await login(p); await shot('menu');
  await p.reload();
  assert.equal(await p.textContent('#editor .open'), 'Settings');
  await act('open'); await pane('account'); await act('logout');
  await p.reload();
  assert.equal(await p.textContent('#editor .open'), 'Log in');
  await act('open'); await login(p);

  // Type on the page; undo brings the text back.
  await p.fill('#hero h1', 'Made up close');
  await pane('pages');
  assert.ok((await p.textContent('[data-key="s:hero"] summary')).includes('Made up close'));
  await act('undo');
  assert.equal(await p.textContent('#hero h1'), 'Close Quarter Printing');
  await act('redo');
  assert.equal(await p.textContent('#hero h1'), 'Made up close');

  // A text edit followed directly by a click must not lose the click.
  await p.click('[data-key="s:hero"] summary');
  await p.fill('#f-sections-0-button', 'Browse');
  await act('copy', 0);
  assert.equal(await p.locator('main .hero').count(), 2);
  await act('undo');

  // Add a section, then give it its own colors.
  await act('add', 'columns');
  assert.equal(await p.locator('main #columns .cols > div').count(), 3);
  await p.selectOption('#f-sections-1-tone', 'custom');
  await p.fill('#f-sections-1-bg', '#123456');
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#columns')).backgroundColor), 'rgb(18, 52, 86)');
  assert.equal(await p.inputValue('#f-sections-1-ink'), '#ffffff', 'text stays readable on a dark color');
  await p.evaluate(() => document.querySelector('#columns').scrollIntoView()); await shot('section');

  // Add a page; it joins the menu and can be edited.
  await act('addpage', 'about');
  await p.waitForSelector('main .pagehead');
  assert.ok((await p.locator('header nav a').allTextContents()).includes('About'));
  await p.fill('#f-pages-0-title', 'Our shop');
  assert.equal(await p.textContent('.pagehead h1'), 'Our shop');
  assert.equal(await p.textContent('.chipset .on'), 'Our shop');
  await p.fill('.pagehead h1', 'The shop');
  assert.equal(await p.inputValue('#f-pages-0-title'), 'The shop');
  await shot('page');

  for (const name of ['colors', 'type', 'layout', 'menu', 'shop', 'options', 'search', 'css', 'publish', 'account', 'listings']) await pane(name);
  await p.fill('#list-search', 'planter');
  await p.click('[data-key="bulk"] summary');
  await p.fill('#bulk-cat', 'Garden'); await act('bulk', 'category');
  await p.fill('#list-search', '');
  await p.goto(`${site}#shop`);
  assert.ok((await p.locator('.chip').allTextContents()).includes('Garden'));
  await shot('listings');
  await pane('layout'); await p.fill('#f-theme-glass', '0.02');
  await shot('clear-shop');
  await p.goto(`${site}#home`); await p.evaluate(() => scrollTo(0, 560)); await shot('clear-home'); await p.fill('#f-theme-glass', '0.2'); await p.evaluate(() => scrollTo(0, 1000)); await shot('tiles');
  await p.goto(`${site}#item-sample-2`); await shot('clear-item');
  const back = await p.locator('#site .more.back').boundingBox(), photo = await p.locator('#gallery').boundingBox();
  assert.ok(back.height < 60 && back.y + back.height <= photo.y, 'the back link sits above the photo');
  await p.click('#site .more.back');
  assert.equal(await p.evaluate(() => location.hash), '#shop');
  await p.fill('#f-theme-glass', '0.58');
  await pane('layout'); await p.selectOption('#f-theme-header', 'bar');
  await pane('type'); await p.selectOption('#f-theme-headingFont', 'playfair');
  await pane('css'); await p.fill('#f-theme-css', '.brand{text-transform:uppercase}');
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.brand')).textTransform), 'uppercase');
  await p.goto(`${site}#home`); await shot('styled');

  // The downloaded site carries all of it and keeps the settings locked.
  await pane('publish');
  const [file] = await Promise.all([p.waitForEvent('download'), act('site')]);
  const out = path.join(tmp, 'index.html');
  await file.saveAs(out);
  const q = await open({ width: 390, height: 844 });
  await q.goto(`file://${out}`);
  assert.equal(await q.textContent('#hero h1'), 'Made up close');
  for (const w of [360, 700, 1280]) for (const h of ['home', 'shop', 'item-sample-1', 'page-about']) {
    await q.setViewportSize({ width: w, height: 800 });
    await q.goto(`file://${out}#${h}`);
    assert.ok(await q.evaluate(() => document.documentElement.scrollWidth) <= w, `${h} scrolls sideways at ${w}`);
  }
  await q.setViewportSize({ width: 390, height: 844 });
  await q.goto(`file://${out}#home`);
  await q.click('#editor .open');
  assert.equal(await q.textContent('#login-title'), 'Log in');
  await login(q); await shot('phone', q); await pane('pages', q); await shot('phone-pages', q);

  // Browsers that cannot bend the live page get aligned copies behind each pane.
  const s = await open({ width: 390, height: 844 }, { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  await s.goto(site); await s.waitForSelector('header .refract');
  await s.evaluate(() => scrollTo(0, 430)); await s.waitForTimeout(300);
  const gap = await s.evaluate(() => {
    const a = document.querySelector('#site > main').getBoundingClientRect(), b = document.querySelector('header .refract main').getBoundingClientRect();
    return Math.hypot(a.left - b.left, a.top - b.top);
  });
  assert.ok(gap < 1, `the copy is ${gap}px out of line`);
  assert.equal(await s.evaluate(() => { const ids = [...document.querySelectorAll('[id]')].map((x) => x.id); return ids.length - new Set(ids).size; }), 0);
  const panes = await s.evaluate(() => [...document.querySelectorAll('.refract')].map((x) => [x.style.filter, x.firstChild.style.filter, getComputedStyle(x).overflow]));
  assert.ok(panes.every(([outer, inner, clip]) => !outer && inner && clip === 'hidden'), 'the rounded pane trims the bent layer');
  assert.equal(await s.evaluate(() => getComputedStyle(document.querySelector('#site > main .tile .refract img')).objectFit), 'cover', 'copied photos are cropped like the originals');
  await shot('mirror-home', s);
  await s.evaluate(() => scrollTo(0, 900)); await shot('mirror-tiles', s);
  await s.goto(`${site}#item-sample-2`); await s.evaluate(() => scrollTo(0, 180)); await shot('mirror-item', s);
  await s.goto(`${site}#shop`); await s.fill('#shop-search', 'vase'); assert.equal(await s.locator('#results .card').count(), 3); await shot('mirror-shop', s);

  assert.deepEqual(errors, []);
  await browser.close();
  fs.rmSync(tmp, { recursive: true });
  console.log('Browser checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
