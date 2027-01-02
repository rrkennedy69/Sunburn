// Turns a store into what Shopify takes: a theme (ZIP) and a product file (CSV). Pure, no DOM.
// Shopify reads .liquid files as templates, so the owner's words go into JSON settings, where
// they can also be changed in Shopify's theme editor, or through liq().
import { esc, slug, anyLink, safeLink, safeColor, videoOf, visible, featured, allSections } from './store.js';
import { image, heroArt, fontHref, themeStyle, siteClass, customCss, glassOf } from './render.js';

const liq = (v) => esc(v).replace(/[{}%]/g, (c) => `&#${c.charCodeAt(0)};`);
const pct = (v, max = 100) => Math.round(Math.min(max, Math.max(0, Number(v) * 100 || 0)) / 5) * 5;
const json = (v) => `${JSON.stringify(v, null, 2)}\n`;

// ---- Files ----
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** files: { path: string or bytes }. Stored without compression, which every unzipper reads. */
export const zip = (files) => {
  const text = new TextEncoder(), parts = [], index = [];
  let at = 0, indexSize = 0;
  const count = Object.keys(files).length;
  const head = (sig, size, fields) => {
    const b = new DataView(new ArrayBuffer(size));
    b.setUint32(0, sig, true);
    for (const [pos, width, v] of fields) if (width === 2) b.setUint16(pos, v, true); else b.setUint32(pos, v, true);
    return new Uint8Array(b.buffer);
  };
  for (const [path, body] of Object.entries(files)) {
    const name = text.encode(path), data = typeof body === 'string' ? text.encode(body) : body, crc = crc32(data);
    const common = (o) => [[o, 2, 20], [o + 2, 2, 0x800], [o + 8, 2, 0x21], [o + 10, 4, crc], [o + 14, 4, data.length], [o + 18, 4, data.length], [o + 22, 2, name.length]];
    parts.push(head(0x04034b50, 30, common(4)), name, data);
    index.push(head(0x02014b50, 46, [[4, 2, 20], ...common(6), [42, 4, at]]), name);
    at += 30 + name.length + data.length;
    indexSize += 46 + name.length;
  }
  const end = head(0x06054b50, 22, [[8, 2, count], [10, 2, count], [12, 4, indexSize], [16, 4, at]]);
  const out = new Uint8Array(at + indexSize + 22);
  let pos = 0;
  for (const p of [...parts, ...index, end]) { out.set(p, pos); pos += p.length; }
  return out;
};

