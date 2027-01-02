# Close Quarter Printing storefront

A customizable shop website for the Etsy shop
[CloseQuarterPrinting](https://www.etsy.com/shop/CloseQuarterPrinting). It is
separate from the SunBurn app and has no dependencies. The finished site is one
file: `site/index.html`.

## Use it

1. Open `site/index.html` in a browser and press **Log in** at the bottom
   right. The first time, a copy without a
   login asks you to create one. Change the username and password under Settings > Account. You stay logged in on that browser until you log out.
2. **Listings**: in Etsy, go to Shop Manager > Settings > Options > Download
   Data, download your listings as a CSV, and choose that file. Importing again
   updates prices, text and photos. Your featured, hidden, collection and
   checkout choices stay. Etsy's CSV has no listing links or shop sections, so
   buy buttons search your shop for the title until you add a link or run the
   API sync below.
3. Edit text by tapping it on the page. Everything else is in the settings menu:
   pages and sections, colors and background, fonts, layout and glass, menu and
   footer, shop options, search and sharing, and custom CSS. Every change can be
   undone.
4. **Publish and backup**: download the website and upload `index.html` to any static host
   (Cloudflare Pages, Netlify, GitHub Pages, your own).

To edit the published site, log in on it, change it, and upload the new download.

### What the login does

It keeps visitors out of the settings. There is no server behind it: a salted,
slow hash of the login is part of the published page, so use a password you use
nowhere else. Nobody can change the live site through the settings, because every
edit stays in the editor's own browser until the file is uploaded. The account at
your web host is what protects the site. It is not a login for customers.

The login is never committed, because this repository is public. `npm run build`
puts the one in `login.json` (ignored by git) into `dist/index.html`; `site/index.html`
has none and asks you to create one.

Forgot it? Open your own copy of `site/index.html`, choose **Make a new login**,
open your backup under Publish and backup, and upload the site again. Backups leave the login out.

### Background picture

`assets/shop-background.webp` is the default. Upload another under **Colors and
background**. The supplied picture shows faint Unsplash watermarks, so
replace it with the licensed download before launch.

Drafts live in one browser. Use **Download backup** to keep or move them.

## Website Builder and Shopify

**Website Builder**, at the top of the settings, goes through the whole site in ten
steps: business, look, background and glass, home page, headline, products, pages,
contact, Google, and launch. It edits the same draft as the other settings and
remembers the step. The last step checks the site and makes two files:

- `shopify-theme.zip`: an Online Store 2.0 theme with the site's design, cart, search
  and product pages. Upload it under Online Store > Themes. Text, photos and colors can
  then be changed in Shopify's theme editor.
- `shopify-products.csv`: products, options, photos, stock and collections for
  Products > Import. Samples are left out. Etsy's file has one price and one stock
  count per listing, so options start with the same price and share the stock.

Photos uploaded in the browser cannot travel in the CSV; photos from Etsy can.
`src/shopify.js` makes both files. To check a theme, install the tools outside the
repository and run `THEME_TOOLS=<that folder> node test/theme.mjs <folder>`: it runs
Shopify's linter and draws every page with a pretend shop. It has not been uploaded to
a real Shopify store.

## Payments

On Shopify, customers pay through Shopify checkout. The rest of this section is about
the plain `index.html` version.

Buy buttons open Etsy, where the customer pays. To take a payment elsewhere,
give a listing its own checkout link, such as a Stripe payment link. There is no
cart.

## Sync with Etsy's API (optional)

This adds direct listing links and shop sections. Create an app at
etsy.com/developers, then:

```bash
cd storefront
ETSY_API_KEY="keystring:shared_secret" npm run sync
```

It updates `store.json` and rebuilds the site. To keep edits made in the browser,
save your backup over `store.json` first. Never commit the key. Etsy's API terms
limit how old displayed listing data may be, so check them and schedule the sync
to match.

## Develop

| Command | Does |
| --- | --- |
| `npm run build` | Builds `site/index.html` from `src/` and `store.json` |
| `node test/browser.cjs` | Drives the built site in headless Chromium (needs Playwright) |
| `node test/builder.cjs <folder>` | Walks through the Website Builder and saves both Shopify files (needs Playwright) |
| `npm test` | Tests import, merging, checkout links, escaping and the sync |

Commit `site/index.html` after a build; a test checks that it is current.

### Liquid Glass

`src/glass.js` works out how a rounded glass rim refracts light (Snell's law) and
draws it as a displacement map. Chromium applies it to the live page. Safari and
Firefox cannot, so there `src/app.js` puts an aligned copy of the page behind each
pane and bends that. `test/browser.cjs` only imitates Safari, so check glass
changes in WebKit too: `node test/webkit.mjs <folder>` (Ubuntu package
`webkit2gtk-driver`) drives the slider and saves screenshots. Strength, rainbow edges and the moving highlight are
in Settings > Layout and glass.
