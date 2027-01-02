// Checks the Shopify theme the site exports: Shopify's own linter, then every page drawn with a
// pretend shop. Needs: npm i --no-save liquidjs @shopify/theme-check-node
// THEME_TOOLS=<folder> node test/theme.mjs <folder for the theme and pages> [backup file]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { checkStore } from '../src/store.js';
import { themeFiles } from '../src/shopify.js';
import { themeScript, load } from '../build.mjs';

const need = createRequire(path.join(process.env.THEME_TOOLS ?? process.cwd(), 'x.js'));
const { Liquid, Tag } = need('liquidjs');
const out = path.resolve(process.argv[2]);
const store = process.argv[3] ? checkStore(JSON.parse(readFileSync(process.argv[3], 'utf8'))) : load();
const files = themeFiles(store, { css: readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8'), js: themeScript() });
const put = (p, v) => { mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, v); };
for (const [p, v] of Object.entries(files)) put(path.join(out, 'theme', p), v);

const lint = await need('@shopify/theme-check-node').check(path.join(out, 'theme'));
const serious = lint.filter((o) => o.severity === 0 && o.check !== 'ImgWidthAndHeight');
for (const o of serious) console.log(`${o.check} ${o.uri.split('/theme/')[1]}:${o.start.line + 1} ${o.message}`);
if (process.env.NOTES) for (const o of lint) console.log(o.check, o.uri.split('/theme/')[1], o.message);
console.log(`Linter: ${serious.length} errors, ${lint.length - serious.length} notes`);

// ---- The pretend shop ----
const json = (p) => JSON.parse(files[p]);
const blocks = (name) => class extends Tag {
  constructor(token, rest, liquid, parser) {
    super(token, rest, liquid);
    this.args = token.args; this.templates = [];
    while (rest.length) {
      const t = rest.shift();
      if (t.name === `end${name}`) return;
      this.templates.push(parser.parseToken(t, rest));
    }
    throw new Error(`${name} is not closed`);
  }
};
const engine = new Liquid({ root: [], templates: Object.fromEntries(Object.entries(files).filter(([p]) => p.startsWith('snippets/')).map(([p, v]) => [p.slice(9, -7), v])), strictFilters: true });
engine.registerTag('schema', class extends blocks('schema') { * render() { /* data only */ } });
engine.registerTag('style', class extends blocks('style') { * render(ctx, e) { yield engine.renderer.renderTemplates(this.templates, ctx, e); } });
engine.registerTag('form', class extends blocks('form') {
  * render(ctx, e) {
    const id = /id: '(\w+)'/.exec(this.args)?.[1], cls = /class: '(\w+)'/.exec(this.args)?.[1];
    e.write(`<form method="post" action="#"${id ? ` id="${id}"` : ''} class="${cls}">`);
    ctx.push({ form: { errors: null } });
    yield engine.renderer.renderTemplates(this.templates, ctx, e);
    ctx.pop(); e.write('</form>');
  }
});
engine.registerTag('paginate', class extends blocks('paginate') {
  * render(ctx, e) { ctx.push({ paginate: { pages: 1, current_page: 1 } }); yield engine.renderer.renderTemplates(this.templates, ctx, e); ctx.pop(); }
});
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const filters = {
  money: (v) => `$${(v / 100).toFixed(2)}`, asset_url: (v) => `theme/assets/${v}`, image_url: (v) => v.src ?? v,
  image_tag: (v, ...o) => { const a = Object.fromEntries(o.filter(Array.isArray)); return `<img src="${v}" alt="${a.alt ?? ''}" loading="${a.loading ?? 'lazy'}">`; },
  stylesheet_tag: (v) => `<link rel="stylesheet" href="${v}">`, color_contrast: (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); },
  default_errors: () => '', pluralize: (n, a, b) => (n === 1 ? a : b), structured_data: () => '{}', format_code: (v) => v,
};
for (const [n, f] of Object.entries(filters)) engine.registerFilter(n, f);

