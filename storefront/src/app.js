// Browser entry: routing, the owner login, and the settings panel behind it.
import { makeLogin, checkLogin, newerLogin, findListings, listingsFromCsv, mergeListings, checkStore, allSections, textOn, SECTION_DEFAULTS } from './store.js';
import { fontHref, themeStyle, siteClass, glassOf, customCss, grid, findPage, renderSite, buildHtml } from './render.js';
import { lensMap, lensFilter } from './glass.js';
import { PALETTES, TYPES, SCREENS, screen } from './panel.js';

const $ = (q, el = document) => el.querySelector(q);
const site = $('#site'), panel = $('#editor');
const css = $('#css').textContent, js = $('#js').textContent;
const DRAFT = 'storefront-draft';
const clone = (v) => JSON.parse(JSON.stringify(v));
const route = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } };

const original = JSON.parse($('#store').textContent);
let store = clone(original);
let editing = false, tab = 'home', page = -1, listQuery = '', phone = false, status = '', olderDraft = null;
const filters = { query: '', sort: '' };
const opened = new Set();

const readDraft = () => { try { return checkStore(JSON.parse(localStorage.getItem(DRAFT))); } catch { return null; } };
// Visitors to a published site never see a draft; only the editor loads it.
const loadDraft = () => {
  const d = readDraft();
  if (!d) return;
  const auth = newerLogin(original.auth, d.auth);
  if ((d.updated ?? 0) >= (original.updated ?? 0)) store = { ...d, published: original.published, auth };
  else { olderDraft = d; store.auth = auth; }
};

const draw = () => {
  site.setAttribute('style', themeStyle(store));
  site.className = siteClass(store);
  if ($('#custom').textContent !== customCss(store)) $('#custom').textContent = customCss(store);
  const wall = $('.wall', site);
  site.innerHTML = renderSite(store, route(), filters);
  // Keep the decoded background, or it flickers while typing.
  const next = $('.wall', site);
  if (wall && next?.innerHTML === wall.innerHTML) next.replaceWith(wall);
  const href = fontHref(store);
  if ($('#font').getAttribute('href') !== href) $('#font').href = href;
  document.title = store.shop.seoTitle || store.shop.name;
  lenses();
  if (editing) makeEditable();
};

// ---- Liquid Glass ----
// Chromium can bend the live page behind an element (an SVG filter as its backdrop). Safari and
// Firefox cannot, so there each pane holds a copy of what is behind it, kept in line while
// scrolling, and the same filter bends the copy.
const canBend = /Chrome\//.test(navigator.userAgent);
const reduceGlass = matchMedia('(prefers-reduced-transparency: reduce)');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const maps = new Map();
const mapFor = (w, h, r, rim) => {
  const key = [w, h, r, rim].join();
  if (!maps.has(key)) {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    c.getContext('2d').putImageData(new ImageData(lensMap(w, h, r, rim), w, h), 0, 0);
    if (maps.size > 60) maps.clear();
    maps.set(key, c.toDataURL());
  }
  return maps.get(key);
};

