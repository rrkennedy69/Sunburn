// Turns a store into HTML strings. No DOM, so the build can pre-render the home page.
import { esc, safeLink, safeColor, textOn, money, visible, featured, categories, findListings, checkout, slug } from './store.js';

export const FONTS = {
  apple: ['Apple system', '-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif', 'Inter:wght@400;500;600;700'],
  manrope: ['Manrope', '"Manrope", sans-serif', 'Manrope:wght@400;500;600;700'],
  outfit: ['Outfit', '"Outfit", sans-serif', 'Outfit:wght@400;500;600;700'],
  grotesk: ['Space Grotesk', '"Space Grotesk", sans-serif', 'Space+Grotesk:wght@400;500;600;700'],
  newsreader: ['Newsreader (serif)', '"Newsreader", Georgia, serif', 'Newsreader:wght@400;500;600;700'],
};
const fontOf = (store) => FONTS[store.theme.font] ?? FONTS.apple;
export const fontHref = (store) => `https://fonts.googleapis.com/css2?family=${fontOf(store)[2]}&display=swap`;

export const themeStyle = (store) => {
  const t = store.theme;
  const accent = safeColor(t.accent, '#0a5cff');
  return [
    `--bg:${safeColor(t.background, '#ffffff')}`,
    `--soft:${safeColor(t.surface, '#f4f4f6')}`,
    `--ink:${safeColor(t.text, '#1d1d1f')}`,
    `--accent:${accent}`,
    `--on-accent:${textOn(accent)}`,
    `--r:${Math.min(48, Math.max(0, Number(t.radius) || 0))}px`,
    `--frost:${Math.min(95, Math.max(45, (Number(t.glass) || 0.58) * 100))}%`,
    `--dim:${Math.min(0.85, Math.max(0, Number(t.dim) || 0))}`,
    `--wall-ink:${t.wallText === 'dark' ? '#1d1d1f' : '#ffffff'}`,
    `--wall-shade:${t.wallText === 'dark' ? '#ffffff' : '#000000'}`,
    `--btn:${t.buttons === 'square' ? '6px' : '999px'}`,
    `--cols:${Math.min(5, Math.max(2, Number(t.columns) || 3))}`,
    `--size:${Math.min(1.4, Math.max(0.7, Number(t.headings) || 1))}`,
    `--font:${fontOf(store)[1].replace(/"/g, "'")}`,
  ].join(';');
};

// Sample artwork: vessels built from stacked layers.
const SHAPES = [
  ['#ff6a2b', (t) => 62 + 46 * Math.sin(t * 3.3 + 0.25)],
  ['#2450ff', (t) => 84 - 26 * Math.cos(t * 7.5) * (1 - t * 0.4)],
  ['#f2b8d4', (t) => 106 - 74 * t ** 2.2],
  ['#ffcf33', (t) => 54 + 64 * t ** 1.6],
  ['#18a37d', (t) => 78 + 34 * Math.sin(t * 9.5 + 1)],
  ['#7a5cf0', (t) => 104 * Math.sqrt(Math.max(0.1, 1 - (t * 1.7 - 0.8) ** 2))],
];
const vessel = (n, cx, base, height, scale = 1) => {
  const [color, f] = SHAPES[n % SHAPES.length];
  const rings = Math.round(height / 6);
  const g = `g${n}x${Math.round(cx)}`;
  let out = `<defs><linearGradient id="${g}"><stop stop-color="#fff" stop-opacity=".34"/><stop offset=".3" stop-color="#fff" stop-opacity=".1"/><stop offset=".62" stop-color="#000" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".48"/></linearGradient></defs>`;
  const w0 = f(0) * scale;
  out += `<ellipse cx="${cx + w0 * 0.35}" cy="${base + 4}" rx="${w0 * 1.5}" ry="${w0 * 0.27}" fill="#000" opacity=".13"/>`;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, rx = (f(t) * scale).toFixed(1), ry = (f(t) * scale * 0.2).toFixed(1), y = (base - height * t).toFixed(1);
    const e = `cx="${cx}" cy="${y}" rx="${rx}" ry="${ry}"`;
    out += `<ellipse ${e} fill="${color}"/><ellipse ${e} fill="url(#${g})" stroke="#000" stroke-opacity=".13"/>`;
  }
  const r = f(1) * scale;
  return `${out}<ellipse cx="${cx}" cy="${base - height}" rx="${r - 5}" ry="${r * 0.2 - 2}" fill="#000" opacity=".55"/>`;
};
const svgUri = (w, h, body) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`)}`;
const heroArt = () => svgUri(1200, 560,
  vessel(2, 150, 480, 250) + vessel(1, 1040, 485, 300) + vessel(3, 395, 505, 330, 1.05) + vessel(4, 820, 510, 250, 1.1) + vessel(0, 610, 530, 440, 1.3));