const { image } = await import('../src/render.js');
const { slug } = await import('../src/store.js');
const products = store.listings.filter((l) => !l.hidden).map((l, n) => {
  const pics = l.images.map((u, i) => ({ src: image(u), alt: l.title, position: i + 1 })), price = l.price * 100;
  const variants = (n === 1 ? ['Small', 'Large'] : ['Default Title']).map((title, i) => ({ id: n * 10 + i, title, price: price + i * 500, available: i < 1 || n !== 1, featured_image: pics[0] }));
  return { id: n + 1, object_type: 'product', title: l.title, handle: l.id, url: `product-${l.id}.html`, tags: [...(l.featured ? ['featured'] : []), ...(n === 2 ? ['badge:New'] : [])], description: `<p>${l.description}</p>`, featured_image: pics[0], images: pics, price_min: price, price_varies: variants.length > 1, available: l.quantity > 0, variants, options: ['Size'], has_only_default_variant: variants.length < 2, selected_or_first_available_variant: variants[0], collections: [], type: l.category };
});
const group = (title, list) => ({ title, handle: slug(title), url: `collection-${slug(title)}.html`, products: list, products_count: list.length, featured_image: list[0]?.featured_image, sort_options: [{ value: 'manual', name: 'Featured' }], default_sort_by: 'manual' });
const groups = [...new Set(products.map((p) => p.type).filter(Boolean))].map((c) => group(c, products.filter((p) => p.type === c)));
for (const p of products) p.collections = groups.filter((g) => g.products.includes(p));
const all = { ...group('all', products), url: 'collection-all.html' };
const collections = Object.assign([...groups], { all }, Object.fromEntries(groups.map((g) => [g.handle, g])));
const pages = Object.fromEntries(Object.keys(files).map((p) => /^templates\/page\.(.+)\.json$/.exec(p)?.[1]).filter(Boolean).map((h) => [h, { title: store.pages.find((p) => slug(p.title) === h)?.title ?? h, url: `page-${h}.html`, content: '' }]));
const line = (p, quantity) => ({ product: p, url: p.url, image: p.featured_image, quantity, variant: p.variants[0], final_line_price: p.price_min * quantity, url_to_remove: '#' });
const base = {
  settings: json('config/settings_data.json').current, collections, pages, shop: { name: store.shop.name, policies: [{ title: 'Refund policy', url: '#' }] },
  routes: { root_url: 'index.html', all_products_collection_url: 'collection-all.html', cart_url: 'cart.html', search_url: 'search.html' },
  cart: { item_count: 3, items: [line(products[0], 2), line(products[1], 1)], total_price: 10600 }, request: { locale: { iso_code: 'en' } }, content_for_header: '', page_title: store.shop.name,
};
const draw = async (template, data) => {
  const t = json(`templates/${template}.json`);
  let body = '';
  for (const id of t.order) {
    const s = t.sections[id];
    if (s.disabled) continue;
    const schema = JSON.parse(/\{% schema %\}([\s\S]*)\{% endschema %\}/.exec(files[`sections/${s.type}.liquid`])[1]);
    const settings = { ...Object.fromEntries(schema.settings.filter((x) => x.id).map((x) => [x.id, x.default ?? ''])), ...s.settings };
    const v = /v=([\w-]+)/.exec(settings.video ?? '');
    if (v) settings.video = { type: 'youtube', id: v[1] };
    const html = await engine.parseAndRender(files[`sections/${s.type}.liquid`], { ...base, ...data, section: { id, settings, blocks: (s.block_order ?? []).map((b) => ({ settings: s.blocks[b].settings, shopify_attributes: '' })) } }, { globals: base });
    body += `<div id="shopify-section-${id}" class="shopify-section">${html}</div>`;
  }
  return engine.parseAndRender(files['layout/theme.liquid'], { ...base, ...data, content_for_layout: body }, { globals: base });
};
const made = { index: ['index', {}], cart: ['cart', {}], 'cart-empty': ['cart', { cart: { item_count: 0, items: [] } }], search: ['search', { search: { terms: 'vase', performed: true, results: products.slice(0, 3), results_count: 3 } }], 404: ['404', {}], 'collection-all': ['collection', { collection: all }] };
for (const g of groups) made[`collection-${g.handle}`] = ['collection', { collection: g }];
for (const p of products) made[`product-${p.handle}`] = ['product', { product: p }];
for (const [h, page] of Object.entries(pages)) made[`page-${h}`] = [`page.${h}`, { page }];
for (const [name, [template, data]] of Object.entries(made)) put(path.join(out, `${name}.html`), (await draw(template, data)).replace(/href="\/collections\/([\w-]+)"/g, 'href="collection-$1.html"').replace(/href="\/pages\/([\w-]+)"/g, 'href="page-$1.html"'));
console.log(`Drew ${Object.keys(made).length} pages in ${out}`);
process.exitCode = serious.length ? 1 : 0;