// What lies behind a pane, for browsers that need a copy of it.
const behind = (el) => {
  const wall = $(':scope > .wall', site);
  if (el.matches('.bar, .buybar, .filters')) return [wall, $(':scope > main', site)];
  if (el.matches('.copy')) return [$('.pic img', el.parentElement)];
  if (el.matches('.badge')) return [$('img', el.parentElement)];
  return el.closest('.t-plain, .t-soft') ? [wall] : [];
};
const mirrors = new Map();
const copyOf = (src) => {
  const c = src.cloneNode(true);
  c.querySelectorAll('.refract, iframe, video, .filters, .buybar').forEach((x) => (x.matches('.filters, .buybar') ? (x.style.visibility = 'hidden') : x.remove()));
  [c, ...c.querySelectorAll('*')].forEach((x) => {
    ['id', 'data-edit', 'contenteditable', 'data-photo', 'role'].forEach((n) => x.removeAttribute(n));
    x.style.backdropFilter = 'none';
  });
  Object.assign(c.style, { position: 'absolute', left: 0, top: 0, margin: 0, maxWidth: 'none', transition: 'none' });
  return c;
};
const align = (el) => {
  const m = mirrors.get(el), box = el.getBoundingClientRect();
  if (!m || box.bottom < -50 || box.top > innerHeight + 50) return;
  for (const [src, copy] of m.pairs) {
    const b = src.getBoundingClientRect();
    Object.assign(copy.style, { width: `${b.width}px`, height: `${b.height}px`, transform: `translate(${b.left - box.left}px,${b.top - box.top}px)` });
  }
};
// Pictures settle after they load, so copies are lined up again when what they copy changes size.
const sourceSizes = new ResizeObserver(() => soon());
const mirror = (el, filter) => {
  const sources = behind(el).filter(Boolean);
  $(':scope > .refract', el)?.remove();
  if (!sources.length) return;
  const pane = document.createElement('div');
  pane.className = 'refract';
  pane.inert = true;
  pane.setAttribute('aria-hidden', 'true');
  const pairs = sources.map((src) => [src, copyOf(src)]);
  // The filter goes on an inner layer, so that the pane still trims the result to its rounded shape.
  // The copies are trimmed inside it: WebKit sizes a filter by everything its element contains, even what is cut off.
  const lens = document.createElement('div'), trim = document.createElement('div');
  trim.append(...pairs.map(([, c]) => c));
  lens.append(trim);
  lens.style.filter = filter;
  pane.append(lens);
  el.prepend(pane);
  el.classList.add('mirrored');
  mirrors.set(el, { pairs });
  sources.forEach((src) => sourceSizes.observe(src));
  align(el);
};

const bend = (el) => {
  const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
  if (!w || !h || !el.isConnected) return;
  const glass = glassOf(store), t = store.theme, strength = Number(t.bend ?? 0.7);
  const id = el.dataset.lens, r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, h / 2);
  const rim = Math.round(Math.min(34, h * 0.46));
  let box = document.getElementById(`box-${id}`);
  if (!box) { box = document.createElement('div'); box.id = `box-${id}`; $('#lenses').append(box); }
  const map = mapFor(w, h, r, rim);
  box.innerHTML = lensFilter({ id, map, blur: glass ** 1.9 * 8.4, reach: rim * 1.9 * strength, rainbow: Number(t.rainbow ?? 0.4) });
  const filter = `url(#${id}) saturate(1.35)`;
  if (canBend) el.style.backdropFilter = filter;
  else {
    mirror(el, filter);
    repaint(el, box, map);
  }
};
// WebKit draws the filter before its map has loaded and does not draw it again by itself.
// Once the map is ready, give the filter a new name so that it has to.
let renamed = 0;
async function repaint(el, box, map) {
  const ready = new Image();
  ready.src = map;
  await ready.decode().catch(() => {});
  for (const delay of [30, 250]) {
    await new Promise((done) => { setTimeout(done, delay); });
    const f = $('filter', box), lens = $(':scope > .refract > div', el);
    if (!f || !lens || $('feImage', f).getAttribute('href') !== map) return;
    f.id = `${el.dataset.lens}-${++renamed}`;
    lens.style.filter = lens.style.filter.replace(/url\([^)]*\)/, `url(#${f.id})`);
  }
}
const lensSizes = new ResizeObserver((list) => list.forEach((x) => bend(x.target)));
const lensSeen = new IntersectionObserver((list) => list.forEach((x) => {
  if (x.isIntersecting) { lensSeen.unobserve(x.target); lensSizes.observe(x.target); }
}), { rootMargin: '200px' });
const lenses = () => {
  lensSizes.disconnect();
  lensSeen.disconnect();
  sourceSizes.disconnect();
  mirrors.clear();
  $('#lenses').replaceChildren();
  if (reduceGlass.matches || store.theme.bend === 0) return;
  site.querySelectorAll('.lens, .filters, .btn.clear, .badge, .chip:not([aria-current])').forEach((el, i) => { el.dataset.lens = `lens-${i}`; lensSeen.observe(el); });
};

