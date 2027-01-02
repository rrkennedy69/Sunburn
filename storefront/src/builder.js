// The Website Builder: one topic at a time, on the real site. Pure; app.js runs the actions.
import { esc, visible } from './store.js';
import { FONTS, image } from './render.js';
import { launchChecks, pagesToMake } from './shopify.js';

const WHITE = ['#ffffff', '#f4f4f6', '#1d1d1f', '#0a5cff'];
const look = ([background, surface, text, accent], more) => ({ background, surface, text, accent, headingFont: '', weight: 600, radius: 26, buttons: 'pill', wallpaper: '', glass: 0.4, bend: 0.7, rainbow: 0.4, ...more });
/** wallpaper: true stands for the picture the site came with. */
export const LOOKS = {
  Workshop: look(WHITE, { font: 'apple', wallpaper: true, glass: 0.2 }),
  Studio: look(WHITE, { font: 'apple' }),
  Maker: look(['#fffaf3', '#f1e6d8', '#2b1a10', '#b04a16'], { font: 'dmsans', headingFont: 'newsreader', weight: 500, radius: 14 }),
  Night: look(['#111113', '#1e1e21', '#f5f5f7', '#ff6a2b'], { font: 'grotesk', radius: 18 }),
  Poster: look(['#ffcf33', '#ffdf73', '#17140a', '#1b3dff'], { font: 'outfit', weight: 700, radius: 0, buttons: 'square' }),
  Boutique: look(['#fff5f8', '#fbdce7', '#34101f', '#d11f5b'], { font: 'manrope', headingFont: 'playfair', weight: 500, radius: 36 }),
  Garden: look(['#f7faf6', '#dfeadf', '#10291d', '#0e7a4f'], { font: 'nunito', weight: 700, radius: 32 }),
  Bold: look(['#ffffff', '#ececef', '#000000', '#000000'], { font: 'dmsans', headingFont: 'oswald', weight: 700, radius: 4, buttons: 'square' }),
};
const same = (theme, l, wall) => Object.entries(l).every(([k, v]) => (k === 'wallpaper' ? Boolean(theme.wallpaper) === Boolean(v) && (!v || theme.wallpaper === wall) : ['glass', 'bend', 'rainbow'].includes(k) || String(theme[k] ?? '') === String(v)));

// Name: what it is for, the sections in order, and what those sections look like in the small drawing.
export const LAYOUTS = {
  Showcase: ['Two favorites up front', ['hero', 'spotlight', 'collections', 'products'], 'big two row row'],
  Story: ['You and your work first', ['hero', 'media', 'products', 'contact'], 'big split row line'],
  Catalog: ['Straight to the products', ['hero', 'collections', 'products'], 'line row row row'],
  Simple: ['Three short sections', ['hero', 'products', 'contact'], 'big row line'],
};
const shown = (store) => store.sections.filter((s) => s.on).map((s) => s.type).join();
/** Put the home page in this order. Sections that are not part of it are switched off and kept. */
export const arrange = (store, name, make) => {
  const left = [...store.sections];
  const first = LAYOUTS[name][1].map((type) => {
    const i = left.findIndex((s) => s.type === type);
    const s = i < 0 ? make(type) : left.splice(i, 1)[0];
    s.on = true;
    if (type === 'hero') s.art = name === 'Catalog' ? 'none' : '';
    if (type === 'products') s.count = name === 'Catalog' ? 12 : 6;
    return s;
  });
  left.forEach((s) => { s.on = false; });
  store.sections = [...first, ...left];
};

const QUESTIONS = {
  time: ['How long until my order ships?', 'For example: 3 to 5 business days'],
  where: ['Where do you ship?', 'For example: anywhere in the United States'],
  returns: ['Can I return an item?', 'How many days, and who pays the postage'],
  custom: ['Do you take custom orders?', 'What you can change, and how to ask'],
  care: ['How do I look after it?', 'Cleaning, heat, sunlight'],
};
/** The answers as a question list. Unanswered questions are left out. */
export const answersText = (a = {}) => [['How do I order?', 'Add what you like to your cart, then check out.'], ...Object.entries(QUESTIONS).map(([k, [q]]) => [q, (a[k] ?? '').trim().replace(/\n\s*\n/g, '\n')])]
  .filter(([, t]) => t).map(([q, t]) => `${q}\n${t}`).join('\n\n');

const upper = (t) => t.replace(/^./, (c) => c.toUpperCase());
export const headlines = (store) => {
  const what = (store.builder.what ?? '').trim();
  return what ? [upper(what), `${upper(what)} from ${store.shop.name}`, `Find your next ${what.replace(/s$/, '')}`] : [store.shop.name];
};
export const describe = (store) => {
  const what = (store.builder.what ?? '').trim(), kinds = [...new Set(visible(store).filter((l) => l.source !== 'sample').map((l) => l.category).filter(Boolean))].slice(0, 3);
  return `Shop ${what || 'the collection'} from ${store.shop.name}.${kinds.length > 1 ? ` Browse ${kinds.join(', ')} and more.` : ''}`;
};

