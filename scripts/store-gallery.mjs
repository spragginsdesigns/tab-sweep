#!/usr/bin/env node
// Captures the three Chrome Web Store gallery images (1280 × 800) from the real
// extension pages, in headless Chrome for Testing with a throwaway profile and
// fictional groups. Needs the browser test dependencies:
//   npm install --prefix tests/e2e && node scripts/store-gallery.mjs
import fs from 'node:fs';
import path from 'node:path';
import { ensureChrome, launch, makeTempRoot, prepareExtension, REPO, sleep } from '../tests/e2e/lib/browser.mjs';
import { clickPrimary, closeWindow, makeGroup, openSweep, SETTLE_MS, waitMode } from '../tests/e2e/lib/helpers.mjs';

// These framed captures feed scripts/render-promos.mjs, which writes the published screenshots to artwork/store.
const OUT = path.join(REPO, 'artwork', 'store', 'captures');
fs.mkdirSync(OUT, { recursive: true });
const VIEW = { width: 800, height: 800, deviceScaleFactor: 2 };
const icon = fs.readFileSync(path.join(REPO, 'extension', 'icons', '128.png')).toString('base64');

const frames = {
  '01-review.jpg': {
    headline: 'See what your agent left behind.',
    body: 'Open groups, and the ones Chrome kept saved after their window closed, in one list.',
    cream: true,
  },
  '02-rename.jpg': {
    headline: 'Give that group a useful name.',
    body: 'Turn a temporary session name into something you’ll recognize when you pick up the work again.',
  },
  '03-sweep.jpg': {
    headline: 'Stop the pile from forming.',
    body: 'Name the groups your agents open. Tab Sweep deletes them through Chrome itself, about a second after they close.',
  },
};

const compose = ({ headline, body, cream }, shot) => `<!doctype html><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1280px; height: 800px; display: flex; font-family: Geist, -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif; overflow: hidden; }
  /* Black, cream and chartreuse, from the cat marquee and icon. The cream frame puts the screenshot on a flat
     chartreuse stage; the others set it in front of a chartreuse moon, as the cat sits in the marquee. */
  .copy { width: 550px; padding: 56px 38px 46px 52px; display: flex; flex-direction: column; color: #f3ecdc; background: #0a0a09; }
  .brand { display: flex; align-items: center; gap: 12px; font-size: 25px; font-weight: 680; letter-spacing: -.035em; color: #f3ecdc; }
  .brand img { width: 40px; height: 40px; border-radius: 9px; }
  h1 { margin-top: auto; font-size: 69px; line-height: 1.04; font-weight: 720; letter-spacing: -.055em; color: #f3ecdc; }
  p { margin: 30px 0 auto; max-width: 400px; font-size: 22.5px; line-height: 1.5; letter-spacing: -.01em; color: #cfc9b8; }
  footer { display: flex; justify-content: space-between; padding-top: 18px; border-top: 1px solid #d4f70f66; font-size: 14.5px; color: #cfc9b8; }
  .stage { flex: 1; display: grid; place-items: center; background: ${cream ? '#d4f70f' : 'radial-gradient(circle at 50% 46%, #d4f70f 0 352px, #141413 353px)'}; }
  .stage img { width: 656px; height: 656px; border-radius: 22px; border: 1px solid #3a3b4a; box-shadow: 0 26px 60px -22px #000000aa; }
</style>
<div class="copy">
  <div class="brand"><img src="data:image/png;base64,${icon}" alt="">Tab Sweep</div>
  <h1>${headline}</h1>
  <p>${body}</p>
  <footer><span>Spraggins Designs</span><span>Chrome for Mac, Windows and Linux</span></footer>
</div>
<div class="stage"><img src="data:image/png;base64,${shot}" alt=""></div>`;

const root = makeTempRoot();
const ctx = await launch({ exe: ensureChrome(), udd: path.join(root, 'profile'), ext: prepareExtension(root) });
try {
  const color = (group, value) => ctx.sw(async (a) => chrome.tabGroups.update(a.id, { color: a.value }), { id: group.gid, value });
  await color(await makeGroup(ctx, { title: 'Claude Code · Checkout review', tabs: 3 }), 'purple');
  await color(await makeGroup(ctx, { title: 'Research · Pricing page', tabs: 2 }), 'cyan');
  const closed = [
    ['Codex · Flaky tests', 'blue', 2],
    ['OpenCode · Dark mode', 'green', 4],
  ];
  for (const [title, value, tabs] of closed) {
    const group = await makeGroup(ctx, { title, tabs, newWindow: true });
    await color(group, value);
    await sleep(SETTLE_MS);
    await closeWindow(ctx, group.windowId);
    await sleep(SETTLE_MS);
  }

  const page = await openSweep(ctx);
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await page.setViewport(VIEW);
  // `from` is the element to scroll to under the sticky header, or 'end' for the bottom of the page.
  const shoot = async (from) => {
    // The ad layouts crop the sides and the top edge of the square capture, so keep the page clear of them.
    await page.addStyleTag({ content: '.wrap { padding-inline: 88px !important; } .bar .wrap { padding-top: 28px !important; }' });
    await page.evaluate((from) => {
      document.activeElement?.blur();
      const bar = document.querySelector('.bar').offsetHeight + 16;
      scrollTo(0, from === 'end' ? document.body.scrollHeight : from ? document.querySelector(from).getBoundingClientRect().top + scrollY - bar : 0);
    }, from);
    await sleep(250);
    return page.screenshot({ type: 'png', encoding: 'base64' });
  };
  const shots = {};

  shots['01-review.jpg'] = await shoot('.strip');

  await page.goto(ctx.origin + 'rename.html');
  await page.waitForSelector('#editor:not([hidden])');
  const value = await page.$eval('#group', (select) => [...select.options].find((o) => o.textContent.includes('Checkout review')).value);
  await page.select('#group', value);
  await page.$eval('#name', (input) => { input.value = ''; });
  await page.type('#name', 'Checkout · Release checklist');
  shots['02-rename.jpg'] = await shoot();

  await page.goto(ctx.origin + 'sweep.html');
  await waitMode(page, ['ready'], 15000, 'after returning from rename');
  await page.select('#auto', 'match');
  await page.type('#match', 'Claude, Codex, OpenCode');
  await page.$eval('#match', (input) => input.dispatchEvent(new Event('change', { bubbles: true })));
  await page.click('#selectAll');
  await clickPrimary(page);
  shots['03-sweep.jpg'] = await shoot('end');

  const board = await ctx.browser.newPage();
  await board.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  for (const [name, frame] of Object.entries(frames)) {
    await board.setContent(compose(frame, shots[name]), { waitUntil: 'load' });
    await board.screenshot({ path: path.join(OUT, name), type: 'jpeg', quality: 92 });
    console.log(path.join(OUT, name));
  }
} finally {
  await ctx.quit();
  fs.rmSync(root, { recursive: true, force: true });
}