// The highlight turns as the page or the pointer moves, like light on real glass.
let frame = 0, pointer = 0;
const relight = () => {
  frame = 0;
  for (const el of mirrors.keys()) align(el);
  if (!reduceMotion.matches) document.documentElement.style.setProperty('--light', `${(-35 + pointer * 70 + scrollY * 0.12).toFixed(1)}deg`);
};
function soon() { frame ||= requestAnimationFrame(relight); }
for (const type of ['load', 'transitionend']) site.addEventListener(type, soon, true);
addEventListener('scroll', soon, { passive: true });
addEventListener('resize', soon);
addEventListener('pointermove', (e) => { pointer = e.clientX / innerWidth - 0.5; soon(); }, { passive: true });

const go = () => {
  if (route() === 'edit') enter();
  if (editing && /^(home|edit|page-.*|)$/.test(route())) {
    const now = store.pages.indexOf(findPage(store, route()));
    if (now !== page) { page = now; if (tab === 'pages') drawPanel(); }
  }
  draw();
  const target = route() && document.getElementById(route());
  if (target && site.contains(target)) target.scrollIntoView(); else scrollTo(0, 0);
};

site.addEventListener('input', (e) => {
  if (e.target.id === 'shop-search') filters.query = e.target.value;
  else if (e.target.id === 'shop-sort') filters.sort = e.target.value;
  else return;
  $('#results').innerHTML = grid(store, findListings(store, { query: filters.query, sort: filters.sort || store.shop.sort, category: route().slice(5) }));
  // The results changed behind the glass: refresh its copies and badges, but leave the focused field alone.
  for (const el of mirrors.keys()) if (el.isConnected) bend(el);
  $('#results').querySelectorAll('.badge').forEach((el, i) => { el.dataset.lens = `lens-r${i}`; lensSeen.observe(el); });
});
const showPhoto = (i) => {
  const g = $('#gallery');
  g.scrollTo({ left: i * g.clientWidth, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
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
const change = (fn, key = '', redraw = true) => {
  const now = Date.now();
  if (!key || key !== lastKey || now - lastTime > 1200) { past.push(JSON.stringify(store)); if (past.length > 30) past.shift(); }
  lastKey = key; lastTime = now; future.length = 0;
  fn(); save();
  if (redraw) draw();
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

// ---- Typing on the page itself ----
const sectionPath = (id) => {
  const where = ['sections', ...store.pages.map((_, i) => `pages.${i}.sections`)];
  for (const [n, list] of allSections(store).entries()) {
    const i = list.findIndex((s) => s.id === id);
    if (i >= 0) return `${where[n]}.${i}`;
  }
  return '';
};
function makeEditable() {
  site.querySelectorAll('[data-edit]').forEach((el) => {
    try { el.contentEditable = 'plaintext-only'; } catch { el.contentEditable = 'true'; }
    el.setAttribute('role', 'textbox');
    el.setAttribute('aria-label', el.dataset.edit === 'title' ? 'Heading' : 'Text');
  });
}
site.addEventListener('input', (e) => {
  const el = e.target.closest('[data-edit]');
  const base = el && (el.closest('.pagehead') ? `pages.${page}` : sectionPath(el.closest('section').id));
  if (!base) return;
  const path = `${base}.${el.dataset.edit}`;
  const text = el.innerText.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  // No redraw: it would move the cursor.
  change(() => put(path, el.dataset.edit === 'title' ? text.replace(/\s*\n\s*/g, ' ') : text), path, false);
  const twin = document.getElementById(`f-${path.replace(/\./g, '-')}`);
  if (twin) twin.value = at(path);
});
site.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset?.edit === 'title') { e.preventDefault(); e.target.blur(); }
});
// Choosing a section on the page opens its settings.
site.addEventListener('click', (e) => {
  if (!editing || tab !== 'pages' || e.target.closest('a,button,input,select')) return;
  const id = e.target.closest('main > section[id]')?.id;
  if (!id || opened.has(`s:${id}`)) return;
  showSection(id);
  drawPanel();
  $(`[data-key="s:${CSS.escape(id)}"]`, panel)?.scrollIntoView({ block: 'nearest' });
});
function showSection(id) {
  for (const k of [...opened]) if (k.startsWith('s:')) opened.delete(k);
  opened.add(`s:${id}`);
}

const refreshBar = () => {
  if (!editing) return;
  $('[data-act=undo]', panel).disabled = !past.length;
  $('[data-act=redo]', panel).disabled = !future.length;
  $('#status').textContent = status;
};
const view = () => ({ store, original, opened, page, query: listQuery });
function drawPanel() {
  if (!editing) {
    panel.innerHTML = `<button type="button" class="open" data-act="open">${loggedIn() ? 'Settings' : 'Log in'}</button>`;
    return;
  }
  if (!store.pages[page]) page = -1;
  const top = $('.body', panel)?.scrollTop ?? 0;
  panel.innerHTML = `<aside aria-label="Settings"><div class="bar">${tab === 'home' ? '<strong>Settings</strong>' : '<button type="button" class="back" data-act="tab" data-arg="home">Settings</button>'}<button type="button" data-act="undo">Undo</button><button type="button" data-act="redo">Redo</button><button type="button" class="wide" data-act="phone" aria-pressed="${phone}">Phone</button><button type="button" data-act="close">Close</button></div>
    <div class="body">${tab === 'home' ? '' : `<h2>${SCREENS[tab][0]}</h2>`}${olderDraft ? '<p class="warn">You have an older unpublished draft in this browser. <button type="button" data-act="olddraft">Open it</button></p>' : ''}${screen(tab, view())}</div><p id="status" role="status"></p></aside>`;
  $('.body', panel).scrollTop = top;
  refreshBar();
}

// ---- Login ----
const SESSION = 'storefront-session';
let session = '';
// Kept until the owner logs out, so a reload or a new version of the site does not ask again.
try { session = localStorage.getItem(SESSION) ?? ''; } catch { /* storage is off: the login lasts until reload */ }
function loggedIn() { return Boolean(session && [store.auth?.hash, original.auth?.hash].includes(session)); }
const remember = (hash) => {
  session = hash;
  try { localStorage.setItem(SESSION, hash); } catch { /* see above */ }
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
const secs = () => store.pages[page]?.sections ?? store.sections;
const newSection = (type, more = {}) => ({
  ...SECTION_DEFAULTS, id: freshId(type, allSections(store).flat()), type, on: true, title: TYPES[type], count: type === 'spotlight' ? 2 : 6,
  items: type === 'columns' ? [1, 2, 3].map((n) => ({ title: `Point ${n}`, text: 'Say something about it here.' })) : [], ...more,
});
const PAGES = {
  blank: ['New page', () => []],
  about: ['About', () => [newSection('media', { title: 'Our story', text: 'Tell people who you are and how you make things.' })]],
  questions: ['Questions', () => [newSection('faq', { title: '', text: 'How do I order?\nChoose a listing and press the buy button. You check out on Etsy.\n\nYour next question\nWrite the answer here.' })]],
  contact: ['Contact', () => [newSection('contact', { title: 'Get in touch', text: '' })]],
  policies: ['Policies', () => [newSection('faq', { title: '', text: 'Shipping\nWrite your shipping times here.\n\nReturns\nWrite your return policy here.' })]],
};
const freshId = (base, list) => { let id = base, n = 2; while (list.some((x) => x.id === id)) id = `${base}-${n++}`; return id; };
// Inside Claude's preview a page saves files through Claude; anywhere else the browser does it.
let saver = null;
Promise.resolve(window.claude?.use?.('downloads')).then((d) => { saver = d ?? null; }, () => {});
const download = async (name, type, text) => {
  if (saver) {
    try { await saver.save({ filename: name, data: text }); say(`${name} saved`); } catch { say('The file was not saved.'); }
    return;
  }
  say(`${name} created. If no download started, open your site in a browser and try again.`);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
const reveal = (id) => document.getElementById(id)?.scrollIntoView({ block: 'center' });
const siteHtml = () => buildHtml({ store: { ...store, published: true }, css, js });

const ACTIONS = {
  open: () => { enter(); if (editing) draw(); },
  cancel: () => $('dialog', panel).close(),
  newlogin: () => { const d = $('dialog', panel); if (d) { d.close(); d.remove(); } askLogin(true); },
  logout: () => { remember(''); ACTIONS.close(); if (store.published) { store = clone(original); draw(); } },
  wall: () => change(() => { store.theme.wallpaper = original.theme.wallpaper; }),
  close: () => { editing = phone = false; document.body.classList.remove('editing', 'phone'); drawPanel(); draw(); },
  tab: (t) => { tab = t; drawPanel(); $('.body', panel).scrollTop = 0; },
  page: (i) => { page = +i; location.hash = store.pages[page] ? `page-${store.pages[page].id}` : 'home'; drawPanel(); },
  undo: () => travel(past, future),
  redo: () => travel(future, past),
  phone: () => { phone = !phone; document.body.classList.toggle('phone', phone); drawPanel(); },
  palette: (n) => change(() => {
    const [background, surface, text, accent] = PALETTES[n] ?? store.palettes[n.split(' ')[1] - 1];
    Object.assign(store.theme, { background, surface, text, accent });
  }),
  savepalette: () => change(() => { const t = store.theme; store.palettes.push([t.background, t.surface, t.text, t.accent]); }),
  droppalette: () => change(() => store.palettes.pop()),
  clear: (p) => change(() => put(p, '')),
  up: (i) => change(() => move(secs(), +i, -1)),
  down: (i) => change(() => move(secs(), +i, 1)),
  drop: (i) => change(() => secs().splice(+i, 1)),
  copy: (i) => change(() => { const s = clone(secs()[i]); secs().splice(+i + 1, 0, { ...s, id: freshId(s.type, allSections(store).flat()), nav: '' }); }),
  add: (type) => {
    const s = newSection(type);
    // After the section that is open, or at the end.
    const after = secs().findIndex((x) => opened.has(`s:${x.id}`));
    showSection(s.id);
    change(() => secs().splice(after < 0 ? secs().length : after + 1, 0, s));
    reveal(s.id);
    $(`[data-key="s:${s.id}"]`, panel).scrollIntoView();
  },
  addpage: (kind) => {
    const [title, make] = PAGES[kind];
    change(() => { store.pages.push({ id: freshId(kind === 'blank' ? 'new' : kind, store.pages), title, nav: true, sections: make() }); });
    ACTIONS.page(store.pages.length - 1);
    $('.body', panel).scrollTop = 0;
  },
  pageup: () => { change(() => { move(store.pages, page, -1); page--; }); },
  pagedrop: () => { change(() => { store.pages.splice(page, 1); page = -1; }); location.hash = 'home'; },
  itemadd: (i) => change(() => secs()[i].items.push({})),
  itemdrop: (a) => change(() => { const [i, n] = a.split('.'); secs()[i].items.splice(+n, 1); }),
  itemup: (a) => change(() => { const [i, n] = a.split('.'); move(secs()[i].items, +n, -1); }),
  menuadd: () => change(() => store.menu.push({ label: 'New link', url: '#shop' })),
  menudrop: (i) => change(() => store.menu.splice(+i, 1)),
  menuup: (i) => change(() => move(store.menu, +i, -1)),
  bulk: (what) => {
    const q = listQuery.trim().toLowerCase(), category = $('#bulk-cat').value.trim();
    const hit = (l) => `${l.title} ${l.category}`.toLowerCase().includes(q);
    const set = { category: { category }, feature: { featured: true }, unfeature: { featured: false }, hide: { hidden: true }, show: { hidden: false } }[what];
    const list = store.listings.filter(hit);
    change(() => list.forEach((l) => Object.assign(l, set)));
    say(`Changed ${list.length} listings`);
  },
  cover: (a) => change(() => { const [i, n] = a.split('.'); const pics = store.listings[i].images; pics.unshift(...pics.splice(+n, 1)); }),
  new: () => change(() => {
    const id = freshId('item', store.listings);
    opened.add(`l:${id}`);
    store.listings.unshift({ id, source: 'manual', title: 'New listing', description: '', price: 0, currency: store.listings[0]?.currency ?? 'USD', quantity: 1, category: '', url: '', images: [] });
  }),
  lup: (i) => change(() => move(store.listings, +i, -1)),
  ldown: (i) => change(() => move(store.listings, +i, 1)),
  ldrop: (i) => change(() => store.listings.splice(+i, 1)),
  unphoto: (a) => change(() => { const [i, n] = a.split('.'); store.listings[i].images.splice(+n, 1); }),
  site: () => { download('index.html', 'text/html', siteHtml()); },
  copyhtml: () => navigator.clipboard.writeText(siteHtml()).then(() => say('Copied. Save it as index.html.'), () => say('Copying was blocked. Use Download website.')),
  backup: () => { download('store.json', 'application/json', JSON.stringify({ ...store, auth: undefined }, null, 2)); },
  reset: () => change(() => { store = { ...clone(original), auth: store.auth }; }),
  olddraft: () => { const d = olderDraft; olderDraft = null; change(() => { store = { ...d, published: original.published, auth: store.auth }; }); },
};

const shrink = async (file) => {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const out = c.toDataURL('image/webp', 0.82);
  if (out.startsWith('data:image/webp')) return out;
  // Safari cannot write WebP and hands back a PNG. Keep that only for small pictures, such as logos with clear areas.
  return file.type === 'image/png' && out.length < 400000 ? out : c.toDataURL('image/jpeg', 0.82);
};

panel.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) ACTIONS[b.dataset.act](b.dataset.arg);
});
panel.addEventListener('input', (e) => {
  if (e.target.id === 'list-search') { listQuery = e.target.value; $('#list').innerHTML = screen('list', view()); return; }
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
  // A new background gets readable text; the owner can still choose another color.
  if (/\.bg$/.test(path)) {
    const ink = path.replace(/bg$/, 'ink'), twin = document.getElementById(`f-${ink.replace(/\./g, '-')}`);
    put(ink, textOn(v)); save(); draw();
    if (twin) twin.value = at(ink);
  }
  if (/^pages\.\d+\.title$/.test(path)) $('.chipset .on', panel).textContent = v || 'Untitled';
  const label = /\.title$/.test(path) && !/items/.test(path) && e.target.closest('details')?.querySelector('summary span');
  if (label) label.textContent = v || 'Untitled';
});
panel.addEventListener('change', async (e) => {
  const { dataset: d, files } = e.target;
  // Only after checkboxes and menus: redrawing when a text field loses focus would swallow the click that took it.
  if (d.path && (e.target.type === 'checkbox' || e.target.tagName === 'SELECT')) drawPanel();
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
  if (/^[sl]:/.test(k)) drawPanel(); // fields are only built while open
  if (e.target.open && k.startsWith('s:')) reveal(k.slice(2));
}, true);

if (!store.published) loadDraft();
addEventListener('hashchange', go);
drawPanel();
go();
