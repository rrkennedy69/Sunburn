// Pure store logic: no DOM. Shared by the page, the build and the Etsy sync.

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const decode = (v) =>
  String(v ?? '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, e) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? all;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
  });

export const slug = (v) =>
  String(v ?? '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export const safeLink = (u) => (/^(https?:\/\/|mailto:)/i.test(String(u ?? '').trim()) ? String(u).trim() : '');
export const safeColor = (c, fallback) => (/^#[0-9a-f]{6}$/i.test(c ?? '') ? c : fallback);

/** Black or white, whichever reads better on the given colour. */
export const textOn = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.05 ? '#ffffff' : '#000000';
};

export const money = (l) => {
  if (!(l.price > 0)) return '';
  let out;
  try {
    out = new Intl.NumberFormat('en-US', { style: 'currency', currency: l.currency || 'USD' }).format(l.price);
  } catch {
    out = `${l.price.toFixed(2)} ${l.currency}`;
  }
  return l.hasOptions ? `From ${out}` : out;
};

/** RFC 4180 CSV: quoted fields may contain commas, quotes and line breaks. */
export const parseCsv = (text) => {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const src = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim()));
};

/** Listings from the CSV that Etsy offers under Shop Manager > Settings > Options > Download Data. */
export const listingsFromCsv = (text) => {
  const [head = [], ...rows] = parseCsv(text);
  const keys = head.map((h) => h.trim().toUpperCase());
  if (!keys.includes('TITLE') || !keys.includes('PRICE')) {
    throw new Error('This does not look like an Etsy listings file: it has no TITLE and PRICE columns.');
  }
  const used = new Set();
  return rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])))
    .filter((o) => o.TITLE)
    .map((o) => {
      const base = slug(decode(o.TITLE)) || 'item';
      let id = base;
      for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
      return {
        id,
        source: 'csv',
        title: decode(o.TITLE),
        description: decode(o.DESCRIPTION),
        price: Number(o.PRICE.replace(/[^0-9.]/g, '')) || 0,
        currency: o.CURRENCY_CODE || 'USD',
        quantity: o.QUANTITY === undefined || o.QUANTITY === '' ? 1 : Number(o.QUANTITY),
        hasOptions: Boolean(o['VARIATION 1 VALUES']),
        category: '',
        url: '',
        images: keys.filter((k) => /^IMAGE ?\d+$/.test(k)).map((k) => o[k]).filter((u) => /^https?:/i.test(u)),
      };
    });
};

/**
 * Replace everything that came from Etsy (and the samples) with a fresh set.
 * Choices made here (featured, hidden, checkout link, collection) survive, and
 * so do listings added by hand.
 */
export const mergeListings = (current, incoming) => {
  const key = (t) => t.trim().toLowerCase();
  const old = current.filter((l) => l.source !== 'sample' && l.source !== 'manual');
  const taken = new Set();
  const merged = incoming.map((n) => {
    const o = old.find((l) => !taken.has(l) && l.id === n.id)
      ?? old.find((l) => !taken.has(l) && key(l.title) === key(n.title));
    if (!o) return n;
    taken.add(o);
    return {
      ...n,
      id: n.url ? n.id : o.id,
      url: n.url || o.url,
      category: o.category || n.category,
      featured: o.featured,
      hidden: o.hidden,
      buyUrl: o.buyUrl,
    };
  });
  return [...merged, ...current.filter((l) => l.source === 'manual')];
};

export const visible = (store) => store.listings.filter((l) => !l.hidden);
export const featured = (store) => {
  const all = visible(store);
  const picks = all.filter((l) => l.featured);
  return picks.length ? picks : all.slice(0, 2);
};
export const categories = (store) => [...new Set(visible(store).map((l) => l.category).filter(Boolean))];

export const findListings = (store, { query = '', category = '', sort = 'default' } = {}) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const out = visible(store).filter((l) => {
    const hay = `${l.title} ${l.category} ${l.description}`.toLowerCase();
    return (!category || slug(l.category) === category) && words.every((w) => hay.includes(w));
  });
  if (sort === 'low') out.sort((a, b) => a.price - b.price);
  if (sort === 'high') out.sort((a, b) => b.price - a.price);
  if (sort === 'name') out.sort((a, b) => a.title.localeCompare(b.title));
  return out;
};

/** Where the buy button goes: own checkout link, then the Etsy listing, then a search in the Etsy shop. */
export const checkout = (store, l) => {
  const own = safeLink(l.buyUrl);
  if (own) return { url: own, label: 'Buy now' };
  const label = store.shop.buyLabel || 'Buy on Etsy';
  const shop = safeLink(store.shop.etsyUrl);
  if (safeLink(l.url)) return { url: safeLink(l.url), label };
  if (!shop || l.source === 'sample') return { url: shop, label };
  return { url: `${shop.split('?')[0]}?search_query=${encodeURIComponent(l.title)}`, label };
};

/**
 * Salted, slow hash of the owner's login. The published page carries it, so it
 * hides the settings from visitors but is not a server-side account.
 */
export const hashLogin = async (user, password, salt) => {
  const text = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', text.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: text.encode(`${salt}:${user.trim().toLowerCase()}`) }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
};
export const makeLogin = async (user, password) => {
  const salt = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { salt, hash: await hashLogin(user, password, salt) };
};
export const checkLogin = async (auth, user, password) => (await hashLogin(user, password, auth.salt)) === auth.hash;

/** A store file from disk or the browser, checked well enough to render. */
export const checkStore = (s) => {
  if (!s || typeof s !== 'object' || !s.shop || !s.theme || !Array.isArray(s.sections) || !Array.isArray(s.listings)) {
    throw new Error('This is not a store backup file.');
  }
  s.listings.forEach((l) => {
    l.id = slug(l.id) || slug(l.title) || 'item';
    l.title = String(l.title ?? '');
    l.category = String(l.category ?? '');
    l.price = Number(l.price) || 0;
    l.images = Array.isArray(l.images) ? l.images : [];
  });
  s.sections.forEach((x, i) => { x.id = slug(x.id) || `section-${i}`; });
  return s;
};
