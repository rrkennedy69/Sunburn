// The settings panel's screens, as HTML strings. app.js owns the state and the actions.
import { esc, categories } from './store.js';
import { FONTS, RATIOS, SORTS, image } from './render.js';
import { builderStep, stepOf, STEPS } from './builder.js';

export const PALETTES = {
  Studio: ['#ffffff', '#f4f4f6', '#1d1d1f', '#0a5cff'],
  Walnut: ['#fffaf3', '#f1e6d8', '#2b1a10', '#b04a16'],
  Graphite: ['#111113', '#1e1e21', '#f5f5f7', '#ff6a2b'],
  Poster: ['#ffcf33', '#ffdf73', '#17140a', '#1b3dff'],
  Blush: ['#fff5f8', '#fbdce7', '#34101f', '#d11f5b'],
  Forest: ['#f7faf6', '#dfeadf', '#10291d', '#0e7a4f'],
};
export const TYPES = {
  hero: 'Hero', spotlight: 'Featured tiles', products: 'Listing grid', collections: 'Collections',
  media: 'Photo and text', text: 'Text', columns: 'Columns', gallery: 'Photo gallery', video: 'Video',
  quotes: 'Customer quotes', faq: 'Questions', contact: 'Contact', etsy: 'Etsy link',
};
export const ITEM_FIELDS = {
  columns: [['image', 'Photo', 'image'], ['title', 'Heading'], ['text', 'Text', 'area'], ['url', 'Link', 'text', 'places'], ['label', 'Link text']],
  gallery: [['image', 'Photo', 'image'], ['text', 'Caption']],
  quotes: [['text', 'What they said', 'area'], ['title', 'Who said it']],
};
const ITEM_NAMES = { columns: 'column', gallery: 'photo', quotes: 'quote' };
const COUNT = [1, 2, 3, 4, 6, 8, 9, 12, 16, 24].map((n) => [n, n]);
const COLS = ['cols', 'Per row', 'select', [['', 'Automatic'], ...[1, 2, 3, 4, 5].map((n) => [n, n])]];
const SECTION_FIELDS = {
  hero: [['button', 'Button text'], ['url', 'Button link (blank for the shop)', 'text', 'places'], ['link', 'Etsy button text'], ['art', 'Picture', 'select', [['', 'Show below the text'], ['none', 'No picture']]], ['image', 'Photo', 'image']],
  spotlight: [['count', 'How many', 'select', COUNT.slice(0, 5)]],
  collections: [],
  products: [['count', 'How many', 'select', COUNT], COLS, ['category', 'Collection', 'cat'], ['button', 'Link text']],
  media: [['image', 'Photo', 'image'], ['side', 'Photo side', 'select', [['right', 'Right'], ['left', 'Left']]], ['button', 'Button text'], ['url', 'Button link', 'text', 'places']],
  text: [['button', 'Button text'], ['url', 'Button link', 'text', 'places']],
  columns: [COLS], gallery: [COLS], quotes: [COLS],
  video: [['url', 'YouTube, Vimeo or .mp4 link']],
  faq: [], contact: [],
  etsy: [['button', 'Button text']],
};
const PAGE_KINDS = { blank: 'Blank', about: 'About', questions: 'Questions', contact: 'Contact', policies: 'Policies' };

// Name, description. The order is the order of the settings menu.
export const SCREENS = {
  builder: ['Website Builder', 'Step by step, from your shop name to Shopify'],
  pages: ['Pages and sections', 'Add, move and edit what each page shows'],
  listings: ['Listings', 'Import from Etsy, photos, badges, collections'],
  colors: ['Colors and background', 'Palettes and the shop background picture'],
  type: ['Fonts and text', 'Typefaces, sizes and weight'],
  layout: ['Layout and glass', 'Light bending, clarity, menu bar, spacing'],
  menu: ['Menu and footer', 'Links, announcement bar, footer text'],
  shop: ['Shop details', 'Name, logo, Etsy and social links'],
  options: ['Shop page options', 'Prices, search, sorting, photo shape'],
  search: ['Search and sharing', 'Google title, description, browser icon'],
  css: ['Custom CSS', 'Your own style rules'],
  publish: ['Publish and backup', 'Download the site or save your work'],
  account: ['Account', 'Change your login or log out'],
};