export const image = (src) => {
  const art = /^art:(\d+)$/.exec(src ?? '');
  if (art) return svgUri(480, 480, `<rect width="480" height="480" fill="#ececef"/>${vessel(Number(art[1]), 240, 392, 280)}`);
  return /^(https?:\/\/|data:image\/|blob:)/i.test(src ?? '') ? src : '';
};
const img = (src, alt, eager) => {
  const u = image(src);
  return u
    ? `<img src="${esc(u)}" alt="${esc(alt)}"${eager ? '' : ' loading="lazy"'} decoding="async">`
    : `<span class="noimg" role="img" aria-label="${esc(alt)}"></span>`;
};
const paras = (t) => String(t ?? '').split(/\n\s*\n/).filter((p) => p.trim())
  .map((p) => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');
const ext = (url, label, cls) => (url ? `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>` : '');

const card = (l) => `<a class="card" href="#item-${esc(l.id)}">
  <span class="pic">${img(l.images[0], l.title)}</span>
  <span class="name">${esc(l.title)}</span>
  <span class="price">${l.quantity === 0 ? 'Sold out' : esc(money(l))}</span></a>`;
export const grid = (list) => (list.length
  ? `<div class="grid">${list.map(card).join('')}</div>`
  : '<p class="empty">Nothing matches. Try another search or collection.</p>');

const head = (s) => `${s.title ? `<h2>${esc(s.title)}</h2>` : ''}${s.text ? `<div class="lede">${paras(s.text)}</div>` : ''}`;

const SECTION = {
  hero: (s, store) => {
    const real = featured(store).find((l) => l.source !== 'sample' && image(l.images[0]));
    const own = image(s.image) || (real && image(real.images[0]));
    return `<div class="wrap center"><h1>${esc(s.title)}</h1>${s.text ? `<div class="lede">${paras(s.text)}</div>` : ''}
      <p class="cta"><a class="btn" href="#shop">${esc(s.button || 'Shop')}</a>${s.link ? ext(safeLink(store.shop.etsyUrl), s.link, 'btn clear') : ''}</p></div>
      <div class="stage${own ? ' photo' : ''}">${img(own || heroArt(), s.title, true)}</div>`;
  },
  spotlight: (s, store) => `<div class="wrap">${head(s)}<div class="bento">${featured(store).slice(0, Number(s.count) || 2).map((l) => `
      <a class="tile" href="#item-${esc(l.id)}"><span class="pic">${img(l.images[0], l.title)}</span>
      <span class="copy glass lens"><strong>${esc(l.title)}</strong><span>${esc(money(l))}</span></span></a>`).join('')}</div></div>`,
  collections: (s, store) => {
    const cats = categories(store);
    return cats.length ? `<div class="wrap">${head(s)}<div class="cats">${cats.map((c) => {
      const items = visible(store).filter((l) => l.category === c);
      return `<a class="cat" href="#shop-${slug(c)}"><span class="pic">${img(items[0].images[0], c)}</span><strong>${esc(c)}</strong><span>${items.length} ${items.length === 1 ? 'item' : 'items'}</span></a>`;
    }).join('')}</div></div>` : '';
  },
  products: (s, store) => `<div class="wrap">${head(s)}${grid(findListings(store, { category: slug(s.category) }).slice(0, Number(s.count) || 6))}
      <p class="cta"><a class="more" href="#shop${s.category ? `-${slug(s.category)}` : ''}">${esc(s.button || 'See everything')}</a></p></div>`,
  media: (s) => `<div class="wrap split${s.side === 'left' ? ' flip' : ''}"><div>${head(s)}</div><div class="pic">${img(s.image || 'art:5', s.title)}</div></div>`,
  text: (s) => `<div class="wrap center">${head(s)}${safeLink(s.url) ? `<p class="cta">${ext(safeLink(s.url), s.button || 'Learn more', 'btn')}</p>` : ''}</div>`,
  faq: (s) => `<div class="wrap narrow">${s.title ? `<h2>${esc(s.title)}</h2>` : ''}${String(s.text ?? '').split(/\n\s*\n/).filter((q) => q.trim()).map((q) => {
    const [first, ...rest] = q.trim().split('\n');
    return `<details><summary>${esc(first)}</summary><p>${esc(rest.join('\n')).replace(/\n/g, '<br>')}</p></details>`;
  }).join('')}</div>`,
  etsy: (s, store) => `<div class="wrap center">${head(s)}<p class="cta">${ext(safeLink(store.shop.etsyUrl), s.button || 'Visit the Etsy shop', 'btn')}</p></div>`,
};

const TONES = ['plain', 'soft', 'dark', 'accent'];
const home = (store) => store.sections.filter((s) => s.on && SECTION[s.type]).map((s) => {
  const body = SECTION[s.type](s, store);
  return body && `<section id="${esc(s.id)}" class="sec ${s.type} t-${TONES.includes(s.tone) ? s.tone : 'plain'}">${body}</section>`;
}).join('');

const shopPage = (store, category, filters) => {
  const cats = categories(store);
  const chip = (href, label, on) => `<a class="chip" href="${href}"${on ? ' aria-current="page"' : ''}>${esc(label)}</a>`;
  return `<section class="sec t-plain shop"><div class="wrap"><h1>${esc(cats.find((c) => slug(c) === category) ?? 'Shop')}</h1>
    ${cats.length ? `<nav class="chips" aria-label="Collections">${chip('#shop', 'All', !category)}${cats.map((c) => chip(`#shop-${slug(c)}`, c, slug(c) === category)).join('')}</nav>` : ''}
    <div class="filters glass"><input id="shop-search" type="search" placeholder="Search" aria-label="Search listings" value="${esc(filters.query)}">
    <select id="shop-sort" aria-label="Sort by">${[['default', 'Featured order'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['name', 'Name']]
      .map(([v, t]) => `<option value="${v}"${filters.sort === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
    <div id="results">${grid(findListings(store, { ...filters, category }))}</div></div></section>`;
};

const itemPage = (store, l) => {
  const buy = checkout(store, l);
  const others = visible(store).filter((o) => o !== l).sort((a, b) => (b.category === l.category) - (a.category === l.category)).slice(0, 3);
  const pics = l.images.length ? l.images : [''];
  return `<section class="sec t-plain item"><div class="wrap"><a class="more back" href="#shop">All listings</a><div class="detail">
    <div><div class="gallery" id="gallery" tabindex="0" aria-label="Photos">${pics.map((p, i) => `<span class="pic">${img(p, pics.length > 1 ? `${l.title}, photo ${i + 1}` : l.title, !i)}</span>`).join('')}</div>
    ${pics.length > 1 ? `<div class="thumbs">${pics.map((p, i) => `<button type="button" data-photo="${i}" aria-label="Show photo ${i + 1}">${img(p, '')}</button>`).join('')}</div>` : ''}</div>
    <div class="info"><h1>${esc(l.title)}</h1><p class="price">${esc(money(l))}</p>
    ${l.quantity === 0 ? '<p class="btn off">Sold out</p>' : ext(buy.url, buy.label, 'btn')}
    ${l.hasOptions ? '<p class="note">Choose your options at checkout.</p>' : ''}<div class="desc">${paras(l.description)}</div></div></div></div>
    <div class="buybar glass lens"><span><strong>${esc(l.title)}</strong><span>${l.quantity === 0 ? 'Sold out' : esc(money(l))}</span></span>${l.quantity === 0 ? '' : ext(buy.url, buy.label, 'btn')}</div></section>
    ${others.length ? `<section class="sec t-soft"><div class="wrap"><h2>More from the shop</h2>${grid(others)}</div></section>` : ''}`;
};

const chrome = (store, main) => {
  const s = store.shop;
  const brand = image(s.logo) ? img(s.logo, s.name, true) : esc(s.name);
  const nav = store.sections.filter((x) => x.on && x.nav).map((x) => `<a href="#${esc(x.id)}">${esc(x.nav)}</a>`).join('');
  const year = new Date().getFullYear();
  const sample = visible(store).some((l) => l.source === 'sample');
  const wall = image(store.theme.wallpaper);
  return `${wall ? `<div class="wall"><img src="${esc(wall)}" alt=""></div>` : ''}${sample ? '<p class="sample">These are sample listings. Log in to import yours.</p>' : ''}${s.announcement ? `<p class="announce">${esc(s.announcement)}</p>` : ''}
    <header><div class="bar glass lens"><a class="brand" href="#home">${brand}</a><nav aria-label="Main"><a href="#shop">Shop</a>${nav}</nav></div></header>
    <main>${main}</main>
    <footer><div class="wrap"><div><strong>${esc(s.name)}</strong>${paras(s.footer)}</div><nav aria-label="Footer"><a href="#shop">Shop</a>${nav}${ext(safeLink(s.etsyUrl), 'Etsy', '')}${ext(safeLink(s.instagram), 'Instagram', '')}${ext(safeLink(s.facebook), 'Facebook', '')}${ext(safeLink(s.tiktok), 'TikTok', '')}${s.email ? `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : ''}</nav>
    <small>© ${year} ${esc(s.name)}.${store.listings.some((l) => l.source === 'etsy') ? " The term 'Etsy' is a trademark of Etsy, Inc. This application uses the Etsy API but is not endorsed or certified by Etsy, Inc." : ''}</small></div></footer>`;
};

/** route is the location hash without '#'. */
export const renderSite = (store, route = '', filters = { query: '', sort: 'default' }) => {
  const shop = /^shop(?:-(.+))?$/.exec(route);
  if (shop) return chrome(store, shopPage(store, shop[1] ?? '', filters));
  if (route.startsWith('item-')) {
    const l = visible(store).find((x) => x.id === route.slice(5));
    return chrome(store, l ? itemPage(store, l) : '<section class="sec t-plain"><div class="wrap center"><h1>That listing is gone</h1><p class="cta"><a class="btn" href="#shop">See what’s available</a></p></div></section>');
  }
  return chrome(store, home(store));
};

/** The whole website as one file. The build and the editor's Download button both use this. */
export const buildHtml = ({ store, css, js }) => {
  const s = store.shop;
  const share = [store.sections.find((x) => x.type === 'hero')?.image, ...visible(store).map((l) => l.images[0])].find((u) => /^https?:/.test(u ?? ''));
  const icon = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${safeColor(store.theme.accent, '#0a5cff')}"/><text x="16" y="23" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="19" fill="${textOn(safeColor(store.theme.accent, '#0a5cff'))}">${esc(s.name.slice(0, 1))}</text></svg>`)}`;
  // The script adds the background image, so the file does not carry it twice.
  const first = renderSite(store).replace(/(<div class="wall">)<img[^>]*>/, '$1');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>${esc(s.name)}</title>
<meta name="claude:search" content="Online storefront with a home page, a searchable shop and listing pages, plus an owner login that opens settings for the colours, text, photos, sections and listings. Large type and generous white space, in the manner of a modern product site. Also known as a web shop or Etsy store website.">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="${esc(s.description)}">
<meta property="og:title" content="${esc(s.name)}"><meta property="og:description" content="${esc(s.description)}">${share ? `<meta property="og:image" content="${esc(share)}">` : ''}
<link rel="icon" href="${icon}">
<link id="font" rel="stylesheet" href="${esc(fontHref(store))}">
<style id="css">${css}</style></head><body>
<div id="site" style="${esc(themeStyle(store))}">${first}</div>
<div id="editor"></div><div id="lenses" aria-hidden="true"></div>
<script type="application/json" id="store">${JSON.stringify(store).replace(/</g, '\\u003c')}<\/script>
<script id="js">${js}<\/script>
</body></html>
`;
};
