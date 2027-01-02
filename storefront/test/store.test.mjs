import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, listingsFromCsv, mergeListings, findListings, checkout, money, textOn, decode, makeLogin, checkLogin, newerLogin, checkStore, videoOf, anyLink, SECTION_DEFAULTS } from '../src/store.js';
import { zip, productsCsv, themeFiles, launchChecks, shopifyWording } from '../src/shopify.js';
import { arrange, answersText } from '../src/builder.js';
import { renderSite, themeStyle, buildHtml, customCss, siteClass } from '../src/render.js';
import { lensMap, lensFilter } from '../src/glass.js';
import { build } from '../build.mjs';
import { fetchListings } from '../sync-etsy.mjs';

const base = () => JSON.parse(readFileSync(new URL('../store.json', import.meta.url), 'utf8'));
const CSV = '\uFEFFTITLE,DESCRIPTION,PRICE,CURRENCY_CODE,QUANTITY,IMAGE1,IMAGE2,VARIATION 1 VALUES\r\n'
  + '"Tray, large","Line one\nsays ""hi""",12.50,USD,3,https://i.etsystatic.com/a.jpg,,\r\n'
  + 'Dad&#39;s mug,,20.00,GBP,0,https://i.etsystatic.com/b.jpg,https://i.etsystatic.com/c.jpg,"Red,Blue"\r\n';

test('CSV keeps commas, quotes and line breaks inside quotes', () => {
  assert.deepEqual(parseCsv('a,"b,""c""\nd"\r\n1,2'), [['a', 'b,"c"\nd'], ['1', '2']]);
});

test('Etsy CSV becomes listings', () => {
  const [a, b] = listingsFromCsv(CSV);
  assert.equal(a.title, 'Tray, large');
  assert.equal(a.price, 12.5);
  assert.deepEqual(a.images, ['https://i.etsystatic.com/a.jpg']);
  assert.equal(b.title, "Dad's mug");
  assert.equal(b.quantity, 0);
  assert.equal(money(b), 'From £20.00');
  assert.throws(() => listingsFromCsv('x,y\n1,2'), /TITLE/);
});

test('re-import drops samples, updates prices, keeps choices and manual listings', () => {
  const first = mergeListings(base().listings, listingsFromCsv(CSV));
  assert.equal(first.length, 2);
  Object.assign(first[0], { featured: true, category: 'Trays', buyUrl: 'https://pay.example/x' });
  first.push({ id: 'mine', source: 'manual', title: 'Mine' });
  const again = mergeListings(first, listingsFromCsv(CSV.replace('12.50', '15.00')));
  assert.equal(again.length, 3);
  assert.equal(again[0].price, 15);
  assert.equal(again[0].featured, true);
  assert.equal(again[0].category, 'Trays');
  assert.equal(again[2].id, 'mine');
});

test('buy button prefers own checkout, then the listing, then a shop search', () => {
  const s = base();
  assert.equal(checkout(s, { title: 'A b', url: 'https://www.etsy.com/listing/1', buyUrl: 'https://buy.stripe.com/x' }).label, 'Buy now');
  assert.equal(checkout(s, { title: 'A b', url: 'https://www.etsy.com/listing/1' }).url, 'https://www.etsy.com/listing/1');
  assert.equal(checkout(s, { title: 'A b', url: 'javascript:alert(1)' }).url, 'https://www.etsy.com/shop/CloseQuarterPrinting?search_query=A%20b');
});

test('search, collection and sort work together', () => {
  const r = findListings(base(), { query: 'vase', category: 'vases', sort: 'high' });
  assert.deepEqual(r.map((l) => l.price), [38, 34, 30]);
});

