#!/usr/bin/env node
// Renders the three Chrome Web Store screenshots (1280 × 800 JPEG) from the ad layouts in
// artwork/store/promo-source. Each layout embeds a gallery capture and shows only its screen
// area through a clip; this swaps in the capture store-gallery.mjs wrote to artwork/store/captures, the current
// 128 px icon and the name "Tab Sweep", then renders with the bundled Inter fonts.
//   npm install --prefix tests/e2e
//   node scripts/store-gallery.mjs   # refresh the page captures first
//   node scripts/render-promos.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { ensureChrome, REPO } from '../tests/e2e/lib/browser.mjs';

// puppeteer-core is installed with the browser tests, not at the repository root.
const puppeteer = createRequire(path.join(REPO, 'tests', 'e2e', 'package.json'))('puppeteer-core');

const SRC = path.join(REPO, 'artwork', 'store', 'promo-source');
const OUT = path.join(REPO, 'artwork', 'store');
const b64 = (p) => fs.readFileSync(p).toString('base64');
const icon = b64(path.join(REPO, 'extension', 'icons', '128.png'));
const font = (w) => b64(path.join(SRC, 'fonts', `Inter_${w}.ttf`));
const fontCss = `@font-face{font-family:Inter;font-weight:400;src:url(data:font/ttf;base64,${font('400Regular')})}`
  + `@font-face{font-family:Inter;font-weight:700;src:url(data:font/ttf;base64,${font('700Bold')})}`;

const browser = await puppeteer.launch({ executablePath: ensureChrome(), headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  for (const name of ['01-review', '02-rename', '03-sweep']) {
    const capture = b64(path.join(OUT, 'captures', `${name}.jpg`));
    let svg = fs.readFileSync(path.join(SRC, `${name}.svg`), 'utf8');
    let swaps = 0;
    svg = svg.replace(/(<g id="capture"[^>]*><image [^>]*xlink:href=")data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+/,
      (_, pre) => { swaps++; return `${pre}data:image/jpeg;base64,${capture}`; });
    svg = svg.replace(/(<g id="wordmark">\s*<image [^>]*xlink:href=")data:image\/png;base64,[A-Za-z0-9+/=]+/,
      (_, pre) => { swaps++; return `${pre}data:image/png;base64,${icon}`; });
    svg = svg.replace(/>Tab Sweep(?:er)?<\/text>/, () => { swaps++; return '>Tab Sweep</text>'; });
    if (swaps !== 3) throw new Error(`${name}.svg: expected 3 swaps, made ${swaps}`);
    svg = svg.replace(/<svg [^>]*>/, (tag) => `${tag}<style>${fontCss}</style>`);
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:#000}</style>${svg}`);
    await page.evaluate(() => document.fonts.ready);
    // JPEG has no alpha channel, which the store requires.
    await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 92, clip: { x: 0, y: 0, width: 1280, height: 800 } });
    console.log(path.join(OUT, `${name}.jpg`));
  }
} finally {
  await browser.close();
}
