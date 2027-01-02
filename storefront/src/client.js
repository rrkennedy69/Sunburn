// What the exported Shopify theme runs in a visitor's browser, after glass.js and lens.js.

import { startGlass } from './lens.js';

export function shopClient() {
  const site = document.getElementById('site');
  const number = (k) => Number(site.dataset[k]) / 100;
  const panes = startGlass(site, () => ({ glass: number('glass'), bend: number('bend'), rainbow: number('rainbow') }));
  panes.draw();
  // Shopify's theme editor swaps sections in place.
  for (const type of ['load', 'unload', 'reorder']) document.addEventListener(`shopify:section:${type}`, () => setTimeout(panes.draw));

  const gallery = document.getElementById('gallery');
  const show = (i) => gallery.scrollTo({ left: i * gallery.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  site.addEventListener('click', (e) => {
    const b = e.target.closest('[data-photo]');
    if (b && gallery) show(Number(b.dataset.photo));
  });
  gallery?.addEventListener('keydown', (e) => {
    if (!/^Arrow(Left|Right)$/.test(e.key)) return;
    e.preventDefault();
    show(Math.max(0, Math.round(gallery.scrollLeft / gallery.clientWidth) + (e.key === 'ArrowRight' ? 1 : -1)));
  });

  site.addEventListener('change', (e) => {
    if (e.target.id === 'shop-sort') {
      const to = new URL(location.href);
      to.searchParams.set('sort_by', e.target.value);
      to.searchParams.delete('page');
      location.href = to;
    }
    if (e.target.id === 'variant') {
      const { price, photo, off } = e.target.selectedOptions[0].dataset;
      site.querySelectorAll('main [data-price]').forEach((x) => { x.textContent = price; });
      site.querySelectorAll('main [data-buy]').forEach((x) => { x.disabled = off === 'true'; x.textContent = x.disabled ? 'Sold out' : 'Add to cart'; });
      if (photo && gallery) show(Number(photo) - 1);
    }
  });
}