test('listing text and settings cannot inject markup', () => {
  const s = base();
  Object.assign(s.listings[0], { title: '<img src=x onerror=1>', description: '</script><script>1', images: ['javascript:1'] });
  s.theme.background = 'red;} body{display:none';
  for (const html of [renderSite(s), renderSite(s, 'shop'), renderSite(s, 'item-sample-1')]) assert.ok(!/<img src=x|<script|javascript:/.test(html));
  assert.match(themeStyle(s), /--bg:#ffffff/);
  assert.equal(buildHtml({ store: s, css: '', js: '' }).match(/<script/g).length, 2);
});

test('login accepts only the right name and password, and stores neither', async () => {
  const auth = await makeLogin('Owner', 'correct horse');
  assert.ok(await checkLogin(auth, ' owner', 'correct horse'));
  assert.ok(!await checkLogin(auth, 'owner', 'correct horsf'));
  assert.ok(!await checkLogin(auth, 'other', 'correct horse'));
  assert.ok(!/owner|horse/i.test(JSON.stringify(auth)));
});

test('a login changed later beats the built-in one, and one without a date never does', () => {
  assert.deepEqual(newerLogin({ hash: 'built-in', at: 5 }, { hash: 'changed', at: 9 }).hash, 'changed');
  assert.deepEqual(newerLogin({ hash: 'built-in', at: 5 }, { hash: 'old draft' }).hash, 'built-in');
  assert.deepEqual(newerLogin(undefined, { hash: 'draft' }).hash, 'draft');
});

test('shop background is drawn once, and only from a safe picture', () => {
  const s = base();
  s.theme.wallpaper = 'data:image/png;base64,AAAA';
  assert.match(renderSite(s), /class="wall"><img src="data:image/);
  assert.equal(buildHtml({ store: s, css: '', js: '' }).split('base64,AAAA').length, 2);
  s.theme.wallpaper = 'javascript:1';
  assert.ok(!renderSite(s).includes('class="wall"'));
});

test('a backup from the first version opens with every new setting filled in', () => {
  const old = base();
  ['pages', 'menu', 'palettes'].forEach((k) => delete old[k]);
  const s = checkStore(old);
  assert.deepEqual([s.pages, s.menu, s.palettes], [[], [], []]);
  assert.equal(s.shop.showPrices, true);
  assert.equal(s.sections[0].align, '');
  assert.equal(s.sections[0].title, 'Close Quarter Printing');
});

test('added pages and every section type render', () => {
  const s = checkStore(base());
  const types = ['hero', 'spotlight', 'products', 'collections', 'media', 'text', 'columns', 'gallery', 'video', 'quotes', 'faq', 'contact', 'etsy'];
  s.pages.push({ id: 'all', title: 'All', nav: true, sections: types.map((type) => ({ id: `x-${type}`, type, on: true, title: 'T', text: 'Q\nA', items: [{ text: 'a', image: 'art:1' }] })) });
  checkStore(s);
  const html = renderSite(s, 'page-all');
  types.forEach((t) => assert.ok(html.includes(`id="x-${t}"`), t));
  assert.ok(renderSite(s).includes('href="#page-all"'));
  assert.ok(renderSite(s, 'page-nope').includes('That page is gone'));
});

test('owner links, videos and CSS are limited to safe forms', () => {
  assert.equal(anyLink('#page-about'), '#page-about');
  assert.equal(anyLink('javascript:alert(1)'), '');
  assert.equal(videoOf('https://www.youtube.com/watch?v=abcdefghijk').frame, 'https://www.youtube-nocookie.com/embed/abcdefghijk');
  assert.equal(videoOf('https://vimeo.com/12345').frame, 'https://player.vimeo.com/video/12345');
  assert.equal(videoOf('https://evil.example/x'), null);
  const s = base();
  s.theme.css = '</style><script>1</script>';
  assert.ok(!/<\/style|<\/script/.test(customCss(s)));
});

test('shop options change what visitors see', () => {
  const s = checkStore(base());
  s.listings[0].quantity = 0;
  s.listings[1].badge = 'New';
  Object.assign(s.shop, { showPrices: false, hideSold: true, showSearch: false });
  const html = renderSite(s, 'shop');
  assert.ok(!html.includes('$38.00') && !html.includes('Ember') && !html.includes('shop-search'));
  assert.ok(html.includes('>New</b>'));
});

test('the glass setting runs from almost transparent to almost solid', () => {
  const at = (glass) => { const s = base(); s.theme.glass = glass; return [themeStyle(s), siteClass(s)]; };
  const num = (css, k) => Number(new RegExp(`--${k}:([\\d.]+)`).exec(css)[1]);
  const [clear, clearClass] = at(0.02), [solid, solidClass] = at(0.95);
  for (const k of ['frost-a', 'frost-b', 'panel', 'clear', 'blur']) {
    assert.ok(num(clear, k) <= 3, k);
    assert.ok(num(solid, k) > 25, k);
  }
  assert.ok(clearClass.includes('g-clear') && !solidClass.includes('g-clear'));
});

test('the lens bends light inwards at the rim and not in the middle', () => {
  const w = 200, h = 60, map = lensMap(w, h, 30, 20);
  const at = (x, y) => [...map.slice((y * w + x) * 4, (y * w + x) * 4 + 2)];
  assert.deepEqual(at(100, 30), [128, 128]);
  assert.ok(at(1, 30)[0] > 190 && at(198, 30)[0] < 66, 'sides');
  assert.ok(at(100, 1)[1] > 190 && at(100, 58)[1] < 66, 'top and bottom');
  assert.ok(Math.abs(at(1, 30)[0] - 128) > Math.abs(at(12, 30)[0] - 128), 'fades away from the rim');
});

test('the bend is placed relative to its pane, or Safari draws it somewhere else', () => {
  const svg = lensFilter({ id: 'a', map: 'data:,', blur: 1, reach: 20, rainbow: 0.4 });
  assert.ok(!svg.includes('userSpaceOnUse'));
  assert.match(svg, /<filter id="a" x="0" y="0" width="1" height="1"/);
  assert.match(svg, /<feImage href="data:," preserveAspectRatio="none"/);
});

test('button text contrasts with the accent', () => {
  assert.equal(textOn('#ffcf33'), '#000000');
  assert.equal(textOn('#0a5cff'), '#ffffff');
  assert.equal(decode('a &amp; b'), 'a & b');
});

test('committed site matches its sources', () => {
  const strip = (h) => h.replace(/© \d{4}/g, '');
  assert.equal(strip(readFileSync(new URL('../site/index.html', import.meta.url), 'utf8')), strip(build()));
});

test('Etsy API sync pages through listings and adds photos and sections', async () => {
  const all = Array.from({ length: 101 }, (_, i) => ({ listing_id: i + 1, title: `T${i} &amp; co`, description: '', price: { amount: 1250, divisor: 100, currency_code: 'USD' }, quantity: 1, shop_section_id: 7, url: `https://www.etsy.com/listing/${i + 1}` }));
  const get = async (url, { headers }) => {
    assert.equal(headers['x-api-key'], 'k:s');
    const u = new URL(url), q = u.searchParams;
    const results = u.pathname.endsWith('/shops') ? [{ shop_id: 9, shop_name: 'Demo' }]
      : u.pathname.endsWith('/sections') ? [{ shop_section_id: 7, title: 'Trays' }]
        : u.pathname.endsWith('/batch') ? q.get('listing_ids').split(',').map((id) => ({ listing_id: +id, images: [{ rank: 2, url_fullxfull: 'https://b' }, { rank: 1, url_fullxfull: 'https://a' }] }))
          : all.slice(+q.get('offset'), +q.get('offset') + 100);
    return { ok: true, json: async () => ({ count: 101, results }) };
  };
  const out = await fetchListings('demo', 'k:s', get);
  assert.equal(out.length, 101);
  assert.equal(out[0].title, 'T0 & co');
  assert.equal(out[0].price, 12.5);
  assert.equal(out[100].category, 'Trays');
  assert.deepEqual(out[100].images, ['https://a', 'https://b']);
  await assert.rejects(fetchListings('demo', 'k:s', async () => ({ ok: false, status: 403 })), /403/);
});

// ---- Shopify ----
const ETSY = 'TITLE,DESCRIPTION,PRICE,CURRENCY_CODE,QUANTITY,TAGS,IMAGE1,IMAGE2,IMAGE3,VARIATION 1 TYPE,VARIATION 1 NAME,VARIATION 1 VALUES,VARIATION 2 TYPE,VARIATION 2 NAME,VARIATION 2 VALUES,SKU\r\n'
  + '"Desk tray, large","Holds <pens>\n\nSecond",12.5,USD,7,"desk_tray,office",https://i.etsystatic.com/a.jpg,https://i.etsystatic.com/b.jpg,https://i.etsystatic.com/c.jpg,Color,Color,"Red,Blue",Size,Size,"S,M",A1\r\n'
  + 'Hook,Small,4,USD,3,,https://i.etsystatic.com/d.jpg,,,,,,,,,H1\r\n';
const shopOf = (edit = () => {}) => { const s = checkStore(base()); s.listings = mergeListings(s.listings, listingsFromCsv(ETSY)); edit(s); return s; };
const sheet = (s) => { const [head, ...rows] = parseCsv(productsCsv(s)); return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]]))); };

