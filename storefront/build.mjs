// Puts the styles, script and store data into one file: site/index.html.
// With a login.json (never committed), also writes dist/index.html with that login built in.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { buildHtml } from './src/render.js';
import { checkStore } from './src/store.js';
import { partsOf } from './src/shopify.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

/** The modules are joined into one script, so their imports and exports go away. */
export const bundle = () => `{\n${['store', 'render', 'glass', 'lens', 'client', 'shopify', 'panel', 'builder', 'app'].map((m) => `//@module ${m}\n${read(`src/${m}.js`)}`
  .replace(/^import .*\n/gm, '').replace(/^export /gm, '')).join('\n')}//@module end\n}`;

/** The part of the script that a Shopify theme runs. The editor takes the same part out of its own page. */
export const themeScript = () => partsOf(bundle());

/** store.json may name a file in assets/; the page carries it inline. */
export const load = () => {
  const store = checkStore(JSON.parse(read('store.json')));
  const file = /^assets\/[\w-]+\.(webp|png|jpeg)$/.exec(store.theme.wallpaper ?? '');
  if (file) store.theme.wallpaper = `data:image/${file[1]};base64,${readFileSync(new URL(file[0], import.meta.url), 'base64')}`;
  return store;
};

export const build = (auth) => buildHtml({ store: { ...load(), auth }, css: read('src/styles.css'), js: bundle() });

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  mkdirSync(new URL('site/', import.meta.url), { recursive: true });
  writeFileSync(new URL('site/index.html', import.meta.url), build());
  console.log('Built storefront/site/index.html');
  if (existsSync(new URL('login.json', import.meta.url))) {
    mkdirSync(new URL('dist/', import.meta.url), { recursive: true });
    writeFileSync(new URL('dist/index.html', import.meta.url), build(JSON.parse(read('login.json'))));
    console.log('Built storefront/dist/index.html with your login');
  }
}
