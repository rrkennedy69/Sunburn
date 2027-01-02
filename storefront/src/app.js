// Browser entry: routing, the owner login, and the settings panel behind it.
import { esc, slug, makeLogin, checkLogin, categories, findListings, listingsFromCsv, mergeListings, checkStore } from './store.js';
import { FONTS, fontHref, themeStyle, image, grid, renderSite, buildHtml } from './render.js';

const $ = (q, el = document) => el.querySelector(q);
const site = $('#site'), panel = $('#editor');
const css = $('#css').textContent, js = $('#js').textContent;
const DRAFT = 'storefront-draft';
const clone = (v) => JSON.parse(JSON.stringify(v));
const route = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } };

const original = JSON.parse($('#store').textContent);
let store = clone(original);
let editing = false, tab = 'design', phone = false, status = '', olderDraft = null;
const filters = { query: '', sort: 'default' };
const opened = new Set();

const readDraft = () => { try { return checkStore(JSON.parse(localStorage.getItem(DRAFT))); } catch { return null; } };
// Visitors to a published site never see a draft; only the editor loads it.
const loadDraft = () => {
  const d = readDraft();
  if (!d) return;
  const auth = original.auth ?? d.auth;
  if ((d.updated ?? 0) >= (original.updated ?? 0)) store = { ...d, published: original.published, auth };
  else { olderDraft = d; store.auth = auth; }
};

const draw = () => {
  site.setAttribute('style', themeStyle(store));
  const wall = $('.wall', site);
  site.innerHTML = renderSite(store, route(), filters);
  // Keep the decoded background, or it flickers while typing.
  const next = $('.wall', site);
  if (wall && next?.innerHTML === wall.innerHTML) next.replaceWith(wall);
  const href = fontHref(store);
  if ($('#font').getAttribute('href') !== href) $('#font').href = href;
  document.title = store.shop.name;
  lenses();
};

// Liquid Glass edges: bend what is behind each .lens element with a displacement map
// drawn to its size. Only Chromium can use an SVG filter as a backdrop; other browsers
// keep the blur and highlights from the stylesheet.
const canBend = /Chrome\//.test(navigator.userAgent);
const bend = (el) => {
  const w = el.offsetWidth, h = el.offsetHeight;
  if (!w || !h) return;
  const id = el.dataset.lens, r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, h / 2), m = Math.min(16, h / 4);
  const map = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="x"><stop stop-color="#000"/><stop offset="1" stop-color="#f00"/></linearGradient><linearGradient id="y" x2="0" y2="1"><stop stop-color="#000"/><stop offset="1" stop-color="#0f0"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#x)"/><rect width="100%" height="100%" fill="url(#y)" style="mix-blend-mode:screen"/><rect x="${m}" y="${m}" width="${w - 2 * m}" height="${h - 2 * m}" rx="${Math.max(0, r - m)}" fill="#808080" style="filter:blur(${m / 2}px)"/></svg>`;
  let box = document.getElementById(`box-${id}`);
  if (!box) { box = document.createElement('div'); box.id = `box-${id}`; $('#lenses').append(box); }
  box.innerHTML = `<svg width="0" height="0"><filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="data:image/svg+xml,${encodeURIComponent(map)}" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/><feGaussianBlur in="SourceGraphic" stdDeviation="3" result="soft"/><feDisplacementMap in="soft" in2="map" scale="-90" xChannelSelector="R" yChannelSelector="G"/></filter></svg>`;
  el.style.backdropFilter = `url(#${id}) saturate(1.7)`;
};
const lensSizes = new ResizeObserver((list) => list.forEach((x) => bend(x.target)));
const reduceGlass = matchMedia('(prefers-reduced-transparency: reduce)');
const lenses = () => {
  lensSizes.disconnect();
  $('#lenses').replaceChildren();
  if (!canBend || reduceGlass.matches) return;
  site.querySelectorAll('.lens').forEach((el, i) => { el.dataset.lens = `lens-${i}`; lensSizes.observe(el); });
};