test('Etsy listings become a Shopify product file with every variant, photo and collection', () => {
  const rows = sheet(shopOf((s) => { s.listings[0].category = 'Desk'; s.listings[0].featured = true; s.listings[0].badge = 'New'; s.listings[1].hidden = true; }));
  const tray = rows.filter((r) => r['URL handle'] === 'desk-tray-large'), [hook] = rows.filter((r) => r['URL handle'] === 'hook');
  assert.equal(rows.length, 5);
  assert.deepEqual(tray.map((r) => `${r['Option1 value']}/${r['Option2 value']}`), ['Red/S', 'Red/M', 'Blue/S', 'Blue/M']);
  assert.deepEqual(tray.map((r) => r['Inventory quantity']), ['2', '2', '2', '1'], 'stock is shared out, not multiplied');
  assert.deepEqual(tray.map((r) => r['Product image URL'].slice(-5)), ['a.jpg', 'b.jpg', 'c.jpg', '']);
  assert.deepEqual(tray.map((r) => r.Title), ['Desk tray, large', '', '', '']);
  assert.equal(tray[0].Tags, 'desk tray, office, featured, badge:New');
  assert.equal(tray[0].Collection, 'Desk');
  assert.equal(tray[0].Description, '<p>Holds &#60;pens&#62;</p><p>Second</p>');
  assert.deepEqual([hook['Option1 name'], hook['Option1 value'], hook.SKU, hook.Status], ['Title', 'Default Title', 'H1', 'Draft']);
  assert.ok(!sheet(checkStore(base())).length, 'samples are never exported');
});