// ---- Products ----
const html = (t) => String(t ?? '').split(/\n\s*\n/).filter((p) => p.trim()).map((p) => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');
const isReal = (l) => l.source !== 'sample';
const webPhotos = (l) => l.images.filter((u) => /^https?:/i.test(u));
/** Every combination of the options, or one plain variant. */
const variants = (l) => {
  const o = (l.options ?? []).filter((x) => x.values.length);
  if (!o.length) return { names: ['Title', ''], list: [['Default Title', '']] };
  return { names: [o[0].name, o[1]?.name ?? ''], list: o[0].values.flatMap((a) => (o[1] ? o[1].values.map((b) => [a, b]) : [[a, '']])) };
};
const COLUMNS = ['Title', 'URL handle', 'Description', 'Vendor', 'Type', 'Tags', 'Published on online store', 'Status', 'SKU', 'Option1 name', 'Option1 value', 'Option2 name', 'Option2 value', 'Price', 'Inventory tracker', 'Inventory quantity', 'Continue selling when out of stock', 'Requires shipping', 'Charge tax', 'Fulfillment service', 'Product image URL', 'Image position', 'Image alt text', 'Gift card', 'Collection'];
/** Shopify's product import file. The first row of a product carries its details; more rows carry more variants and photos. */
export const productsCsv = (store) => {
  const rows = store.listings.filter(isReal).flatMap((l) => {
    const { names, list } = variants(l), photos = webPhotos(l);
    return Array.from({ length: Math.max(list.length, photos.length) }, (_, i) => {
      const v = list[i];
      return {
        'URL handle': l.id,
        ...(i ? {} : {
          Title: l.title, Description: html(l.description), Vendor: store.shop.name, Type: l.category,
          Tags: [...new Set([...(l.tags ?? []), ...(l.featured ? ['featured'] : []), ...(l.badge ? [`badge:${l.badge.replace(/,/g, ' ')}`] : [])])].join(', '),
          'Published on online store': 'TRUE', Status: l.hidden ? 'Draft' : 'Active', 'Gift card': 'FALSE', Collection: l.category,
        }),
        ...(v ? {
          // Etsy gives one code for the listing, so only a listing without options can use it.
          SKU: list.length === 1 && !(l.sku ?? '').includes(',') ? l.sku ?? '' : '', 'Option1 name': i ? '' : names[0], 'Option1 value': v[0], 'Option2 name': i ? '' : names[1], 'Option2 value': v[1],
          Price: l.price.toFixed(2), 'Inventory tracker': 'shopify',
          // Etsy counts the listing as a whole. Share it out, so Shopify does not sell more than there is.
          'Inventory quantity': Math.floor(l.quantity / list.length) + (i < l.quantity % list.length ? 1 : 0),
          'Continue selling when out of stock': 'DENY', 'Requires shipping': store.builder?.digital ? 'FALSE' : 'TRUE', 'Charge tax': 'TRUE', 'Fulfillment service': 'manual',
        } : {}),
        ...(photos[i] ? { 'Product image URL': photos[i], 'Image position': i + 1, 'Image alt text': l.title } : {}),
      };
    });
  });
  const cell = (v) => (/[",\n\r]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
  return [COLUMNS, ...rows.map((r) => COLUMNS.map((c) => r[c] ?? ''))].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
};

// ---- Theme: settings ----
const text = (id, label, type = 'text') => ({ type, id, label });
const choice = (id, label, list) => ({ type: 'select', id, label, options: list.map(([value, l]) => ({ value: String(value), label: l })), default: String(list[0][0]) });
const range = (id, label, max, value) => ({ type: 'range', id, label, min: 0, max, step: 5, unit: '%', default: value });
const check = (id, label, value = false) => ({ type: 'checkbox', id, label, default: value });
const color = (id, label, value) => ({ type: 'color', id, label, default: value });
// A picture chosen in Shopify wins over the file that came with the theme.
const photo = (id, label) => [text(id, label, 'image_picker'), text(`${id}_file`, `${label}: file in the theme, used when none is chosen`)];
const number = (id, label, max, value) => ({ type: 'range', id, label, min: 1, max, step: 1, default: value });
const button = [text('button', 'Button text'), text('url', 'Button link')];
const perRow = number('cols', 'Per row', 6, 3);

const LOOK = [
  { type: 'header', content: 'Look' },
  choice('tone', 'Background', [['plain', 'Page'], ['soft', 'Tile'], ['dark', 'Inverted'], ['accent', 'Button color'], ['custom', 'My own colors']]),
  color('bg', 'Own background color', '#ffffff'), color('ink', 'Own text color', '#1d1d1f'),
  ...photo('back', 'Background photo'), range('back_dim', 'Fade the photo', 85, 40), choice('back_text', 'Text over the photo', [['light', 'Light'], ['dark', 'Dark']]),
  choice('align', 'Alignment', [['auto', 'Automatic'], ['left', 'Left'], ['center', 'Center']]),
  choice('space', 'Space above and below', [['normal', 'Normal'], ['none', 'None'], ['tight', 'Small'], ['roomy', 'Large']]),
  check('full', 'Fill the whole screen'), text('anchor', 'Name for menu links, such as about'),
];

const SNIPPETS = {
  pic: `{%- liquid
  assign lazy = loading | default: 'lazy'
-%}
{%- if picture != blank -%}
{{ picture | image_url: width: 1600 | image_tag: loading: lazy, alt: alt }}
{%- elsif file contains '://' -%}
<img src="{{ file }}" alt="{{ alt | escape }}" loading="{{ lazy }}">
{%- elsif file != blank -%}
<img src="{{ file | asset_url }}" alt="{{ alt | escape }}" loading="{{ lazy }}">
{%- endif -%}
`,
  // Attributes of a section's opening tag.
  sec: `{%- liquid
  assign tone = s.tone
  if s.back != blank or s.back_file != blank
    assign tone = 'pic'
  endif
-%}
id="{{ s.anchor | default: id | escape }}" class="sec {{ type }} t-{{ tone }} al-{{ s.align }} sp-{{ s.space }}{% if s.full %} full{% endif %}" style="{% if s.cols != blank %}--cols:{{ s.cols }};{% endif %}{% if tone == 'custom' %}--own-bg:{{ s.bg }};--own-ink:{{ s.ink }}{% elsif tone == 'pic' %}--shade-by:{{ s.back_dim | divided_by: 100.0 }};{% if s.back_text == 'dark' %}--own-ink:#1d1d1f;--shade:#ffffff{% else %}--own-ink:#ffffff;--shade:#000000{% endif %}{% endif %}"`,
  backdrop: `{%- if s.back != blank or s.back_file != blank -%}<div class="backdrop">{% render 'pic', picture: s.back, file: s.back_file, alt: '' %}</div>{%- endif -%}
`,
  head: `{%- if s.title != blank -%}<h2>{{ s.title | escape }}</h2>{%- endif -%}
{%- if s.text != blank -%}<div class="lede"><p>{{ s.text | escape | newline_to_br }}</p></div>{%- endif -%}
`,
  button: `{%- if s.button != blank and s.url != blank -%}<p class="cta"><a class="btn" href="{{ s.url | escape }}">{{ s.button | escape }}</a></p>{%- endif -%}
`,
  price: `{%- if product.available == false -%}Sold out{%- elsif settings.show_prices -%}{%- if product.price_varies -%}From {% endif -%}{{ product.price_min | money }}{%- endif -%}
`,
  card: `<a class="card" href="{{ product.url }}">
  <span class="pic">{% if product.featured_image %}{% render 'pic', picture: product.featured_image, alt: product.title %}{% else %}<span class="noimg"></span>{% endif %}
  {%- for tag in product.tags -%}{%- if tag contains 'badge:' -%}<b class="badge glass">{{ tag | remove: 'badge:' | escape }}</b>{%- break -%}{%- endif -%}{%- endfor -%}</span>
  <span class="name">{{ product.title | escape }}</span>
  <span class="price">{% render 'price', product: product %}</span></a>
`,
  tile: `<a class="tile" href="{{ product.url }}"><span class="pic">{% render 'pic', picture: product.featured_image, alt: product.title %}</span>
  <span class="copy glass lens"><strong>{{ product.title | escape }}</strong><span>{% render 'price', product: product %}</span></span></a>
`,
};

// Products tagged "featured", or the first ones when nothing is tagged.
const FEATURED = (n, draw) => `{%- assign shown = 0 -%}
{%- for product in collections.all.products -%}{%- if product.tags contains 'featured' and shown < ${n} -%}{%- assign shown = shown | plus: 1 -%}${draw}{%- endif -%}{%- endfor -%}
{%- if shown == 0 -%}{%- for product in collections.all.products limit: ${n} -%}${draw}{%- endfor -%}{%- endif -%}`;
const SOCIAL = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'], ['etsy', 'Etsy']];
const social = (cls) => SOCIAL.map(([k, n]) => `{% if settings.${k} != blank %}<a${cls} href="{{ settings.${k} | escape }}" target="_blank" rel="noopener">${n}</a>{% endif %}`).join('');

// name, settings, blocks (name and settings), body. Bodies see the section's settings as s.
const SECTIONS = {
  hero: { name: 'Hero', settings: [...button, text('button2', 'Second button text'), text('url2', 'Second button link'), ...photo('image', 'Photo'), choice('art', 'Picture', [['show', 'Show below the text'], ['none', 'No picture']]), check('wide', 'The picture is a cut-out drawing')],
    body: `<div class="wrap center">{% if s.title != blank %}<h1>{{ s.title | escape }}</h1>{% endif %}{% if s.text != blank %}<div class="lede"><p>{{ s.text | escape | newline_to_br }}</p></div>{% endif %}
<p class="cta">{% if s.button != blank %}<a class="btn" href="{{ s.url | default: routes.all_products_collection_url | escape }}">{{ s.button | escape }}</a>{% endif %}{% if s.button2 != blank and s.url2 != blank %}<a class="btn clear" href="{{ s.url2 | escape }}">{{ s.button2 | escape }}</a>{% endif %}</p></div>
{%- if s.art == 'none' -%}<div class="nostage"></div>
{%- elsif s.image != blank or s.image_file != blank -%}<div class="stage{% if s.image != blank or s.wide == false %} photo{% endif %}">{% render 'pic', picture: s.image, file: s.image_file, alt: s.title, loading: 'eager' %}</div>
{%- else -%}<div class="stage photo">${FEATURED(1, "{% render 'pic', picture: product.featured_image, alt: product.title, loading: 'eager' %}")}</div>{%- endif -%}` },
  spotlight: { name: 'Featured tiles', settings: [number('count', 'How many', 8, 2)], note: 'Shows products that have the tag: featured',
    body: `<div class="wrap">{% render 'head', s: s %}<div class="bento">${FEATURED('s.count', "{% render 'tile', product: product %}")}</div></div>` },
  collections: { name: 'Collections', settings: [],
    body: `<div class="wrap">{% render 'head', s: s %}<div class="cats">{%- for c in collections -%}{%- if c.handle != 'frontpage' and c.handle != 'all' and c.products_count > 0 -%}<a class="cat" href="{{ c.url }}"><span class="pic">{% render 'pic', picture: c.featured_image, alt: c.title %}</span><strong>{{ c.title | escape }}</strong><span>{{ c.products_count }} {{ c.products_count | pluralize: 'item', 'items' }}</span></a>{%- endif -%}{%- endfor -%}</div></div>` },
  products: { name: 'Product grid', settings: [text('collection', 'Collection', 'collection'), text('handle', 'Collection name in links, used when none is chosen'), number('count', 'How many', 24, 6), perRow, text('button', 'Link text')],
    body: `{%- liquid
  assign from = s.collection
  if from == blank and s.handle != blank
    assign from = collections[s.handle]
  endif
  if from == blank or from.products_count == 0
    assign from = collections.all
  endif
-%}
<div class="wrap">{% render 'head', s: s %}<div class="grid">{%- for product in from.products limit: s.count -%}{% render 'card', product: product %}{%- endfor -%}</div>{% if s.button != blank %}<p class="cta"><a class="more" href="{{ from.url | default: routes.all_products_collection_url }}">{{ s.button | escape }}</a></p>{% endif %}</div>` },
  media: { name: 'Photo and text', settings: [...button, ...photo('image', 'Photo'), choice('side', 'Photo side', [['right', 'Right'], ['left', 'Left']])],
    body: `<div class="wrap split{% if s.side == 'left' %} flip{% endif %}"><div>{% render 'head', s: s %}{% render 'button', s: s %}</div><div class="pic">{% render 'pic', picture: s.image, file: s.image_file, alt: s.title %}</div></div>` },
  text: { name: 'Text', settings: button, body: `<div class="wrap center">{% render 'head', s: s %}{% render 'button', s: s %}</div>` },
  columns: { name: 'Columns', settings: [perRow], block: ['Column', [...photo('image', 'Photo'), text('title', 'Heading'), text('text', 'Text', 'textarea'), text('url', 'Link'), text('label', 'Link text')]],
    body: `<div class="wrap">{% render 'head', s: s %}<div class="cols">{%- for block in section.blocks -%}{%- assign b = block.settings -%}<div {{ block.shopify_attributes }}>{% if b.image != blank or b.image_file != blank %}<span class="pic">{% render 'pic', picture: b.image, file: b.image_file, alt: b.title %}</span>{% endif %}{% if b.title != blank %}<h3>{{ b.title | escape }}</h3>{% endif %}{% if b.text != blank %}<p>{{ b.text | escape | newline_to_br }}</p>{% endif %}{% if b.url != blank %}<a class="more" href="{{ b.url | escape }}">{{ b.label | default: 'Learn more' | escape }}</a>{% endif %}</div>{%- endfor -%}</div></div>` },
  gallery: { name: 'Photo gallery', settings: [perRow], block: ['Photo', [...photo('image', 'Photo'), text('text', 'Caption')]],
    body: `<div class="wrap">{% render 'head', s: s %}<div class="photos">{%- for block in section.blocks -%}{%- assign b = block.settings -%}<figure {{ block.shopify_attributes }}><span class="pic">{% render 'pic', picture: b.image, file: b.image_file, alt: b.text %}</span>{% if b.text != blank %}<figcaption>{{ b.text | escape }}</figcaption>{% endif %}</figure>{%- endfor -%}</div></div>` },
  quotes: { name: 'Customer quotes', settings: [perRow], block: ['Quote', [text('text', 'What they said', 'textarea'), text('title', 'Who said it')]],
    body: `<div class="wrap">{% render 'head', s: s %}<div class="quotes">{%- for block in section.blocks -%}{%- assign b = block.settings -%}<blockquote {{ block.shopify_attributes }}><p>{{ b.text | escape | newline_to_br }}</p>{% if b.title != blank %}<cite>{{ b.title | escape }}</cite>{% endif %}</blockquote>{%- endfor -%}</div></div>` },
  video: { name: 'Video', settings: [{ type: 'video_url', id: 'video', label: 'YouTube or Vimeo link', accept: ['youtube', 'vimeo'] }, text('file', 'Or a link to an .mp4 file')],
    body: `<div class="wrap">{% render 'head', s: s %}{% if s.video != blank or s.file != blank %}<div class="video">{% if s.video.type == 'youtube' %}<iframe src="https://www.youtube-nocookie.com/embed/{{ s.video.id }}" title="{{ s.title | default: 'Video' | escape }}" loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>{% elsif s.video.type == 'vimeo' %}<iframe src="https://player.vimeo.com/video/{{ s.video.id }}" title="{{ s.title | default: 'Video' | escape }}" loading="lazy" allowfullscreen></iframe>{% else %}<video src="{{ s.file | escape }}" controls playsinline preload="metadata"></video>{% endif %}</div>{% endif %}</div>` },
  faq: { name: 'Questions', settings: [], block: ['Question', [text('title', 'Question'), text('text', 'Answer', 'textarea')]],
    body: `<div class="wrap narrow">{% if s.title != blank %}<h2>{{ s.title | escape }}</h2>{% endif %}{%- for block in section.blocks -%}<details {{ block.shopify_attributes }}><summary>{{ block.settings.title | escape }}</summary><p>{{ block.settings.text | escape | newline_to_br }}</p></details>{%- endfor -%}</div>` },
  contact: { name: 'Contact', settings: [check('form', 'Show a message form', true)],
    body: `<div class="wrap center">{% render 'head', s: s %}
{%- if s.form -%}{%- form 'contact', class: 'form' -%}
{%- if form.posted_successfully? -%}<p role="status">Thank you. Your message was sent.</p>{%- else -%}
{{ form.errors | default_errors }}
<label>Your name<input type="text" name="contact[name]" autocomplete="name"></label>
<label>Your email<input type="email" name="contact[email]" autocomplete="email" required></label>
<label>Message<textarea name="contact[body]" rows="5" required></textarea></label>
<button class="btn">Send message</button>
{%- endif -%}{%- endform -%}{%- endif -%}
<p class="cta">{% if settings.email != blank %}<a class="btn clear" href="mailto:{{ settings.email | escape }}">{{ settings.email | escape }}</a>{% endif %}${social(' class="btn clear"')}</p></div>` },
  etsy: { name: 'Etsy link', settings: [text('button', 'Button text')],
    body: `<div class="wrap center">{% render 'head', s: s %}{% if settings.etsy != blank %}<p class="cta"><a class="btn" href="{{ settings.etsy | escape }}" target="_blank" rel="noopener">{{ s.button | default: 'Visit the Etsy shop' | escape }}</a></p>{% endif %}</div>` },
};

// The pages Shopify fills in itself.
const PAGER = `{%- if paginate.pages > 1 -%}<nav class="pager" aria-label="Pages">{% if paginate.previous %}<a class="more back" href="{{ paginate.previous.url }}">Previous</a>{% endif %}<span>Page {{ paginate.current_page }} of {{ paginate.pages }}</span>{% if paginate.next %}<a class="more" href="{{ paginate.next.url }}">Next</a>{% endif %}</nav>{%- endif -%}`;
const SEARCH = `<form class="find" action="{{ routes.search_url }}" method="get" role="search"><input type="hidden" name="type" value="product"><input id="shop-search" type="search" name="q" placeholder="Search" aria-label="Search products" value="{{ search.terms | escape }}"></form>`;
const MAIN = {
  collection: [[check('search', 'Show search and sorting', true), number('per_page', 'Products per page', 48, 24)], `<section class="sec t-plain shop"><div class="wrap"><h1>{% if collection.handle == 'all' %}{{ settings.shop_label | default: 'Shop' | escape }}{% else %}{{ collection.title | escape }}{% endif %}</h1>
{%- if collections.size > 1 -%}<nav class="chips" aria-label="Collections"><a class="chip" href="{{ routes.all_products_collection_url }}"{% if collection.handle == 'all' %} aria-current="page"{% endif %}>All</a>{%- for c in collections -%}{%- if c.handle != 'frontpage' and c.handle != 'all' and c.products_count > 0 -%}<a class="chip" href="{{ c.url }}"{% if c.handle == collection.handle %} aria-current="page"{% endif %}>{{ c.title | escape }}</a>{%- endif -%}{%- endfor -%}</nav>{%- endif -%}
{%- if collection.description != blank -%}<div class="lede">{{ collection.description }}</div>{%- endif -%}
{%- if s.search -%}<div class="filters glass">${SEARCH}<select id="shop-sort" aria-label="Sort by">{%- assign sort = collection.sort_by | default: collection.default_sort_by -%}{%- for o in collection.sort_options -%}<option value="{{ o.value }}"{% if o.value == sort %} selected{% endif %}>{{ o.name }}</option>{%- endfor -%}</select></div>{%- endif -%}
{%- paginate collection.products by s.per_page -%}<div id="results">{%- if collection.products.size > 0 -%}<div class="grid">{%- for product in collection.products -%}{% render 'card', product: product %}{%- endfor -%}</div>{%- else -%}<p class="empty">There is nothing here yet.</p>{%- endif -%}</div>${PAGER}{%- endpaginate -%}</div></section>`],
  search: [[], `<section class="sec t-plain shop"><div class="wrap"><h1>Search</h1><div class="filters glass">${SEARCH}</div>
{%- paginate search.results by 24 -%}<div id="results">{%- if search.performed and search.results_count == 0 -%}<p class="empty">Nothing matches. Try another search.</p>{%- endif -%}<div class="grid">{%- for item in search.results -%}{%- if item.object_type == 'product' -%}{% render 'card', product: item %}{%- else -%}<a class="card" href="{{ item.url }}"><span class="name">{{ item.title | escape }}</span></a>{%- endif -%}{%- endfor -%}</div></div>${PAGER}{%- endpaginate -%}</div></section>`],
  product: [[check('related', 'Show more products underneath', true)], `{%- assign now = product.selected_or_first_available_variant -%}
<section class="sec t-plain item"><div class="wrap"><a class="more back" href="{{ routes.all_products_collection_url }}">All products</a><div class="detail">
<div><div class="gallery" id="gallery" tabindex="0" aria-label="Photos">{%- for p in product.images -%}{%- assign eager = 'lazy' -%}{%- if forloop.first -%}{%- assign eager = 'eager' -%}{%- endif -%}<span class="pic">{% render 'pic', picture: p, alt: p.alt, loading: eager %}</span>{%- else -%}<span class="pic"><span class="noimg"></span></span>{%- endfor -%}</div>
{%- if product.images.size > 1 -%}<div class="thumbs">{%- for p in product.images -%}<button type="button" data-photo="{{ forloop.index0 }}" aria-label="Show photo {{ forloop.index }}">{{ p | image_url: width: 160 | image_tag: loading: 'lazy', alt: '' }}</button>{%- endfor -%}</div>{%- endif -%}</div>
<div class="info">{%- for tag in product.tags -%}{%- if tag contains 'badge:' -%}<b class="tag">{{ tag | remove: 'badge:' | escape }}</b>{%- break -%}{%- endif -%}{%- endfor -%}<h1>{{ product.title | escape }}</h1>{% if settings.show_prices %}<p class="price" data-price>{{ now.price | money }}</p>{% endif %}
{%- form 'product', product, id: 'buy', class: 'buy' -%}
{{ form.errors | default_errors }}
{%- if product.has_only_default_variant -%}<input type="hidden" name="id" value="{{ now.id }}">{%- else -%}<label>{{ product.options | join: ' / ' | escape }}<select id="variant" name="id">{%- for v in product.variants -%}<option value="{{ v.id }}"{% if v.id == now.id %} selected{% endif %} data-price="{{ v.price | money | strip_html | escape }}" data-off="{% if v.available %}false{% else %}true{% endif %}" data-photo="{{ v.featured_image.position }}">{{ v.title | escape }}{% unless v.available %} (sold out){% endunless %}</option>{%- endfor -%}</select></label>{%- endif -%}
<button class="btn" data-buy{% unless now.available %} disabled{% endunless %}>{% if now.available %}Add to cart{% else %}Sold out{% endif %}</button>
{%- endform -%}<div class="desc">{{ product.description }}</div></div></div></div>
<div class="buybar glass lens"><span><strong>{{ product.title | escape }}</strong>{% if settings.show_prices %}<span data-price>{{ now.price | money }}</span>{% endif %}</span><button class="btn" form="buy" data-buy{% unless now.available %} disabled{% endunless %}>{% if now.available %}Add to cart{% else %}Sold out{% endif %}</button></div></section>
{%- if s.related -%}{%- assign near = product.collections.first -%}{%- if near == blank or near.products_count < 2 -%}{%- assign near = collections.all -%}{%- endif -%}{%- if near.products_count > 1 -%}<section class="sec t-soft"><div class="wrap"><h2>More from the shop</h2><div class="grid">{%- assign shown = 0 -%}{%- for other in near.products limit: 4 -%}{%- if other.id != product.id and shown < 3 -%}{%- assign shown = shown | plus: 1 -%}{% render 'card', product: other %}{%- endif -%}{%- endfor -%}</div></div></section>{%- endif -%}{%- endif -%}
<script type="application/ld+json">{{ product | structured_data }}<\/script>`],
  cart: [[], `<section class="sec t-plain cart"><div class="wrap narrow"><h1>Your cart</h1>{%- if cart.item_count == 0 -%}<p class="lede">Your cart is empty.</p><p class="cta"><a class="btn" href="{{ routes.all_products_collection_url }}">Continue shopping</a></p>{%- else -%}
<form class="basket info" action="{{ routes.cart_url }}" method="post">{%- for item in cart.items -%}<div class="line"><a class="pic" href="{{ item.url }}">{% render 'pic', picture: item.image, alt: item.product.title %}</a><div><a href="{{ item.url }}"><strong>{{ item.product.title | escape }}</strong></a>{% unless item.product.has_only_default_variant %}<span>{{ item.variant.title | escape }}</span>{% endunless %}<label>Quantity<input type="number" name="updates[]" value="{{ item.quantity }}" min="0" inputmode="numeric"></label><a class="more" href="{{ item.url_to_remove }}">Remove</a></div><span>{{ item.final_line_price | money }}</span></div>{%- endfor -%}
<label>Note for your order<textarea name="note" rows="2">{{ cart.note | escape }}</textarea></label>
<p class="total"><span>Subtotal</span><strong>{{ cart.total_price | money }}</strong></p><p class="note">Shipping, taxes and discount codes are worked out at checkout.</p>
<p class="cta"><button class="btn clear" name="update">Update cart</button><button class="btn" name="checkout">Checkout</button></p></form>{%- endif -%}</div></section>`],
  page: [[check('hide', 'Hide the page name')], `{%- unless s.hide and page.content == blank -%}<section class="sec t-plain pagehead"><div class="wrap {% if page.content == blank %}center{% else %}narrow{% endif %}">{% unless s.hide %}<h1>{{ page.title | escape }}</h1>{% endunless %}{% if page.content != blank %}<div class="desc">{{ page.content }}</div>{% endif %}</div></section>{%- endunless -%}`],
  404: [[], `<section class="sec t-plain"><div class="wrap center"><h1>That page is gone</h1><p class="cta"><a class="btn" href="{{ routes.all_products_collection_url }}">See what’s available</a></p></div></section>`],
  'list-collections': [[], `<section class="sec t-plain"><div class="wrap"><h1>Collections</h1><div class="cats">{%- for c in collections -%}{%- if c.handle != 'frontpage' -%}<a class="cat" href="{{ c.url }}"><span class="pic">{% render 'pic', picture: c.featured_image, alt: c.title %}</span><strong>{{ c.title | escape }}</strong></a>{%- endif -%}{%- endfor -%}</div></div></section>`],
  blog: [[], `<section class="sec t-plain"><div class="wrap"><h1>{{ blog.title | escape }}</h1>{%- paginate blog.articles by 12 -%}<div class="grid">{%- for a in blog.articles -%}<a class="card" href="{{ a.url }}"><span class="pic">{% if a.image %}{% render 'pic', picture: a.image, alt: a.title %}{% else %}<span class="noimg"></span>{% endif %}</span><span class="name">{{ a.title | escape }}</span></a>{%- endfor -%}</div>${PAGER}{%- endpaginate -%}</div></section>`],
  article: [[], `<section class="sec t-plain"><div class="wrap narrow"><h1>{{ article.title | escape }}</h1><p class="lede">{{ article.published_at | date: '%B %-d, %Y' }}</p><div class="desc">{{ article.content }}</div></div></section>`],
};

const CSS = `
body{background:var(--page,#fff)}
#site .shopify-section,#site .find{display:contents}
#site main>.shopify-section:first-child>.sec{padding-top:calc(72px + clamp(36px,6cqi,84px))}
#site main>.shopify-section:first-child>.item{padding-top:92px}
#site button.btn{border:0;cursor:pointer}
#site .btn[disabled]{opacity:.6;cursor:default}
#site :is(.form,.buy,.basket) label{display:grid;gap:6px;font-size:15px;text-align:left}
#site :is(.form,.buy,.basket) :is(input,select,textarea){width:100%;min-height:48px;padding:10px 14px;border:1px solid #8a8a92;border-radius:12px;background:#fff;color:#1d1d1f;font-size:16px;text-shadow:none}
#site .form{display:grid;gap:16px;max-width:520px;margin:32px auto 0}
#site .buy{display:grid;gap:16px}
#site .basket{position:static;display:grid;gap:22px;margin-top:28px}
#site .line{display:grid;grid-template-columns:96px 1fr auto;gap:18px}
#site .line .pic{aspect-ratio:1;border-radius:14px}
#site .line div{display:grid;gap:6px;justify-items:start}
#site .line input{width:92px}
#site .total{display:flex;justify-content:space-between;margin:0;font-size:20px}
#site .pager{display:flex;justify-content:center;align-items:center;gap:24px;margin-top:40px}
#site .desc :is(h1,h2,h3){margin:1.2em 0 .4em;font-size:24px}
#site .desc a{text-decoration:underline}
#site .errors{margin:0;color:#b3141c}
`;

// ---- Theme: this store's choices ----
/** Page names become Shopify's page addresses, so they are worked out once, without clashes. */
const pageHandles = (store) => {
  const used = new Set();
  return new Map(store.pages.map((p) => {
    const base = slug(p.title) || p.id;
    let h = base;
    for (let n = 1; used.has(h); n++) h = `${base}-${n}`;
    used.add(h);
    return [p.id, h];
  }));
};
/** A place on this site as the address it has on Shopify. */
const linkFor = (store, url) => {
  const u = anyLink(url);
  if (!u.startsWith('#')) return u;
  const h = u.slice(1), page = /^page-(.+)$/.exec(h), shop = /^shop(?:-(.+))?$/.exec(h), item = /^item-(.+)$/.exec(h);
  if (page) return `/pages/${pageHandles(store).get(page[1]) ?? page[1]}`;
  if (shop) return `/collections/${shop[1] ?? 'all'}`;
  if (item) return `/products/${item[1]}`;
  return h === 'home' ? '/' : `/#${h}`;
};

/** The parts of the site's script that a theme runs: the glass and the small theme client. */
export const partsOf = (script) => script.slice(script.indexOf('//@module glass\n'), script.indexOf('//@module shopify\n'));
/** css and js are the site's own styles and the three script parts the theme runs. */
export const themeFiles = (store, { css, js }) => {
  const { shop, theme } = store, files = {}, known = new Map(), handles = pageHandles(store);
  // Uploaded pictures travel as theme files; pictures on the web keep their address.
  const fileOf = (src, name) => {
    const u = image(src);
    if (!u || /^https?:/i.test(u)) return u;
    if (known.has(u)) return known.get(u);
    const [, kind, b64, data] = /^data:image\/([\w+]+)[^,]*?(;base64)?,(.*)$/s.exec(u) ?? [];
    if (!kind) return '';
    const file = `${name}-${known.size + 1}.${{ 'svg+xml': 'svg', jpeg: 'jpg' }[kind] ?? kind}`;
    files[`assets/${file}`] = b64 ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) : decodeURIComponent(data);
    known.set(u, file);
    return file;
  };
  const own = (v) => String(v ?? '');

  const settingsOf = (s) => {
    const more = {
      hero: () => {
        const sample = !store.listings.some((l) => isReal(l));
        return { button: own(s.button) || 'Shop', url: linkFor(store, s.url) || '/collections/all', button2: own(s.link), url2: s.link ? safeLink(shop.etsyUrl) : '', image_file: fileOf(s.image, 'hero') || (sample ? fileOf(heroArt(), 'hero') : ''), art: s.art === 'none' ? 'none' : 'show', wide: !image(s.image) && sample };
      },
      spotlight: () => ({ count: Math.min(8, Number(s.count) || 2) }),
      products: () => ({ handle: slug(s.category), count: Math.min(24, Number(s.count) || 6), cols: Number(s.cols) || Number(theme.columns) || 3, button: own(s.button) }),
      media: () => ({ button: own(s.button), url: linkFor(store, s.url), image_file: fileOf(s.image || 'art:5', 'photo'), side: s.side === 'left' ? 'left' : 'right' }),
      text: () => ({ button: own(s.button) || (anyLink(s.url) ? 'Learn more' : ''), url: linkFor(store, s.url) }),
      video: () => {
        const v = videoOf(s.url), yt = /embed\/([\w-]+)/.exec(v?.frame ?? ''), vm = /video\/(\d+)/.exec(v?.frame ?? '');
        return v?.file ? { file: v.file } : yt ? { video: `https://www.youtube.com/watch?v=${yt[1]}` } : vm ? { video: `https://vimeo.com/${vm[1]}` } : {};
      },
      contact: () => ({ form: true }),
      etsy: () => ({ button: own(s.button) }),
    }[s.type]?.() ?? { cols: Math.min(6, Number(s.cols) || Number(theme.columns) || 3) };
    if (['faq', 'collections'].includes(s.type)) delete more.cols;
    return {
      title: own(s.title), ...(s.type === 'faq' ? {} : { text: own(s.text) }), ...more, anchor: s.id,
      tone: ['soft', 'dark', 'accent', 'custom'].includes(s.tone) ? s.tone : 'plain', bg: safeColor(s.bg, '#ffffff'), ink: safeColor(s.ink, '#1d1d1f'),
      back_file: fileOf(s.bgImage, 'background'), back_dim: pct(s.bgDim, 85), back_text: s.bgText === 'dark' ? 'dark' : 'light',
      align: ['left', 'center'].includes(s.align) ? s.align : 'auto', space: ['none', 'tight', 'roomy'].includes(s.space) ? s.space : 'normal', full: Boolean(s.full),
    };
  };
  const blocksOf = (s) => {
    if (s.type === 'faq') return own(s.text).split(/\n\s*\n/).filter((q) => q.trim()).map((q) => { const [title, ...rest] = q.trim().split('\n'); return { title, text: rest.join('\n') }; });
    if (s.type === 'columns') return s.items.map((x) => ({ image_file: fileOf(x.image, 'photo'), title: own(x.title), text: own(x.text), url: linkFor(store, x.url), label: own(x.label) }));
    if (s.type === 'gallery') return s.items.filter((x) => image(x.image)).map((x) => ({ image_file: fileOf(x.image, 'photo'), text: own(x.text) }));
    if (s.type === 'quotes') return s.items.filter((x) => x.text).map((x) => ({ text: own(x.text), title: own(x.title) }));
    return [];
  };
  const template = (list, first) => {
    const sections = { ...first }, order = Object.keys(sections);
    for (const s of list.filter((x) => SECTIONS[x.type])) {
      const blocks = blocksOf(s);
      sections[s.id] = { type: s.type, ...(s.on ? {} : { disabled: true }), settings: settingsOf(s), ...(blocks.length ? { blocks: Object.fromEntries(blocks.map((b, i) => [`item-${i + 1}`, { type: 'item', settings: b }])), block_order: blocks.map((_, i) => `item-${i + 1}`) } : {}) };
      order.push(s.id);
    }
    return json({ sections, order });
  };
  const main = (type, settings = {}) => ({ main: { type: `main-${type}`, settings } });

  const nav = `<a href="{{ routes.all_products_collection_url }}">{{ settings.shop_label | default: 'Shop' | escape }}</a>${store.sections.filter((x) => x.on && x.nav).map((x) => `<a href="{{ routes.root_url }}#${x.id}">${liq(x.nav)}</a>`).join('')}${store.pages.filter((p) => p.nav).map((p) => `{% if pages['${handles.get(p.id)}'].title != blank %}<a href="{{ pages['${handles.get(p.id)}'].url }}">${liq(p.title)}</a>{% endif %}`).join('')}${store.menu.filter((m) => m.label && anyLink(m.url)).map((m) => `<a href="${liq(linkFor(store, m.url))}">${liq(m.label)}</a>`).join('')}`;
  const vars = themeStyle(store).split(';').filter((v) => !/^--(bg|soft|ink|accent|on-accent|dim|wall-ink|wall-shade|r):/.test(v)).join(';');
  
  for (const [name, body] of Object.entries(SNIPPETS)) files[`snippets/${name}.liquid`] = body;
  files['snippets/nav.liquid'] = `{%- comment -%} A menu chosen under Theme settings replaces these links. Pages show up once they exist in Shopify. {%- endcomment -%}
{%- if settings.menu != blank -%}{%- for l in settings.menu.links -%}<a href="{{ l.url }}"{% if l.active %} aria-current="page"{% endif %}>{{ l.title | escape }}</a>{%- endfor -%}{%- else -%}${nav}{%- endif -%}
`;
  files['snippets/vars.liquid'] = `{%- liquid
  assign white = settings.accent | color_contrast: '#ffffff'
  assign on_accent = '#000000'
  if white >= 4.58
    assign on_accent = '#ffffff'
  endif
-%}
--bg:{{ settings.background }};--soft:{{ settings.surface }};--ink:{{ settings.text }};--accent:{{ settings.accent }};--on-accent:{{ on_accent }};--r:{{ settings.radius }}px;--dim:{{ settings.dim | divided_by: 100.0 }};{% if settings.wall_text == 'dark' %}--wall-ink:#1d1d1f;--wall-shade:#ffffff{% else %}--wall-ink:#ffffff;--wall-shade:#000000{% endif %};${vars}`;

  const headOf = (more = '') => `<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{ page_title | default: shop.name | escape }}</title>
${more}<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${esc(fontHref(store))}">
{{ 'theme.css' | asset_url | stylesheet_tag }}
{{ content_for_header }}`;
  const root = `<div id="site" class="${siteClass(store)}" data-glass="${Math.round(glassOf(store) * 100)}" data-bend="{{ settings.bend }}" data-rainbow="{{ settings.rainbow }}" style="{% render 'vars' %}">
{%- if settings.wallpaper != blank or settings.wallpaper_file != blank -%}<div class="wall">{% render 'pic', picture: settings.wallpaper, file: settings.wallpaper_file, alt: '', loading: 'eager' %}</div>{%- endif -%}`;
  files['layout/theme.liquid'] = `<!doctype html>
<html lang="{{ request.locale.iso_code }}"><head>
${headOf(`{% if page_description %}<meta name="description" content="{{ page_description | escape }}">{% endif %}
<link rel="canonical" href="{{ canonical_url }}">
<meta property="og:title" content="{{ page_title | default: shop.name | escape }}"><meta property="og:url" content="{{ canonical_url }}"><meta property="og:site_name" content="{{ shop.name | escape }}">
{% if page_image %}<meta property="og:image" content="https:{{ page_image | image_url: width: 1200 }}">{% endif %}
{% if settings.icon != blank %}<link rel="icon" href="{{ settings.icon | image_url: width: 64 }}">{% elsif settings.icon_file != blank %}<link rel="icon" href="{{ settings.icon_file | asset_url }}">{% endif %}
`)}
</head><body>
${root}
{% if settings.announcement != blank %}<p class="announce">{% if settings.announcement_url != blank %}<a href="{{ settings.announcement_url | escape }}">{{ settings.announcement | escape }}</a>{% else %}{{ settings.announcement | escape }}{% endif %}</p>{% endif %}
<header><div class="bar glass lens"><a class="brand" href="{{ routes.root_url }}">{% if settings.logo != blank or settings.logo_file != blank %}{% render 'pic', picture: settings.logo, file: settings.logo_file, alt: shop.name, loading: 'eager' %}{% else %}{{ shop.name | escape }}{% endif %}</a><nav aria-label="Main">{% render 'nav' %}<a href="{{ routes.cart_url }}">Cart{% if cart.item_count > 0 %} ({{ cart.item_count }}){% endif %}</a></nav></div></header>
<main>{{ content_for_layout }}</main>
<footer><div class="wrap"><div><strong>{{ shop.name | escape }}</strong>{% if settings.footer != blank %}<p>{{ settings.footer | escape | newline_to_br }}</p>{% endif %}</div><nav aria-label="Footer">{% render 'nav' %}{% for p in shop.policies %}<a href="{{ p.url }}">{{ p.title | escape }}</a>{% endfor %}${social('')}{% if settings.email != blank %}<a href="mailto:{{ settings.email | escape }}">{{ settings.email | escape }}</a>{% endif %}</nav>
<small>{{ settings.credit | default: shop.name | escape }} &copy; {{ 'now' | date: '%Y' }}. {{ powered_by_link }}</small></div></footer>
</div><div id="lenses" aria-hidden="true"></div>
<script src="{{ 'theme.js' | asset_url }}" defer><\/script>
</body></html>
`;
  // Shown while the store is still private.
  files['layout/password.liquid'] = `<!doctype html>
<html lang="{{ request.locale.iso_code }}"><head>
${headOf()}
</head><body>${root}<main>{{ content_for_layout }}</main></div><div id="lenses" aria-hidden="true"></div>
<script src="{{ 'theme.js' | asset_url }}" defer><\/script></body></html>
`;
  files['templates/password.liquid'] = `{% layout 'password' %}<section class="sec t-plain"><div class="wrap center"><h1>{{ shop.name | escape }}</h1><p class="lede">{{ shop.password_message | default: 'Opening soon.' }}</p>
{%- form 'storefront_password', class: 'form' -%}{{ form.errors | default_errors }}<label>Store password<input type="password" name="password" autocomplete="current-password" required></label><button class="btn">Enter</button>{%- endform -%}</div></section>
`;
  files['templates/gift_card.liquid'] = `{% layout 'password' %}<section class="sec t-plain"><div class="wrap center"><h1>{{ gift_card.initial_value | money }} gift card</h1><p class="lede">{{ shop.name | escape }}</p><p class="price">{{ gift_card.code | format_code }}</p>{% if gift_card.enabled == false or gift_card.expired %}<p>This gift card can no longer be used.</p>{% else %}<p>{{ gift_card.balance | money }} left. Enter the code at checkout.</p>{% endif %}<p class="cta"><a class="btn" href="{{ shop.url }}">Visit the shop</a></p></div></section>
`;

  const common = (x) => [text('title', 'Heading'), text('text', 'Text', 'textarea'), ...x];
  for (const [type, d] of Object.entries(SECTIONS)) {
    const fields = type === 'faq' ? [text('title', 'Heading')] : common(d.settings);
    files[`sections/${type}.liquid`] = `{%- assign s = section.settings -%}
<section {% render 'sec', s: s, type: '${type}', id: section.id %}>{% render 'backdrop', s: s %}
${d.body}
</section>

{% schema %}
${json({ name: d.name, settings: [...(d.note ? [{ type: 'paragraph', content: d.note }] : []), ...fields, ...LOOK], ...(d.block ? { blocks: [{ type: 'item', name: d.block[0], settings: d.block[1] }] } : {}), presets: [{ name: d.name, ...(d.block ? { blocks: [{ type: 'item' }, { type: 'item' }] } : {}) }] })}{% endschema %}
`;
  }
  for (const [type, [settings, body]] of Object.entries(MAIN)) {
    files[`sections/main-${type}.liquid`] = `{%- assign s = section.settings -%}
${body}

{% schema %}
${json({ name: `Main ${type}`.slice(0, 25), settings })}{% endschema %}
`;
    files[`templates/${type}.json`] = template([], main(type));
  }
  files['templates/collection.json'] = template([], main('collection', { search: shop.showSearch !== false, per_page: 24 }));
  files['templates/product.json'] = template([], main('product', { related: shop.showRelated !== false }));
  files['templates/index.json'] = template(store.sections);
  for (const p of store.pages) files[`templates/page.${handles.get(p.id)}.json`] = template(p.sections, main('page', { hide: Boolean(p.hideTitle) }));

  const group = (name, settings) => ({ name, settings });
  files['config/settings_schema.json'] = json([
    { name: 'theme_info', theme_name: (slug(shop.name).slice(0, 20).replace(/-/g, ' ') || 'storefront').replace(/^./, (c) => c.toUpperCase()), theme_version: '1.0.0', theme_author: 'Website Builder', theme_documentation_url: 'https://help.shopify.com/manual/online-store/themes', theme_support_url: 'https://help.shopify.com/' },
    group('Colors', [color('background', 'Background', '#ffffff'), color('surface', 'Tiles', '#f4f4f6'), color('text', 'Text', '#1d1d1f'), color('accent', 'Buttons', '#0a5cff')]),
    group('Shop background', [...photo('wallpaper', 'Picture behind the whole site'), range('dim', 'Fade the picture', 85, 40), choice('wall_text', 'Text over the picture', [['light', 'Light'], ['dark', 'Dark']])]),
    group('Glass and corners', [range('bend', 'Light bending', 100, 70), range('rainbow', 'Rainbow edges', 100, 40), { type: 'range', id: 'radius', label: 'Corner roundness', min: 0, max: 48, step: 1, unit: 'px', default: 26 }]),
    group('Menu, top and bottom', [...photo('logo', 'Logo'), ...photo('icon', 'Browser tab icon'), text('menu', 'Menu (replaces the built-in links)', 'link_list'), text('shop_label', 'Name of the shop link'), text('announcement', 'Announcement (blank for none)'), text('announcement_url', 'Announcement link'), text('footer', 'Footer text', 'textarea'), text('credit', 'Name in the copyright line')]),
    group('Shop', [check('show_prices', 'Show prices', true)]),
    group('Contact and social', [text('email', 'Email'), ...SOCIAL.map(([k, n]) => text(k, `${n} link`))]),
  ]);
  files['config/settings_data.json'] = json({ current: {
    background: safeColor(theme.background, '#ffffff'), surface: safeColor(theme.surface, '#f4f4f6'), text: safeColor(theme.text, '#1d1d1f'), accent: safeColor(theme.accent, '#0a5cff'),
    wallpaper_file: fileOf(theme.wallpaper, 'wallpaper'), dim: pct(theme.dim, 85), wall_text: theme.wallText === 'dark' ? 'dark' : 'light',
    bend: pct(theme.bend), rainbow: pct(theme.rainbow), radius: Math.round(Math.min(48, Math.max(0, Number(theme.radius) || 0))),
    logo_file: fileOf(shop.logo, 'logo'), icon_file: fileOf(shop.icon, 'icon'), shop_label: own(shop.shopLabel), announcement: own(shop.announcement), announcement_url: linkFor(store, shop.announceUrl),
    footer: own(shop.footer), credit: own(shop.credit).replace(/^©\s*\d*\s*/, ''), show_prices: shop.showPrices !== false, email: own(shop.email),
    instagram: safeLink(shop.instagram), facebook: safeLink(shop.facebook), tiktok: safeLink(shop.tiktok), etsy: safeLink(shop.etsyUrl),
  } });
  files['locales/en.default.json'] = json({ general: { shop: 'Shop' } });
  // The site's styles without the ones for these settings panels.
  files['assets/theme.css'] = css.split('\n').filter((l) => !/^(#editor|\.editing|\.phone|@media\(max-width:820px\))/.test(l)).join('\n').replace(/#editor[^{}]*\{[^{}]*\}/g, '') + CSS + customCss(store);
  files['assets/theme.js'] = `(() => {\n${js}\nshopClient();\n})();\n`;
  return files;
};

// ---- Launch checks ----
const STARTERS = [/Tell people who you are/, /Say something about it here/, /Write (your|the) /, /^Your next question$/m, /^Point \d$/m];
const wordsOf = (store) => [store.shop.description, store.shop.footer, store.shop.announcement, ...allSections(store).flat().filter((s) => s.on).flatMap((s) => [s.title, s.text, ...s.items.flatMap((x) => [x.title, x.text])])].filter(Boolean);
/** What is still missing, as { ok, must, text, step }. step is where the builder fixes it. */
export const launchChecks = (store) => {
  const real = visible(store).filter(isReal), words = wordsOf(store), uploaded = real.filter((l) => webPhotos(l).length < l.images.length);
  const n = (list, one, many) => `${list.length} ${list.length === 1 ? one : many}`;
  const out = [];
  const add = (ok, must, good, bad, step) => out.push({ ok, must, text: ok ? good : bad, step });
  add(real.length > 0, true, `${n(real, 'product', 'products')} ready to sell`, 'Import your Etsy listings. Only samples are in the shop.', 'products');
  if (real.length) {
    const free = real.filter((l) => !(l.price > 0)), bare = real.filter((l) => !l.images.length), blind = real.filter((l) => l.hasOptions && !l.options?.length);
    add(!free.length, true, 'Every product has a price', `${n(free, 'product has', 'products have')} no price`, 'products');
    add(!bare.length, false, 'Every product has a photo', `${n(bare, 'product has', 'products have')} no photo`, 'products');
    if (blind.length) add(false, true, '', `${n(blind, 'product is', 'products are')} missing size or color choices. Import your Etsy file again to add them.`, 'products');
    if (uploaded.length) add(false, false, '', `${n(uploaded, 'product has photos', 'products have photos')} you uploaded here. The product file cannot carry those, so add them again in Shopify.`, 'products');
  }
  add(!words.some((w) => STARTERS.some((r) => r.test(w))), true, 'No starter text left', 'Some starter text is still on your site. Replace it or turn that section off.', 'pages');
  add(!words.some((w) => /check ?out on etsy/i.test(w)), true, 'Your text matches Shopify checkout', 'Your text says people check out on Etsy. On Shopify they check out with you.', 'wording');
  add(Boolean(store.shop.email), false, 'Contact email is set', 'Add an email so customers can reach you', 'contact');
  add(Boolean(store.shop.description), false, 'Google description is set', 'Write a description for Google', 'google');
  const long = [store.sections, ...store.pages.map((p) => p.sections)].some((l) => l.length > 24);
  if (long) add(false, true, '', 'One page has more than 24 sections, the most Shopify takes. Delete some.', 'home');
  return out;
};
/** Starter sentences that promise Etsy's checkout, in words that are true on Shopify. */
export const shopifyWording = (store) => {
  const fix = (t) => String(t ?? '').replace(/,? (?:with|then) check ?out on Etsy\./gi, '.').replace(/ ?You check ?out on Etsy\./gi, ' Add it to your cart, then check out.')
    .replace(/,? then check out on Etsy\b/gi, '');
  store.shop.description = fix(store.shop.description);
  for (const s of allSections(store).flat()) { s.text = fix(s.text); for (const x of s.items) x.text = fix(x.text); }
};
/** The products and pages to make in Shopify by hand. */
export const pagesToMake = (store) => { const h = pageHandles(store); return store.pages.map((p) => ({ title: p.title, template: h.get(p.id) })); };