const go = () => {
  if (route() === 'edit') enter();
  draw();
  const target = route() && document.getElementById(route());
  if (target && site.contains(target)) target.scrollIntoView(); else scrollTo(0, 0);
};

site.addEventListener('input', (e) => {
  if (e.target.id === 'shop-search') filters.query = e.target.value;
  else if (e.target.id === 'shop-sort') filters.sort = e.target.value;
  else return;
  $('#results').innerHTML = grid(findListings(store, { ...filters, category: route().slice(5) }));
});
const showPhoto = (i) => {
  const g = $('#gallery');
  g.scrollTo({ left: i * g.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};
site.addEventListener('click', (e) => {
  const b = e.target.closest('[data-photo]');
  if (b) showPhoto(Number(b.dataset.photo));
});
site.addEventListener('keydown', (e) => {
  if (e.target.id !== 'gallery' || !/^Arrow(Left|Right)$/.test(e.key)) return;
  e.preventDefault();
  showPhoto(Math.max(0, Math.round(e.target.scrollLeft / e.target.clientWidth) + (e.key === 'ArrowRight' ? 1 : -1)));
});

// ---- Editor state: every change is undoable and saved in this browser ----
const past = [], future = [];
let lastKey = '', lastTime = 0;
const save = () => {
  store.updated = Date.now();
  try { localStorage.setItem(DRAFT, JSON.stringify(store)); status = 'Draft saved in this browser'; }
  catch { status = 'Too large to save here. Download a backup from Publish.'; }
};
const change = (fn, key = '') => {
  const now = Date.now();
  if (!key || key !== lastKey || now - lastTime > 1200) { past.push(JSON.stringify(store)); if (past.length > 30) past.shift(); }
  lastKey = key; lastTime = now; future.length = 0;
  fn(); save(); draw();
  if (!key) drawPanel(); else refreshBar();
};
const travel = (from, to) => {
  if (!from.length) return;
  to.push(JSON.stringify(store));
  store = { ...JSON.parse(from.pop()), auth: store.auth };
  lastKey = ''; save(); draw(); drawPanel();
};
const say = (t) => { status = t; refreshBar(); };
const at = (path) => path.split('.').reduce((o, k) => o?.[k], store);
const put = (path, v) => { const keys = path.split('.'), last = keys.pop(); keys.reduce((o, k) => o[k], store)[last] = v; };

const field = (path, label, kind = 'text', opts) => {
  const id = `f-${path.replace(/\./g, '-')}`, v = at(path), a = `id="${id}" data-path="${path}"`;
  if (kind === 'check') return `<label class="check"><input type="checkbox" ${a}${v ? ' checked' : ''}> ${label}</label>`;
  if (kind === 'image') return `<div class="f"><span>${label}</span><div class="upload">${image(v) ? `<img src="${esc(image(v))}" alt="">` : ''}<label class="b">Upload<input type="file" accept="image/*" data-image="${path}" hidden></label>${v ? `<button type="button" data-act="clear" data-arg="${path}">Remove</button>` : ''}</div></div>`;
  const input = {
    area: () => `<textarea ${a} rows="${opts ?? 3}">${esc(v)}</textarea>`,
    select: () => `<select ${a}>${opts.map(([o, t]) => `<option value="${esc(o)}"${String(v ?? '') === String(o) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`,
    range: () => `<input type="range" ${a} min="${opts[0]}" max="${opts[1]}" step="${opts[2]}" value="${esc(v)}">`,
    color: () => `<input type="color" ${a} value="${esc(v)}">`,
    number: () => `<input type="number" ${a} min="0" step="${opts ?? 1}" value="${esc(v)}">`,
    text: () => `<input type="text" ${a} value="${esc(v)}"${opts ? ` list="${opts}"` : ''}>`,
  }[kind]();
  return `<div class="f${kind === 'color' ? ' swatch' : ''}"><label for="${id}">${label}</label>${input}</div>`;
};

const PALETTES = {
  Studio: ['#ffffff', '#f4f4f6', '#1d1d1f', '#0a5cff'],
  Graphite: ['#111113', '#1e1e21', '#f5f5f7', '#ff6a2b'],
  Poster: ['#ffcf33', '#ffdf73', '#17140a', '#1b3dff'],
  Blush: ['#fff5f8', '#fbdce7', '#34101f', '#d11f5b'],
  Forest: ['#f7faf6', '#dfeadf', '#10291d', '#0e7a4f'],
};
const TYPES = {
  hero: 'Hero', spotlight: 'Featured tiles', collections: 'Collections', products: 'Listing grid',
  media: 'Photo and text', text: 'Text', faq: 'Questions', etsy: 'Etsy link',
};
const COUNT = [2, 3, 4, 6, 8, 9, 12, 16, 24].map((n) => [n, n]);
const SECTION_FIELDS = {
  hero: [['button', 'Button text'], ['link', 'Etsy link text'], ['image', 'Photo', 'image']],
  spotlight: [['count', 'How many', 'select', COUNT.slice(0, 4)]],
  collections: [],
  products: [['count', 'How many', 'select', COUNT], ['category', 'Collection', 'cat'], ['button', 'Link text']],
  media: [['image', 'Photo', 'image'], ['side', 'Photo side', 'select', [['right', 'Right'], ['left', 'Left']]]],
  text: [['button', 'Button text'], ['url', 'Button link']],
  faq: [],
  etsy: [['button', 'Button text']],
};

const TABS = {
  design: () => `<h3>Colours</h3><div class="palettes">${Object.entries(PALETTES).map(([n, c]) => `<button type="button" data-act="palette" data-arg="${n}"><i style="background:linear-gradient(90deg,${c[0]} 0 34%,${c[2]} 34% 67%,${c[3]} 67%)"></i>${n}</button>`).join('')}</div>
    <div class="swatches">${field('theme.background', 'Background', 'color')}${field('theme.surface', 'Tiles', 'color')}${field('theme.text', 'Text', 'color')}${field('theme.accent', 'Buttons', 'color')}</div>
    <h3>Shop background</h3>${field('theme.wallpaper', 'Picture behind the whole site', 'image')}${original.theme.wallpaper && store.theme.wallpaper !== original.theme.wallpaper ? '<button type="button" data-act="wall">Use the original picture</button>' : ''}
    ${store.theme.wallpaper ? `${field('theme.dim', 'Fade the picture', 'range', [0, 0.85, 0.05])}${field('theme.wallText', 'Text over the picture', 'select', [['light', 'Light'], ['dark', 'Dark']])}` : ''}
    <h3>Style</h3>${field('theme.font', 'Font', 'select', Object.entries(FONTS).map(([k, f]) => [k, f[0]]))}${field('theme.headings', 'Heading size', 'range', [0.7, 1.4, 0.05])}${field('theme.glass', 'Glass: clear to frosted', 'range', [0.45, 0.95, 0.01])}${field('theme.radius', 'Corner roundness', 'range', [0, 48, 1])}
    ${field('theme.columns', 'Listings per row', 'select', [2, 3, 4, 5].map((n) => [n, n]))}${field('theme.buttons', 'Button shape', 'select', [['pill', 'Rounded'], ['square', 'Square']])}
    <h3>Shop</h3>${field('shop.name', 'Shop name')}${field('shop.logo', 'Logo', 'image')}${field('shop.description', 'Description for search engines', 'area')}${field('shop.announcement', 'Announcement bar')}
    ${field('shop.etsyUrl', 'Etsy shop link')}${field('shop.buyLabel', 'Buy button text')}${field('shop.email', 'Email')}${field('shop.instagram', 'Instagram link')}${field('shop.facebook', 'Facebook link')}${field('shop.tiktok', 'TikTok link')}${field('shop.footer', 'Footer text', 'area')}`,

  home: () => `<p>Turn sections on or off, move them, and edit what they say.</p>${store.sections.map((s, i) => {
    const p = `sections.${i}`, k = `s:${s.id}`;
    return `<details data-key="${k}"${opened.has(k) ? ' open' : ''}><summary><span>${esc(s.title || TYPES[s.type])}</span><small>${TYPES[s.type]}${s.on ? '' : ', off'}</small></summary>
      <div class="row"><button type="button" data-act="up" data-arg="${i}"${i ? '' : ' disabled'}>Up</button><button type="button" data-act="down" data-arg="${i}"${i < store.sections.length - 1 ? '' : ' disabled'}>Down</button><button type="button" data-act="copy" data-arg="${i}">Duplicate</button><button type="button" data-act="drop" data-arg="${i}">Delete</button></div>
      ${field(`${p}.on`, 'Show this section', 'check')}${field(`${p}.title`, 'Heading')}${field(`${p}.text`, s.type === 'faq' ? 'Questions: question on one line, answer below, blank line between' : 'Text', 'area', s.type === 'faq' ? 9 : 3)}
      ${SECTION_FIELDS[s.type].map(([f, l, kind, o]) => (kind === 'cat' ? field(`${p}.${f}`, l, 'select', [['', 'All listings'], ...categories(store).map((c) => [c, c])]) : field(`${p}.${f}`, l, kind, o))).join('')}
      ${field(`${p}.tone`, 'Background', 'select', [['plain', 'Page'], ['soft', 'Tile'], ['dark', 'Inverted'], ['accent', 'Button colour']])}${field(`${p}.nav`, 'Menu link (blank for none)')}</details>`;
  }).join('')}<h3>Add a section</h3><div class="row">${Object.entries(TYPES).map(([t, n]) => `<button type="button" data-act="add" data-arg="${t}">${n}</button>`).join('')}</div>`,

  listings: () => `<h3>Import from Etsy</h3><p>In Etsy, open Shop Manager, Settings, Options, Download Data, and download your listings as a CSV. Then choose that file here. Importing again updates prices and photos and keeps your choices.</p>
    <label class="b main">Choose Etsy CSV<input type="file" accept=".csv,text/csv" data-csv hidden></label>
    <h3>${store.listings.length} listings</h3><div class="row"><button type="button" data-act="new">Add a listing</button></div><datalist id="cats">${categories(store).map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    ${store.listings.map((l, i) => {
      const p = `listings.${i}`, k = `l:${l.id}`, open = opened.has(k);
      return `<details data-key="${k}"${open ? ' open' : ''}><summary><span>${esc(l.title || 'Untitled')}</span><small>${[l.hidden && 'hidden', l.featured && 'featured'].filter(Boolean).join(', ')}</small></summary>${open ? `
      ${field(`${p}.featured`, 'Feature on the home page', 'check')}${field(`${p}.hidden`, 'Hide from the site', 'check')}
      ${field(`${p}.title`, 'Title')}${field(`${p}.price`, 'Price', 'number', 0.01)}${field(`${p}.currency`, 'Currency code')}${field(`${p}.quantity`, 'In stock', 'number')}${field(`${p}.category`, 'Collection', 'text', 'cats')}${field(`${p}.description`, 'Description', 'area', 6)}
      ${field(`${p}.url`, 'Etsy listing link')}${field(`${p}.buyUrl`, 'Own checkout link (replaces Etsy, for example a Stripe payment link)')}
      <div class="f"><span>Photos</span><div class="photos">${l.images.map((u, n) => `<button type="button" data-act="unphoto" data-arg="${i}.${n}" aria-label="Remove photo ${n + 1}"><img src="${esc(image(u))}" alt=""><b>Remove</b></button>`).join('')}</div><label class="b">Add photo<input type="file" accept="image/*" data-image="${p}.images.${l.images.length}" hidden></label></div>
      <div class="row"><button type="button" data-act="lup" data-arg="${i}"${i ? '' : ' disabled'}>Up</button><button type="button" data-act="ldown" data-arg="${i}"${i < store.listings.length - 1 ? '' : ' disabled'}>Down</button><button type="button" data-act="ldrop" data-arg="${i}">Delete</button></div>` : ''}</details>`;
    }).join('')}`,

  publish: () => `<h3>Publish your website</h3>${store.listings.some((l) => l.source === 'sample' && !l.hidden) ? '<p class="warn">Your shop still shows sample listings. Import yours before you publish.</p>' : ''}
    <p>Download your site as one file, index.html, and upload it to any web host. Visitors need your login to open these settings. To edit the site later, log in at the bottom right of the page, make changes, and upload the new file.</p>
    <div class="row"><button type="button" class="main" data-act="site">Download website</button><button type="button" data-act="copyhtml">Copy website code</button></div>
    <h3>Backup</h3><p>Drafts live only in this browser. Keep a backup to continue on another computer.</p>
    <div class="row"><button type="button" data-act="backup">Download backup</button><label class="b">Open backup<input type="file" accept=".json,application/json" data-restore hidden></label><button type="button" data-act="reset">Start over</button></div>`,

  account: () => `<h3>Your login</h3><p>It hides these settings from visitors. Changes show on your live site only after you upload the new file to your web host, so your host account is what protects the site. Your password is stored scrambled inside the page: use one you use nowhere else.</p>
    <p>A new login reaches your live site the next time you upload it.</p>
    <div class="row"><button type="button" data-act="newlogin">Change login</button><button type="button" data-act="logout">Log out</button></div>`,
};
const TAB_NAMES = { design: 'Design', home: 'Home page', listings: 'Listings', publish: 'Publish', account: 'Account' };

const refreshBar = () => {
  if (!editing) return;
  $('[data-act=undo]', panel).disabled = !past.length;
  $('[data-act=redo]', panel).disabled = !future.length;
  $('#status').textContent = status;
};
function drawPanel() {
  if (!editing) {
    panel.innerHTML = `<button type="button" class="open" data-act="open">${loggedIn() ? 'Settings' : 'Log in'}</button>`;
    return;
  }
  const top = $('.body', panel)?.scrollTop ?? 0;
  panel.innerHTML = `<aside aria-label="Settings"><div class="bar"><strong>Settings</strong><button type="button" data-act="undo">Undo</button><button type="button" data-act="redo">Redo</button><button type="button" class="wide" data-act="phone" aria-pressed="${phone}">Phone view</button><button type="button" data-act="close">Close</button></div>
    <div class="tabs">${Object.entries(TAB_NAMES).map(([k, n]) => `<button type="button" data-act="tab" data-arg="${k}" aria-pressed="${k === tab}">${n}</button>`).join('')}</div>
    <div class="body">${olderDraft ? '<p class="warn">You have an older unpublished draft in this browser. <button type="button" data-act="olddraft">Open it</button></p>' : ''}${TABS[tab]()}</div><p id="status" role="status"></p></aside>`;
  $('.body', panel).scrollTop = top;
  refreshBar();
}

// ---- Login ----
const SESSION = 'storefront-session';
let session = '';
try { session = sessionStorage.getItem(SESSION) ?? ''; } catch { /* storage is off: the login lasts until reload */ }
function loggedIn() { return Boolean(store.auth && session === store.auth.hash); }
const remember = (hash) => {
  session = hash;
  try { sessionStorage.setItem(SESSION, hash); } catch { /* see above */ }
};
function enter() { if (loggedIn()) openEditor(); else askLogin(!store.auth); }
function askLogin(create) {
  if ($('dialog', panel)) return;
  panel.insertAdjacentHTML('beforeend', `<dialog aria-labelledby="login-title"><form id="login"><h3 id="login-title">${create ? 'Create your login' : 'Log in'}</h3>
    ${create ? '<p>Choose the name and password that open your site settings. Use a password you use nowhere else.</p>' : ''}
    <div class="f"><label for="login-user">Username</label><input type="text" id="login-user" autocomplete="username" autocapitalize="none" required></div>
    <div class="f"><label for="login-pass">Password</label><input type="password" id="login-pass" autocomplete="${create ? 'new-password' : 'current-password'}"${create ? ' minlength="10"' : ''} required>${create ? '<small>At least 10 characters</small>' : ''}</div>
    <p id="login-error" role="alert"></p>
    <div class="row"><button class="main">${create ? 'Create login' : 'Log in'}</button><button type="button" data-act="cancel">Cancel</button></div>
    ${!create && !store.published ? '<button type="button" class="link" data-act="newlogin">Forgot it? Make a new login</button>' : ''}</form></dialog>`);
  const box = $('dialog', panel);
  box.addEventListener('close', () => box.remove());
  $('form', box).addEventListener('submit', async (e) => {
    e.preventDefault();
    const go = $('.main', box), error = $('#login-error');
    const user = $('#login-user').value, pass = $('#login-pass').value;
    error.textContent = '';
    if (!globalThis.crypto?.subtle) { error.textContent = 'Logging in needs a secure address. Open the site with https://.'; return; }
    go.disabled = true;
    try {
      if (create) {
        store.auth = await makeLogin(user, pass);
        save();
      } else if (!await checkLogin(store.auth, user, pass)) {
        error.textContent = 'That username and password do not match.';
        $('#login-pass').select();
        return;
      }
      remember(store.auth.hash);
      box.close();
      openEditor(); draw(); drawPanel();
    } finally { go.disabled = false; }
  });
  box.showModal();
}
function openEditor() {
  if (editing) return;
  if (store.published) loadDraft();
  editing = true;
  document.body.classList.add('editing');
  drawPanel();
}

const move = (list, i, by) => list.splice(i + by, 0, ...list.splice(i, 1));
const freshId = (base, list) => { let id = base, n = 2; while (list.some((x) => x.id === id)) id = `${base}-${n++}`; return id; };
const download = (name, type, text) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
const siteHtml = () => buildHtml({ store: { ...store, published: true }, css, js });

const ACTIONS = {
  open: () => { enter(); if (editing) draw(); },
  cancel: () => $('dialog', panel).close(),
  newlogin: () => { const d = $('dialog', panel); if (d) { d.close(); d.remove(); } askLogin(true); },
  logout: () => { remember(''); ACTIONS.close(); if (store.published) { store = clone(original); draw(); } },
  wall: () => change(() => { store.theme.wallpaper = original.theme.wallpaper; }),
  close: () => { editing = phone = false; document.body.classList.remove('editing', 'phone'); drawPanel(); },
  tab: (t) => { tab = t; drawPanel(); $('.body', panel).scrollTop = 0; },
  undo: () => travel(past, future),
  redo: () => travel(future, past),
  phone: () => { phone = !phone; document.body.classList.toggle('phone', phone); drawPanel(); },
  palette: (n) => change(() => { const [background, surface, text, accent] = PALETTES[n]; Object.assign(store.theme, { background, surface, text, accent }); }),
  clear: (p) => change(() => put(p, '')),
  up: (i) => change(() => move(store.sections, +i, -1)),
  down: (i) => change(() => move(store.sections, +i, 1)),
  drop: (i) => change(() => store.sections.splice(+i, 1)),
  copy: (i) => change(() => store.sections.splice(+i + 1, 0, { ...clone(store.sections[i]), id: freshId(store.sections[i].type, store.sections), nav: '' })),
  add: (type) => change(() => {
    const id = freshId(type, store.sections);
    opened.add(`s:${id}`);
    store.sections.push({ id, type, on: true, tone: 'plain', title: TYPES[type], text: '', count: type === 'spotlight' ? 2 : 6 });
  }),
  new: () => change(() => {
    const id = freshId('item', store.listings);
    opened.add(`l:${id}`);
    store.listings.unshift({ id, source: 'manual', title: 'New listing', description: '', price: 0, currency: store.listings[0]?.currency ?? 'USD', quantity: 1, category: '', url: '', images: [] });
  }),
  lup: (i) => change(() => move(store.listings, +i, -1)),
  ldown: (i) => change(() => move(store.listings, +i, 1)),
  ldrop: (i) => change(() => store.listings.splice(+i, 1)),
  unphoto: (a) => change(() => { const [i, n] = a.split('.'); store.listings[i].images.splice(+n, 1); }),
  site: () => { download('index.html', 'text/html', siteHtml()); say('Website file created. If no download started, use Copy website code.'); },
  copyhtml: () => navigator.clipboard.writeText(siteHtml()).then(() => say('Copied. Save it as index.html.'), () => say('Copying was blocked. Use Download website.')),
  backup: () => { download('store.json', 'application/json', JSON.stringify({ ...store, auth: undefined }, null, 2)); say('Backup file created.'); },
  reset: () => change(() => { store = { ...clone(original), auth: store.auth }; }),
  olddraft: () => { const d = olderDraft; olderDraft = null; change(() => { store = { ...d, published: original.published, auth: store.auth }; }); },
};

const shrink = async (file) => {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.82);
};

panel.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) ACTIONS[b.dataset.act](b.dataset.arg);
});
panel.addEventListener('input', (e) => {
  const { path } = e.target.dataset;
  if (!path) return;
  const v = e.target.type === 'checkbox' ? e.target.checked
    : /number|range/.test(e.target.type) ? Number(e.target.value) : e.target.value;
  change(() => {
    put(path, v);
    // Once a sample has been edited it is a real listing.
    const l = /^listings\.(\d+)\.(title|price|description|url|buyUrl)$/.exec(path);
    if (l && store.listings[l[1]].source === 'sample') store.listings[l[1]].source = 'manual';
  }, path);
  const label = /\.title$/.test(path) && $('summary span', e.target.closest('details'));
  if (label) label.textContent = v || 'Untitled';
});
panel.addEventListener('change', async (e) => {
  const { dataset: d, files } = e.target;
  // Only after checkboxes: redrawing when a text field loses focus would swallow the click that took it.
  if (d.path && e.target.type === 'checkbox') drawPanel();
  const file = files?.[0];
  if (!file) return;
  try {
    if ('image' in d) { const uri = await shrink(file); change(() => put(d.image, uri)); }
    if ('csv' in d) {
      const found = listingsFromCsv(await file.text());
      if (!found.length) throw new Error('That file has no listings in it.');
      change(() => { store.listings = mergeListings(store.listings, found); });
      say(`Imported ${found.length} listings`);
    }
    if ('restore' in d) { const s = checkStore(JSON.parse(await file.text())); change(() => { store = { ...s, published: original.published, auth: store.auth }; }); say('Backup opened'); }
  } catch (err) {
    say('image' in d ? 'That photo could not be read. Use a JPEG, PNG or WebP.' : err instanceof SyntaxError ? 'This is not a store backup file.' : err.message);
  }
  e.target.value = '';
});
panel.addEventListener('toggle', (e) => {
  const k = e.target.dataset?.key;
  if (!k || e.target.open === opened.has(k)) return;
  if (e.target.open) opened.add(k); else opened.delete(k);
  if (k.startsWith('l:')) drawPanel(); // listing fields are only built while open
}, true);

if (!store.published) loadDraft();
addEventListener('hashchange', go);
drawPanel();
go();