const themeOf = (s) => themeFiles(s, { css: '#site a{}\n#editor b{}', js: '' });
test('the Shopify theme has what an upload needs and only settings its sections know', () => {
  const s = shopOf((x) => {
    x.pages.push({ id: 'about', title: 'Our story', nav: true, sections: [{ ...SECTION_DEFAULTS, id: 'm', type: 'media', on: true, title: 'Hi', items: [], image: 'data:image/png;base64,AAEC', url: '#shop-desk' }] });
    x.sections.push({ ...SECTION_DEFAULTS, id: 'v', type: 'video', on: true, items: [], url: 'https://youtu.be/dQw4w9WgXcQ' });
  });
  const f = themeOf(s);
  assert.match(f['layout/theme.liquid'], /\{\{ content_for_header \}\}[\s\S]*\{\{ content_for_layout \}\}/);
  for (const [p, body] of Object.entries(f).filter(([k]) => /^templates\/.*json$/.test(k))) {
    const t = JSON.parse(body);
    assert.deepEqual(Object.keys(t.sections), t.order, p);
    for (const x of Object.values(t.sections)) {
      const schema = JSON.parse(/\{% schema %\}([\s\S]*)\{% endschema %\}/.exec(f[`sections/${x.type}.liquid`])[1]);
      const fits = (values, list) => Object.entries(values).forEach(([k, v]) => {
        const d = list.find((y) => y.id === k);
        assert.ok(d, `${p}: ${x.type} has no setting ${k}`);
        if (d.type === 'range') assert.ok(v >= d.min && v <= d.max && (v - d.min) % d.step === 0, `${p}: ${k} is ${v}`);
        if (d.type === 'select') assert.ok(d.options.some((o) => o.value === v), `${p}: ${k} is ${v}`);
        if (/_file$/.test(k) && v && !/^https?:/.test(v)) assert.ok(f[`assets/${v}`], `${p}: ${v} is missing`);
      });
      fits(x.settings, schema.settings);
      for (const b of Object.values(x.blocks ?? {})) fits(b.settings, schema.blocks[0].settings);
    }
  }
  const page = JSON.parse(f['templates/page.our-story.json']).sections.m.settings;
  assert.equal(page.url, '/collections/desk');
  assert.deepEqual([...f[`assets/${page.image_file}`]], [0, 1, 2]);
  assert.ok(!f['assets/theme.css'].includes('#editor'));
  assert.ok(!JSON.stringify(f).includes('"hash"'), 'the login stays out of the theme');
});