/** c: { store, original, opened, page (index, -1 is home), query }. */
export const screen = (name, c) => {
  const { store, original, opened } = c;
  const at = (path) => path.split('.').reduce((o, k) => o?.[k], store);
  const btn = (act, label, arg = '', off = false, cls = '') => `<button type="button"${cls ? ` class="${cls}"` : ''} data-act="${act}" data-arg="${esc(arg)}"${off ? ' disabled' : ''}>${label}</button>`;
  const options = (list, v) => list.map(([o, t]) => `<option value="${esc(o)}"${String(v ?? '') === String(o) ? ' selected' : ''}>${esc(t)}</option>`).join('');

  const field = (path, label, kind = 'text', opts, hint) => {
    const id = `f-${path.replace(/\./g, '-')}`, v = at(path), a = `id="${id}" data-path="${path}"${hint ? ` aria-describedby="${id}-hint"` : ''}`;
    if (kind === 'check') return `<label class="check"><input type="checkbox" ${a}${v ? ' checked' : ''}> ${label}</label>`;
    if (kind === 'image') return `<div class="f"><span>${label}</span><div class="upload">${image(v) ? `<img src="${esc(image(v))}" alt="">` : ''}<label class="b">Upload<input type="file" accept="image/*" data-image="${path}" hidden></label>${v ? btn('clear', 'Remove', path) : ''}</div>${hint ? `<small>${hint}</small>` : ''}</div>`;
    const input = {
      area: () => `<textarea ${a} rows="${opts ?? 3}">${esc(v)}</textarea>`,
      select: () => `<select ${a}>${options(opts, v)}</select>`,
      cat: () => `<select ${a}>${options([['', 'All listings'], ...categories(store).map((x) => [x, x])], v)}</select>`,
      range: () => `<input type="range" ${a} min="${opts[0]}" max="${opts[1]}" step="${opts[2]}" value="${esc(v)}">`,
      color: () => `<input type="color" ${a} value="${esc(v)}">`,
      number: () => `<input type="number" ${a} min="0" step="${opts ?? 1}" value="${esc(v)}">`,
      text: () => `<input type="text" ${a} value="${esc(v)}"${opts ? ` list="${opts}"` : ''}>`,
    }[kind]();
    return `<div class="f"><label for="${id}">${label}</label>${input}${hint ? `<small id="${id}-hint">${hint}</small>` : ''}</div>`;
  };
  const places = () => `<datalist id="places"><option value="#shop">Shop</option><option value="#home">Home page</option>${store.pages.map((p) => `<option value="#page-${esc(p.id)}">${esc(p.title)}</option>`).join('')}${categories(store).map((x) => `<option value="#shop-${esc(x.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">${esc(x)}</option>`).join('')}</datalist>`;
  const fonts = Object.entries(FONTS).map(([k, f]) => [k, f[0]]);

  const section = (s, i, list, base) => {
    const p = `${base}.${i}`, k = `s:${s.id}`, open = opened.has(k);
    const names = ITEM_NAMES[s.type];
    return `<details data-key="${esc(k)}"${open ? ' open' : ''}><summary><span>${esc(s.title || TYPES[s.type])}</span><small>${TYPES[s.type]}${s.on ? '' : ', off'}</small></summary>${open ? `
      <div class="row">${btn('up', 'Up', i, !i)}${btn('down', 'Down', i, i === list.length - 1)}${btn('copy', 'Duplicate', i)}${btn('drop', 'Delete', i)}</div>
      ${field(`${p}.on`, 'Show this section', 'check')}${field(`${p}.title`, 'Heading')}${field(`${p}.text`, s.type === 'faq' ? 'Questions: question on one line, answer below, blank line between' : 'Text', 'area', s.type === 'faq' ? 9 : 3)}
      ${SECTION_FIELDS[s.type].map(([f, l, kind, o]) => field(`${p}.${f}`, l, kind, o)).join('')}
      ${names ? `${s.items.map((x, n) => `<fieldset><legend>${names[0].toUpperCase()}${names.slice(1)} ${n + 1}</legend>${ITEM_FIELDS[s.type].map(([f, l, kind, o]) => field(`${p}.items.${n}.${f}`, l, kind, o)).join('')}<div class="row">${btn('itemup', 'Earlier', `${i}.${n}`, !n)}${btn('itemdrop', 'Delete', `${i}.${n}`)}</div></fieldset>`).join('')}${btn('itemadd', `Add a ${names}`, i)}` : ''}
      <h4>Look</h4>${field(`${p}.tone`, 'Background', 'select', [['plain', 'Page'], ['soft', 'Tile'], ['dark', 'Inverted'], ['accent', 'Button color'], ['custom', 'My own colors']])}
      ${s.tone === 'custom' ? `<div class="swatches">${field(`${p}.bg`, 'Background', 'color')}${field(`${p}.ink`, 'Text', 'color')}</div>` : ''}
      ${field(`${p}.bgImage`, 'Background photo', 'image')}${s.bgImage ? `${field(`${p}.bgDim`, 'Fade the photo', 'range', [0, 0.85, 0.05])}${field(`${p}.bgText`, 'Text over the photo', 'select', [['light', 'Light'], ['dark', 'Dark']])}` : ''}
      ${field(`${p}.align`, 'Alignment', 'select', [['', 'Automatic'], ['left', 'Left'], ['center', 'Center']])}${field(`${p}.space`, 'Space above and below', 'select', [['', 'Normal'], ['none', 'None'], ['tight', 'Small'], ['roomy', 'Large']])}${field(`${p}.full`, 'Fill the whole screen', 'check')}
      ${base === 'sections' ? field(`${p}.nav`, 'Menu link text (blank for none)') : ''}` : ''}</details>`;
  };

  const listing = (l, i) => {
    const p = `listings.${i}`, k = `l:${l.id}`, open = opened.has(k);
    return `<details data-key="${esc(k)}"${open ? ' open' : ''}><summary><span>${esc(l.title || 'Untitled')}</span><small>${[l.hidden && 'hidden', l.featured && 'featured'].filter(Boolean).join(', ')}</small></summary>${open ? `
      ${field(`${p}.featured`, 'Feature on the home page', 'check')}${field(`${p}.hidden`, 'Hide from the site', 'check')}
      ${field(`${p}.title`, 'Title')}${field(`${p}.badge`, 'Badge on the photo, such as New')}${field(`${p}.price`, 'Price', 'number', 0.01)}${field(`${p}.currency`, 'Currency code')}${field(`${p}.quantity`, 'In stock', 'number')}${field(`${p}.category`, 'Collection', 'text', 'cats')}${field(`${p}.description`, 'Description', 'area', 6)}
      ${field(`${p}.url`, 'Etsy listing link')}${field(`${p}.buyUrl`, 'Own checkout link (replaces Etsy, for example a Stripe payment link)')}
      <div class="f"><span>Photos (the first one is the cover)</span><div class="photos">${l.images.map((u, n) => `<div><img src="${esc(image(u))}" alt="Photo ${n + 1}">${n ? btn('cover', 'Cover', `${i}.${n}`) : ''}${btn('unphoto', 'Remove', `${i}.${n}`)}</div>`).join('')}</div><label class="b">Add photo<input type="file" accept="image/*" data-image="${p}.images.${l.images.length}" hidden></label></div>
      <div class="row">${btn('lup', 'Up', i, !i)}${btn('ldown', 'Down', i, i === store.listings.length - 1)}${btn('ldrop', 'Delete', i)}</div>` : ''}</details>`;
  };
  const matches = () => store.listings.map((l, i) => [l, i]).filter(([l]) => `${l.title} ${l.category}`.toLowerCase().includes(c.query.trim().toLowerCase()));

  return {
    builder: () => builderStep({ ...c, types: TYPES }, { field, btn }),

    home: () => `<button type="button" class="start" data-act="builder"><b>Website Builder</b><span>${stepOf(store) ? `Continue with step ${stepOf(store) + 1}: ${STEPS[stepOf(store)][1]}` : 'Set up your whole site step by step, then launch on Shopify'}</span></button><p>Tap any heading or text on your website to edit it right there.</p><nav class="menu" aria-label="Settings">${Object.entries(SCREENS).filter(([k]) => k !== 'builder').map(([k, [n, d]]) => `<button type="button" data-act="tab" data-arg="${k}"><span>${n}</span><small>${d}</small></button>`).join('')}</nav>`,

    pages: () => {
      const page = store.pages[c.page], list = page ? page.sections : store.sections, base = page ? `pages.${c.page}.sections` : 'sections';
      return `${places()}<div class="chipset">${btn('page', 'Home', -1, false, page ? '' : 'on')}${store.pages.map((p, i) => btn('page', esc(p.title || 'Untitled'), i, false, i === c.page ? 'on' : '')).join('')}</div>
      ${page ? `${field(`pages.${c.page}.title`, 'Page name')}${field(`pages.${c.page}.nav`, 'Show in the menu', 'check')}${field(`pages.${c.page}.hideTitle`, 'Hide the name at the top of the page', 'check')}<div class="row">${btn('pageup', 'Move earlier', '', !c.page)}${btn('pagedrop', 'Delete page')}</div>` : ''}
      <h3>Sections</h3>${list.map((s, i) => section(s, i, list, base)).join('') || '<p>This page is empty. Add a section below.</p>'}
      <h3>Add a section</h3><div class="row">${Object.entries(TYPES).map(([t, n]) => btn('add', n, t)).join('')}</div>
      <h3>Add a page</h3><div class="row">${Object.entries(PAGE_KINDS).map(([k, n]) => btn('addpage', n, k)).join('')}</div>`;
    },

    listings: () => `<h3>Import from Etsy</h3><p>In Etsy, open Shop Manager, Settings, Options, Download Data, and download your listings as a CSV. Then choose that file here. Importing again updates prices and photos and keeps your choices.</p>
      <label class="b main">Choose Etsy CSV<input type="file" accept=".csv,text/csv" data-csv hidden></label>
      <h3>${store.listings.length} listings</h3><datalist id="cats">${categories(store).map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
      <div class="f"><label for="list-search">Find listings</label><input type="text" id="list-search" value="${esc(c.query)}"></div>
      <div id="list">${screen('list', c)}</div>`,
    list: () => {
      const found = matches();
      return `<details data-key="bulk"${opened.has('bulk') ? ' open' : ''}><summary><span>Change ${found.length === store.listings.length ? 'all' : 'these'} ${found.length} at once</span></summary>
      <div class="f"><label for="bulk-cat">Move to collection</label><input type="text" id="bulk-cat" list="cats"></div>
      <div class="row">${btn('bulk', 'Set collection', 'category')}${btn('bulk', 'Feature', 'feature')}${btn('bulk', 'Stop featuring', 'unfeature')}${btn('bulk', 'Hide', 'hide')}${btn('bulk', 'Show', 'show')}</div></details>
      <div class="row pad">${btn('new', 'Add a listing')}</div>${found.map(([l, i]) => listing(l, i)).join('') || '<p>No listings match.</p>'}`;
    },

    colors: () => `<h3>Palettes</h3><div class="palettes">${[...Object.entries(PALETTES), ...store.palettes.map((p, i) => [`Mine ${i + 1}`, p])].map(([n, x]) => btn('palette', `<i style="background:linear-gradient(90deg,${esc(x[0])} 0 34%,${esc(x[2])} 34% 67%,${esc(x[3])} 67%)"></i>${n}`, n)).join('')}</div>
      <div class="swatches">${field('theme.background', 'Background', 'color')}${field('theme.surface', 'Tiles', 'color')}${field('theme.text', 'Text', 'color')}${field('theme.accent', 'Buttons', 'color')}</div>
      <div class="row">${btn('savepalette', 'Save as my palette')}${store.palettes.length ? btn('droppalette', 'Delete last saved') : ''}</div>
      <h3>Shop background</h3>${field('theme.wallpaper', 'Picture behind the whole site', 'image')}${original.theme.wallpaper && store.theme.wallpaper !== original.theme.wallpaper ? btn('wall', 'Use the original picture') : ''}
      ${store.theme.wallpaper ? `${field('theme.dim', 'Fade the picture', 'range', [0, 0.85, 0.05])}${field('theme.wallText', 'Text over the picture', 'select', [['light', 'Light'], ['dark', 'Dark']])}` : ''}`,

    type: () => `${field('theme.font', 'Main font', 'select', fonts)}${field('theme.headingFont', 'Heading font', 'select', [['', 'Same as main font'], ...fonts])}
      ${field('theme.headings', 'Heading size', 'range', [0.7, 1.4, 0.05])}${field('theme.weight', 'Heading weight', 'select', [[400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold']])}${field('theme.textSize', 'Text size', 'range', [14, 22, 1])}`,

    layout: () => `${field('theme.header', 'Menu bar', 'select', [['float', 'Floating glass'], ['bar', 'Full-width glass'], ['still', 'Floating, scrolls away']])}${field('theme.glass', 'Glass: clear to frosted', 'range', [0.02, 0.95, 0.01])}${field('theme.bend', 'Light bending', 'range', [0, 1, 0.05])}${field('theme.rainbow', 'Rainbow edges', 'range', [0, 1, 0.05])}${field('theme.shine', 'Moving highlight on the glass', 'check')}
      ${field('theme.width', 'Page width', 'range', [800, 1800, 20])}${field('theme.space', 'Space between sections', 'range', [0.3, 2, 0.05])}${field('theme.radius', 'Corner roundness', 'range', [0, 48, 1])}${field('theme.buttons', 'Button shape', 'select', [['pill', 'Rounded'], ['square', 'Square']])}
      ${field('theme.columns', 'Listings per row', 'select', [2, 3, 4, 5].map((n) => [n, n]))}${field('theme.card', 'Listing cards', 'select', [['auto', 'Automatic'], ['panel', 'On a panel'], ['bare', 'No panel']])}`,

    menu: () => `${places()}<h3>Menu</h3><p>The shop comes first, then sections and pages you chose to show in the menu. Add other links here.</p>${field('shop.shopLabel', 'Name of the shop link')}
      ${store.menu.map((m, i) => `<fieldset><legend>Link ${i + 1}</legend>${field(`menu.${i}.label`, 'Text')}${field(`menu.${i}.url`, 'Goes to', 'text', 'places')}<div class="row">${btn('menuup', 'Earlier', i, !i)}${btn('menudrop', 'Delete', i)}</div></fieldset>`).join('')}${btn('menuadd', 'Add a link')}
      <h3>Announcement bar</h3>${field('shop.announcement', 'Text (blank for none)')}${field('shop.announceUrl', 'Goes to', 'text', 'places')}
      <h3>Footer</h3>${field('shop.footer', 'Footer text', 'area')}${field('shop.credit', 'Copyright line (blank for automatic)')}`,

    shop: () => `${field('shop.name', 'Shop name')}${field('shop.logo', 'Logo', 'image')}<h3>Links</h3>${field('shop.etsyUrl', 'Etsy shop link')}${field('shop.buyLabel', 'Buy button text')}${field('shop.email', 'Email')}${field('shop.instagram', 'Instagram link')}${field('shop.facebook', 'Facebook link')}${field('shop.tiktok', 'TikTok link')}`,

    options: () => `${field('shop.showPrices', 'Show prices', 'check')}${field('shop.showSearch', 'Show search and sorting', 'check')}${field('shop.showRelated', 'Show more listings under each listing', 'check')}${field('shop.hideSold', 'Hide sold-out listings', 'check')}
      ${field('shop.sort', 'Listing order', 'select', Object.entries(SORTS))}${field('shop.ratio', 'Listing photo shape', 'select', Object.entries(RATIOS))}`,

    search: () => `<p>These appear in Google results, browser tabs and shared links after you publish.</p>${field('shop.seoTitle', 'Title (blank for the shop name)')}${field('shop.description', 'Description', 'area')}${field('shop.shareImage', 'Link to a picture for shared posts')}${field('shop.icon', 'Browser tab icon', 'image')}`,

    css: () => `<p>For anyone who knows CSS. Rules apply to the website and not to these settings. For example: .card .name { text-transform: uppercase }</p>${field('theme.css', 'CSS', 'area', 16)}`,

    publish: () => `${store.listings.some((l) => l.source === 'sample' && !l.hidden) ? '<p class="warn">Your shop still shows sample listings. Import yours before you publish.</p>' : ''}
      <h3>Publish on Shopify</h3><p>Shopify runs a theme, not a web page file. The Website Builder checks your site, then gives you the theme, your products file and the steps.</p><div class="row">${btn('launch', 'Launch on Shopify', '', false, 'main')}</div>
      <h3>Or use another web host</h3><p>Download your site as one file, index.html, and upload it. Buy buttons go to Etsy. Visitors need your login to open these settings. To edit the site later, log in at the bottom right of the page, make changes, and upload the new file.</p>
      <div class="row">${btn('site', 'Download website')}${btn('copyhtml', 'Copy website code')}</div>
      <h3>Backup</h3><p>Drafts live only in this browser. Keep a backup to continue on another computer.</p>
      <div class="row">${btn('backup', 'Download backup')}<label class="b">Open backup<input type="file" accept=".json,application/json" data-restore hidden></label>${btn('reset', 'Start over')}</div>`,

    account: () => `<p>Your login hides these settings from visitors. Changes show on your live site only after you upload the new file to your web host, so your host account is what protects the site. Your password is stored scrambled inside the page: use one you use nowhere else.</p>
      <p>You stay logged in on this browser until you log out. Log out on a shared computer.</p><p>Change login sets a new username and password. It reaches your live site the next time you upload it.</p>
      <div class="row">${btn('newlogin', 'Change username and password')}${btn('logout', 'Log out')}</div>`,
  }[name]();
};