// id, name, what to show on the left
export const STEPS = [
  ['business', 'Your business', 'home'], ['style', 'Choose a look', 'home'], ['background', 'Background and glass', 'home'], ['home', 'Home page', 'home'], ['headline', 'Headline', 'home'],
  ['products', 'Products', 'shop'], ['pages', 'Pages', 'home'], ['contact', 'Contact and social', 'home'], ['google', 'Google and sharing', 'home'], ['launch', 'Launch on Shopify', 'home'],
];
export const stepOf = (store) => Math.min(STEPS.length - 1, Math.max(0, Number(store.builder?.step) || 0));

/** c is the panel's view; t holds its field and button makers. */
export const builderStep = (c, { field, btn }) => {
  const { store, original } = c, now = stepOf(store), [id, name] = STEPS[now];
  const pick = (act, arg, on, drawing, note = '') => `<button type="button" class="pick" data-act="${act}" data-arg="${esc(arg)}" aria-pressed="${on}">${drawing}<b>${esc(arg)}</b>${note ? `<small>${note}</small>` : ''}</button>`;
  const pageAt = (kind) => store.pages.findIndex((p) => p.id === kind);
  const home = (type) => store.sections.findIndex((s) => s.type === type && s.on);

  const body = {
    business: () => `<p>Let’s set up your shop together. Your website changes as you answer, and everything can be changed later.</p>
      ${field('shop.name', 'What is your shop called?')}${field('builder.what', 'What do you sell?', 'text', undefined, 'A few words, such as 3D printed vases. This helps write your headline.')}
      ${field('shop.logo', 'Logo (optional)', 'image', undefined, 'Without one, your shop name is shown in your heading font.')}${field('shop.footer', 'One or two sentences about your shop', 'area', 3, 'Shown at the bottom of every page.')}
      ${field('shop.etsyUrl', 'Your Etsy shop link')}`,

    style: () => `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${[...new Set(Object.values(LOOKS).map((l) => FONTS[l.headingFont || l.font][2]))].map((f) => `family=${f}`).join('&amp;')}&amp;display=swap"><p>A look sets colors, fonts, corners and background in one go.</p>
      <div class="picks">${Object.entries(LOOKS).map(([n, l]) => pick('look', n, same(store.theme, l, original.theme.wallpaper), `<span class="mini" style="background:${l.wallpaper ? 'linear-gradient(174deg,#6d4730,#3a2214 45%,#5b3a25 46%,#3a2214)' : l.background};color:${l.wallpaper ? '#fff' : l.text};font-family:${esc(FONTS[l.headingFont || l.font][1])};font-weight:${l.weight}">Aa<i style="background:${l.accent};border-radius:${l.buttons === 'square' ? 2 : 99}px"></i></span>`)).join('')}</div>
      <h3>Fine-tune the colors</h3><div class="swatches">${field('theme.background', 'Background', 'color')}${field('theme.surface', 'Tiles', 'color')}${field('theme.text', 'Text', 'color')}${field('theme.accent', 'Buttons', 'color')}</div>
      ${field('theme.radius', 'Corner roundness', 'range', [0, 48, 1])}${field('theme.headings', 'Heading size', 'range', [0.7, 1.4, 0.05])}`,

    background: () => `<p>A picture behind the whole shop shows the glass at its best. Leave it out for a plain page.</p>${field('theme.wallpaper', 'Shop background', 'image')}${original.theme.wallpaper && store.theme.wallpaper !== original.theme.wallpaper ? btn('wall', 'Use the wood picture') : ''}
      ${store.theme.wallpaper ? `${field('theme.dim', 'Fade the picture', 'range', [0, 0.85, 0.05])}${field('theme.wallText', 'Text over the picture', 'select', [['light', 'Light'], ['dark', 'Dark']])}` : ''}
      <h3>Glass</h3>${field('theme.glass', 'Clear to frosted', 'range', [0.02, 0.95, 0.01])}${field('theme.bend', 'Light bending', 'range', [0, 1, 0.05])}${field('theme.rainbow', 'Rainbow edges', 'range', [0, 1, 0.05])}`,

    home: () => `<p>Start from a layout, then switch sections on or off.</p>
      <div class="picks">${Object.entries(LAYOUTS).map(([n, [note, types, wire]]) => pick('arrange', n, shown(store) === types.join(), `<span class="wire">${wire.split(' ').map((w) => `<i class="w-${w}">${{ two: '<u></u><u></u>', row: '<u></u><u></u><u></u>', split: '<u></u><u></u>' }[w] ?? ''}</i>`).join('')}</span>`, note)).join('')}</div>
      <h3>Sections, top to bottom</h3><div class="lines">${store.sections.map((s, i) => `<div>${field(`sections.${i}.on`, esc(s.title || c.types[s.type]), 'check')}<span>${btn('homeup', 'Up', i, !i)}${btn('homedown', 'Down', i, i === store.sections.length - 1)}</span></div>`).join('')}</div>
      <p>More kinds of sections, such as video and customer quotes, are in Settings under Pages and sections.</p>`,

    headline: () => {
      const i = home('hero');
      if (i < 0) return `<p>Your home page has no opening section. Turn it on to write a headline.</p>${btn('herostart', 'Add an opening section')}`;
      return `<p>The first thing people read. Say what you make in a few words.</p>${field(`sections.${i}.title`, 'Headline')}
      <div class="ideas"><span>Ideas</span>${headlines(store).map((h) => btn('headline', esc(h), h)).join('')}</div>
      ${field(`sections.${i}.text`, 'Line underneath', 'area', 3)}${field(`sections.${i}.button`, 'Button text')}${field(`sections.${i}.link`, 'Second button, to your Etsy shop (blank for none)')}
      ${field(`sections.${i}.image`, 'Main photo', 'image', undefined, 'Without one, your first featured product is shown.')}
      <h3>Announcement bar</h3>${field('shop.announcement', 'A line above the menu (optional)', 'text', undefined, 'Such as a sale or a shipping cut-off date.')}`;
    },

    products: () => {
      const list = store.listings.map((l, i) => [l, i]).filter(([l]) => !l.hidden), real = list.filter(([l]) => l.source !== 'sample').length;
      return `<p>${real ? `${real} of your products are in the shop.` : 'The shop shows samples until you bring in your own products.'}</p>
      <ol class="how"><li>On a computer, open Etsy and go to Shop Manager, Settings, Options, Download Data.</li><li>Under Currently for Sale Listings, press Download CSV.</li><li>Choose that file here.</li></ol>
      <label class="b main">Choose Etsy file<input type="file" accept=".csv,text/csv" data-csv hidden></label>
      ${field('builder.digital', 'These are downloads, so nothing is shipped', 'check')}
      <h3>Feature and group</h3><p>Featured products go first on your home page. Collections become menus such as Vases or Lighting.</p><datalist id="cats">${[...new Set(store.listings.map((l) => l.category).filter(Boolean))].map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
      <div class="goods">${list.slice(0, 40).map(([l, i]) => `<fieldset><legend>${esc(l.title || 'Untitled')}</legend>${image(l.images[0]) ? `<img src="${esc(image(l.images[0]))}" alt="">` : '<span></span>'}<div>${field(`listings.${i}.category`, 'Collection', 'text', 'cats')}${field(`listings.${i}.featured`, 'Featured', 'check')}</div></fieldset>`).join('')}</div>
      ${list.length > 40 ? '<p>Only the first 40 are here. To change many at once, use Listings.</p>' : ''}${btn('tab', 'Open all listing details', 'listings')}`;
    },

    pages: () => {
      const about = pageAt('about'), contact = pageAt('contact'), ask = pageAt('questions');
      const story = store.pages[about]?.sections.findIndex((s) => s.type === 'media') ?? -1;
      const toggle = (kind, label, i) => `<label class="check big"><input type="checkbox" data-page="${kind}"${i < 0 ? '' : ' checked'}> ${label}</label>`;
      return `<p>Pages build trust. Tick the ones you want and they join your menu.</p>
      ${toggle('about', 'About', about)}${story >= 0 ? `${field(`pages.${about}.sections.${story}.title`, 'Heading')}${field(`pages.${about}.sections.${story}.text`, 'Your story', 'area', 7, 'How did you start? What do you make, and how? Who is it for?')}${field(`pages.${about}.sections.${story}.image`, 'A photo of you or your workspace', 'image')}` : ''}
      ${toggle('questions', 'Questions', ask)}${ask < 0 ? '' : `<p>Answer what applies. Questions without an answer are left out.</p>${Object.entries(QUESTIONS).map(([k, [q, hint]]) => field(`builder.answers.${k}`, q, 'area', 2, hint)).join('')}${btn('answers', 'Put these on my Questions page', '', false, 'main')}`}
      ${toggle('contact', 'Contact', contact)}${contact < 0 ? '' : '<p>On Shopify this page also gets a message form.</p>'}
      <h3>Policies</h3><p>Shopify has templates for refund, privacy and shipping policies under Settings, Policies. The ones you fill in there appear at the bottom of your site.</p>`;
    },

    contact: () => `<p>These appear at the bottom of every page and in your contact section.</p>${field('shop.email', 'Email for customers')}${field('shop.instagram', 'Instagram link')}${field('shop.facebook', 'Facebook link')}${field('shop.tiktok', 'TikTok link')}`,

    google: () => `<p>This is how your shop looks in search results.</p><div class="result"><small>your-shop.com</small><b>${esc(store.shop.seoTitle || store.shop.name)}</b><span>${esc(store.shop.description)}</span></div>
      ${field('shop.seoTitle', 'Title (blank for the shop name)')}${field('shop.description', 'Description', 'area', 3, 'About 150 characters. Say what you sell.')}${btn('describe', 'Write one for me')}
      ${field('shop.icon', 'Browser tab icon', 'image')}`,

    launch: () => {
      const checks = launchChecks(store), stop = checks.filter((x) => x.must && !x.ok).length, pages = pagesToMake(store);
      const real = store.listings.some((l) => l.source !== 'sample');
      const step = (key, title, text) => `<li>${field(`builder.did.${key}`, title, 'check')}${text}</li>`;
      return `<h3>${stop ? `${stop} ${stop === 1 ? 'thing' : 'things'} to fix first` : 'Ready to launch'}</h3>
      <ul class="checks">${checks.map((x) => `<li class="${x.ok ? 'ok' : x.must ? 'bad' : 'hint'}"><span>${esc(x.text)}</span>${x.ok ? '' : x.step === 'wording' ? btn('wording', 'Fix it for me') : btn('step', 'Go there', STEPS.findIndex((s) => s[0] === x.step))}</li>`).join('')}</ul>
      <h3>Put it on Shopify</h3><p>Tick each one off as you go.</p><ol class="ship">
      ${step('account', 'Open your Shopify store', `<p>Sign up at <a href="https://www.shopify.com/" target="_blank" rel="noopener">shopify.com</a>. Use ${esc(store.shop.name)} as the store name: your menu shows the name set in Shopify.</p>`)}
      ${step('products', 'Add your products', `<p>Download this file. In Shopify, go to Products, press Import and choose it. Collections are made for you.</p>${btn('csvout', 'Download products file', '', !real, 'main')}`)}
      ${step('theme', 'Add your design', `<p>Download your theme and leave it as a ZIP. In Shopify, go to Online Store, Themes, then Import theme and Upload zip file.</p>${btn('themeout', 'Download Shopify theme', '', false, 'main')}`)}
      ${pages.length ? step('pages', 'Create your pages', `<p>In Shopify, go to Online Store, Pages, Add page. Use these names exactly, leave the content empty and pick the theme template. Then they appear in your menu.</p><table><tr><th>Title</th><th>Template</th></tr>${pages.map((p) => `<tr><td>${esc(p.title)}</td><td>${esc(p.template)}</td></tr>`).join('')}</table><p>Templates are listed once your theme is published.</p>`) : ''}
      ${step('google', 'Set your Google text', `<p>In Shopify, go to Online Store, Preferences and paste your title and description.</p>${btn('copygoogle', 'Copy description')}`)}
      ${step('money', 'Set up payments, shipping and taxes', '<p>All three are in Shopify under Settings. Nobody can pay until payments are on.</p>')}
      ${step('test', 'Place a test order', '<p>Preview your theme, add something to the cart and go through checkout.</p>')}
      ${step('live', 'Go live', '<p>Publish the theme, pick a Shopify plan, connect your domain under Settings, Domains, and remove the store password under Online Store, Preferences.</p>')}</ol>
      <h3>Later changes</h3><p>Change products, prices and stock in Shopify. Most text, photos and colors can be changed there too, under Themes, Customize. If you change the design here and upload a new theme, edits made in Shopify’s theme editor are not carried over.</p>
      <p>The preview here still says ${esc(store.shop.buyLabel || 'Buy on Etsy')}. Your Shopify theme says Add to cart and has its own cart.</p>`;
    },
  }[id]();

  return `<div class="steps"><div class="track" role="progressbar" aria-label="Website Builder progress" aria-valuemin="1" aria-valuemax="${STEPS.length}" aria-valuenow="${now + 1}"><i style="width:${((now + 1) / STEPS.length) * 100}%"></i></div>
    <label>Step ${now + 1} of ${STEPS.length}<select id="jump" aria-label="Go to a step">${STEPS.map(([, n], i) => `<option value="${i}"${i === now ? ' selected' : ''}>${i + 1}. ${n}</option>`).join('')}</select></label></div>
    <h2>${name}</h2>${body}`;
};
/** Where the preview should be for a step. */
export const routeOf = (store) => STEPS[stepOf(store)][2];