test('words that look like Liquid stay words', () => {
  const f = themeOf(shopOf((s) => { s.pages.push({ id: 'x', title: '{{ shop }} {% x %}', nav: true, sections: [] }); s.sections[0].title = '{{ x }}'; }));
  assert.ok(!/\{\{ shop \}\} |\{% x %\}/.test(f['snippets/nav.liquid']));
  assert.equal(JSON.parse(f['templates/index.json']).sections.hero.settings.title, '{{ x }}');
});

test('the theme ZIP has correct names, sizes and checksums', () => {
  const b = zip({ 'a/b.txt': 'hello', 'c.bin': new Uint8Array([1, 2]) }), v = new DataView(b.buffer);
  assert.equal(v.getUint32(0, true), 0x04034b50);
  assert.equal(v.getUint32(14, true), 0x3610a686, 'CRC-32 of hello');
  assert.equal(v.getUint16(b.length - 12, true), 2);
});

test('launch checks find what is missing, and wording is fixed', () => {
  const s = checkStore(base());
  const bad = () => launchChecks(s).filter((x) => x.must && !x.ok).map((x) => x.step);
  assert.deepEqual(bad(), ['products', 'wording']);
  s.listings = mergeListings(s.listings, listingsFromCsv(ETSY));
  shopifyWording(s);
  assert.equal(s.sections[0].text, 'See the full collection.');
  assert.equal(s.shop.description, 'Shop the Close Quarter Printing collection.');
  assert.deepEqual(bad(), []);
  s.listings[0].options = [];
  assert.deepEqual(bad(), ['products'], 'choices lost by an older import are noticed');
});

test('builder: layouts keep every section, answers skip blanks, old backups gain the builder', () => {
  const s = checkStore(base()), before = s.sections.length;
  arrange(s, 'Story', (type) => ({ ...SECTION_DEFAULTS, id: `${type}-new`, type, items: [] }));
  assert.deepEqual(s.sections.filter((x) => x.on).map((x) => x.type), ['hero', 'media', 'products', 'contact']);
  assert.equal(s.sections.length, before + 1);
  assert.equal(answersText({ time: '3 days\n\nmaybe 4', care: ' ' }), 'How do I order?\nAdd what you like to your cart, then check out.\n\nHow long until my order ships?\n3 days\nmaybe 4');
  assert.deepEqual(s.builder.did, {});
});
