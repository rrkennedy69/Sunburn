// Walks through the Website Builder headlessly and saves what it makes: node test/builder.cjs <folder>
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const site = `file://${path.join(__dirname, '../site/index.html')}`, out = path.resolve(process.argv[2]);
fs.mkdirSync(out, { recursive: true });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const CSV = `TITLE,DESCRIPTION,PRICE,CURRENCY_CODE,QUANTITY,TAGS,IMAGE1,VARIATION 1 TYPE,VARIATION 1 NAME,VARIATION 1 VALUES,SKU\n${['Spiral vase', 'Wave planter', 'Cable tray', 'Wall hook'].map((t, i) => `${t},"About the ${t}",${20 + i},USD,8,home,https://i.etsystatic.com/${i}.jpg,${i ? ',,' : 'Color,Color,"Red,Blue"'},S${i}`).join('\n')}\n`;

(async () => {
  const browser = await chromium.launch(), errors = [];
  const open = async (size) => {
    const p = await (await browser.newContext({ viewport: size })).newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route(/etsystatic/, (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
    await p.goto(site);
    await p.click('#editor .open');
    await p.fill('#login-user', 'owner'); await p.fill('#login-pass', 'testing-pass-1'); await p.click('#login .main');
    await p.click('#editor .start');
    return p;
  };
  const p = await open({ width: 1440, height: 900 });
  let n = 0;
  const at = async (name, q = p) => { assert.equal(await q.textContent('.guide h2'), name); await q.waitForTimeout(350); await q.screenshot({ path: path.join(out, `${q === p ? '' : 'phone-'}${String(++n).padStart(2, '0')}.png`) }); };
  const next = (q = p) => q.click('.foot .main');
  const act = (a, arg) => p.click(`#editor [data-act="${a}"]${arg === undefined ? '' : `[data-arg="${arg}"]`}`);

  await p.fill('#f-builder-what', '3D printed vases'); await at('Your business'); await next();
  await act('look', 'Boutique');
  assert.equal(await p.locator('#site .wall').count(), 0);
  assert.equal(await p.getAttribute('.pick[data-arg=Boutique]', 'aria-pressed'), 'true');
  await at('Choose a look');
  await act('look', 'Workshop'); await next(); await at('Background and glass'); await next();
  await act('arrange', 'Story');
  assert.deepEqual(await p.locator('main > section').evaluateAll((l) => l.map((x) => x.id)), ['hero', 'about', 'products', 'contact']);
  await at('Home page'); await next();
  await p.click('.ideas button >> nth=1');
  assert.equal(await p.textContent('#hero h1'), '3D printed vases from Close Quarter Printing');
  await at('Headline'); await next();
  await p.setInputFiles('[data-csv]', { name: 'etsy.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await p.waitForFunction(() => document.querySelectorAll('.goods fieldset').length === 4);
  await p.fill('#f-listings-0-category', 'Vases'); await p.fill('#f-listings-1-category', 'Planters'); await p.check('#f-listings-0-featured');
  await at('Products');
  assert.equal(await p.evaluate(() => location.hash), '#shop');
  await next();
  await p.check('[data-page=about]');
  const about = await p.evaluate(() => JSON.parse(localStorage.getItem('storefront-draft')).pages.findIndex((x) => x.id === 'about'));
  await p.fill(`#f-pages-${about}-sections-0-text`, 'I print every piece in my own workshop.');
  await p.check('[data-page=questions]'); await p.fill('#f-builder-answers-time', '3 to 5 business days'); await act('answers');
  assert.deepEqual(await p.locator('main summary').allTextContents(), ['How do I order?', 'How long until my order ships?']);
  assert.deepEqual(await p.locator('header nav a').allTextContents(), ['Shop', 'About', 'Questions'], 'no menu link appears twice');
  await at('Pages'); await next();
  await p.fill('#f-shop-email', 'hello@example.com'); await at('Contact and social'); await next();
  await act('describe'); await at('Google and sharing'); await next();
  await at('Launch on Shopify');
  // The home page's own "about" section still has its starter text: the check sends you to fix it.
  assert.ok((await p.locator('.checks .bad').allTextContents()).some((t) => t.includes('starter text')));
  await p.click('.checks .bad [data-act=step]');
  await p.fill('#about .lede', 'Made one layer at a time.');
  await p.selectOption('#jump', '9');
  if (await p.locator('[data-act=wording]').count()) await act('wording');
  assert.equal(await p.locator('.checks .bad').count(), 0);
  assert.equal(await p.textContent('.guide h3'), 'Ready to launch');
  await p.check('#f-builder-did-account');
  for (const [a, f] of [['csvout', 'shopify-products.csv'], ['themeout', 'shopify-theme.zip']]) {
    const [d] = await Promise.all([p.waitForEvent('download'), act(a)]);
    assert.equal(d.suggestedFilename(), f);
    await d.saveAs(path.join(out, f));
  }
  await p.screenshot({ path: path.join(out, '11.png') });
  // Leaving and coming back continues at the same step, with its ticks.
  await p.reload(); await p.click('#editor .open');
  assert.ok((await p.textContent('.start')).includes('step 10'));
  await p.click('.start'); assert.ok(await p.isChecked('#f-builder-did-account'));
  fs.writeFileSync(path.join(out, 'store.json'), await p.evaluate(() => localStorage.getItem('storefront-draft')));

  const q = await open({ width: 390, height: 844 }); n = 0;
  await at('Your business', q); await next(q); await at('Choose a look', q);
  for (let i = 0; i < 9; i++) {
    assert.ok(await q.evaluate(() => { const b = document.querySelector('.guide .body'); return b.scrollWidth <= b.clientWidth; }), 'nothing is cut off at the side');
    if (i < 8) await next(q);
  }
  await at('Launch on Shopify', q);
  assert.deepEqual(errors, []);
  await browser.close();
  console.log('Builder checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
