// Pulls active listings from Etsy's API into store.json.
// Needs ETSY_API_KEY="keystring:shared_secret" (from etsy.com/developers/your-apps).
import { readFileSync, writeFileSync } from 'node:fs';
import { decode, mergeListings } from './src/store.js';

const API = 'https://openapi.etsy.com/v3/application';

export const fetchListings = async (shopName, key, get = fetch) => {
  const call = async (path) => {
    const res = await get(`${API}${path}`, { headers: { 'x-api-key': key } });
    if (!res.ok) throw new Error(`Etsy answered ${res.status} for ${path.split('?')[0]}`);
    return res.json();
  };
  const shops = (await call(`/shops?shop_name=${encodeURIComponent(shopName)}`)).results ?? [];
  const shop = shops.find((s) => s.shop_name.toLowerCase() === shopName.toLowerCase());
  if (!shop) throw new Error(`No Etsy shop is called ${shopName}`);

  const sections = (await call(`/shops/${shop.shop_id}/sections`)).results ?? [];
  const sectionName = new Map(sections.map((s) => [s.shop_section_id, decode(s.title)]));

  const active = [];
  for (let offset = 0; ; offset += 100) {
    const page = await call(`/shops/${shop.shop_id}/listings/active?limit=100&offset=${offset}`);
    active.push(...page.results);
    if (!page.results.length || active.length >= page.count) break;
  }
  const images = new Map();
  for (let i = 0; i < active.length; i += 100) {
    const ids = active.slice(i, i + 100).map((l) => l.listing_id).join(',');
    for (const l of (await call(`/listings/batch?listing_ids=${ids}&includes=Images`)).results) images.set(l.listing_id, l.images ?? []);
  }
  return active.map((l) => ({
    id: String(l.listing_id),
    source: 'etsy',
    title: decode(l.title),
    description: decode(l.description),
    price: l.price.amount / l.price.divisor,
    currency: l.price.currency_code,
    quantity: l.quantity,
    hasOptions: Boolean(l.has_variations),
    category: sectionName.get(l.shop_section_id) ?? '',
    url: l.url,
    images: [...(images.get(l.listing_id) ?? [])].sort((a, b) => a.rank - b.rank).map((m) => m.url_fullxfull),
  }));
};

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const key = process.env.ETSY_API_KEY;
  if (!key) {
    console.error('Set ETSY_API_KEY to your Etsy keystring and shared secret, joined by a colon.');
    process.exit(1);
  }
  const file = new URL('store.json', import.meta.url);
  const store = JSON.parse(readFileSync(file, 'utf8'));
  const name = /\/shop\/([^/?#]+)/.exec(store.shop.etsyUrl)?.[1];
  if (!name) throw new Error('store.json has no Etsy shop link');
  const found = await fetchListings(name, key);
  if (!found.length) throw new Error('Etsy returned no active listings, so nothing was changed');
  store.listings = mergeListings(store.listings, found);
  store.updated = Date.now();
  writeFileSync(file, `${JSON.stringify(store, null, 2)}\n`);
  console.log(`Synced ${found.length} listings from ${name}`);
}
