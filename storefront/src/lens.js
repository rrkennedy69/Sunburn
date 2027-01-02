// Liquid Glass on a live page. Used by the website and by the exported Shopify theme.
import { lensMap, lensFilter } from './glass.js';

/** look() gives the current { glass, bend, rainbow }. Call draw() whenever the page inside root was replaced. */
export function startGlass(site, look) {
  const $ = (q, el = document) => el.querySelector(q);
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
    const { glass, bend: strength = 0.7, rainbow = 0.4 } = look();
    const id = el.dataset.lens, r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, h / 2);
    const rim = Math.round(Math.min(34, h * 0.46));
    let box = document.getElementById(`box-${id}`);
    if (!box) { box = document.createElement('div'); box.id = `box-${id}`; $('#lenses').append(box); }
    const map = mapFor(w, h, r, rim);
    box.innerHTML = lensFilter({ id, map, blur: glass ** 1.9 * 8.4, reach: rim * 1.9 * Number(strength), rainbow: Number(rainbow) });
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
  const draw = () => {
    lensSizes.disconnect();
    lensSeen.disconnect();
    sourceSizes.disconnect();
    mirrors.clear();
    $('#lenses').replaceChildren();
    if (reduceGlass.matches || Number(look().bend) === 0) return;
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

  /** Part of the page changed behind the glass: renew the copies and badges, and leave a focused field alone. */
  const refresh = (part) => {
    for (const el of mirrors.keys()) if (el.isConnected) bend(el);
    part.querySelectorAll('.badge').forEach((el, i) => { el.dataset.lens = `lens-r${i}`; lensSeen.observe(el); });
  };
  return { draw, refresh };
}
