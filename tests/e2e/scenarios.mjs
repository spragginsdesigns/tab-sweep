// Scenarios. Each receives `t`: { ctx (live browser session), udd (profile dir),
// relaunch(options) (quit fully and relaunch the same profile), log(...) }.
// Every scenario asserts on Chrome's saved tab group STORE, not only on the DOM.
import http from 'node:http';
import path from 'node:path';
import { formatStore, readStore, storeGroups } from './lib/store.mjs';
import {
  SETTLE_MS,
  check,
  clickPrimary,
  closeWindow,
  expectDone,
  expectInStore,
  makeGroup,
  normalWindowCount,
  openSweep,
  removeTabs,
  rowFor,
  sleep,
  storageAll,
  sweepState,
  tabsInfo,
  waitFor,
  waitMode,
} from './lib/helpers.mjs';

// Chrome only keeps http(s) addresses in a saved group, so these scenarios need a real site.
async function startSite() {
  const site = { redirect: false };
  const server = http.createServer((req, res) => {
    if (site.redirect && req.url !== '/login') res.writeHead(302, { location: '/login' }).end();
    else res.setHeader('content-type', 'text/html').end(`<title>${req.url}</title>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return Object.assign(site, { url: `http://127.0.0.1:${server.address().port}`, close: () => { server.close(); server.closeAllConnections(); } });
}

async function makeSiteGroup(ctx, site, title, paths) {
  const urls = paths.map((p) => (p.startsWith('/') ? site + p : p));
  const made = await ctx.sw(async ({ urls, title }) => {
    const win = await chrome.windows.create({ url: urls, focused: false });
    const tabIds = win.tabs.map((tab) => tab.id);
    const gid = await chrome.tabs.group({ tabIds, createProperties: { windowId: win.id } });
    await chrome.tabGroups.update(gid, { title });
    return { gid, tabIds, windowId: win.id };
  }, { urls, title });
  await sleep(SETTLE_MS);
  return { ...made, urls, title };
}

// Leaves a closed group saved in Chrome but unknown to Tab Sweep, as sync does.
const forgetClosed = (ctx) =>
  ctx.sw(async () => chrome.storage.local.remove(Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith('closed:'))));

// Restoring a closed window makes Chrome open its saved group, as clicking the group does.
const openSavedGroup = (ctx, urls) =>
  ctx.sw(async (urls) => {
    const sessions = await chrome.sessions.getRecentlyClosed();
    const win = sessions.find((x) => x.window && urls.every((u) => x.window.tabs.some((tab) => tab.url === u)));
    // Chrome opens the group, then rejects with "No active tab": its tabs don't count as restored.
    await chrome.sessions.restore(win.window.sessionId).catch((error) => {
      if (!/No active tab/.test(error.message)) throw error;
    });
  }, urls);

// Goes through the page's own setup. The test profile is in a temp folder, so its path is typed in.
async function showSaved(page, udd) {
  const state = (value) => page.waitForFunction((v) => document.querySelector('#files').dataset.state === v, { timeout: 15000 }, value)
    .catch(async () => check(false, `#files should reach "${value}", is ${await page.$eval('#files', (n) => n.dataset.state + ': ' + n.textContent.trim())}`));
  await state('grant');
  await page.click('#filesAction');
  await state('lost');
  await page.type('#profile', path.join(udd, 'Default'));
  await page.click('#filesAction');
  await state('on');
}

const closedKeys = (storage) => Object.keys(storage).filter((k) => k.startsWith('closed:'));

async function expectWindowCount(ctx, expected, when) {
  const ok = await waitFor(async () => (await normalWindowCount(ctx)) === expected, { timeout: 6000, interval: 300 });
  check(ok, `window count ${when}: expected ${expected}, got ${await normalWindowCount(ctx)}`);
}

// Waits until a #closed row with this title shows up (after a refresh or a fresh load).
async function waitClosedRow(page, title) {
  let s;
  const ok = await waitFor(async () => {
    s = await sweepState(page);
    return s.mode === 'ready' && rowFor(s.closed, title);
  }, { timeout: 8000, interval: 250 });
  check(ok, `#closed has no row for "${title}"; state=${JSON.stringify(s)}`);
  return s;
}

// Shared tail of S3/S4: the closed group is listed checked, delete it, check everything is gone.
async function deleteClosedGroup(t, page, title, baselineWindows) {
  const s = await waitClosedRow(page, title);
  const row = rowFor(s.closed, title);
  check(row.checked === true, `#closed row "${title}" should be CHECKED by default; row=${JSON.stringify(row)}`);
  check(!rowFor(s.open, title), `"${title}" is closed but also listed in #open`);
  check(s.primaryDisabled === false, '#primary is disabled although a closed row is checked');
  const end = await clickPrimary(page);
  await expectDone(page, end);
  await expectInStore(t.udd, title, false, { why: 'closed group deleted from sweep.html' });
  await expectWindowCount(t.ctx, baselineWindows, 'after deleting a closed group (restored window must not be left open)');
  const left = closedKeys(await storageAll(t.ctx));
  check(left.length === 0, `chrome.storage.local still has closed: keys after delete: ${JSON.stringify(left)}`);
}

export const scenarios = {
  // Harness plumbing only: no sweep.html involved.
  async P0(t) {
    const info = await t.ctx.sw(async () => ({
      url: self.location.href,
      permissions: chrome.runtime.getManifest().permissions,
      optional: chrome.runtime.getManifest().optional_permissions ?? null,
    }));
    t.log(`worker ${info.url}`);
    t.log(`permissions ${JSON.stringify(info.permissions)} optional=${JSON.stringify(info.optional)}`);
    const g = await makeGroup(t.ctx, { title: 'E2E plumbing', tabs: 2, newWindow: true });
    t.log(`created group ${g.gid} "${g.title}" in new window ${g.windowId} with tabs ${g.tabIds}`);
    await sleep(SETTLE_MS);
    await expectInStore(t.udd, g.title, true, { why: 'open group is saved' });
    t.log('store after create:\n' + (await formatStore(t.udd)));
    await closeWindow(t.ctx, g.windowId);
    await sleep(SETTLE_MS);
    await expectInStore(t.udd, g.title, true, { why: 'closing a window keeps its group saved' });
    t.log('store after window close:\n' + (await formatStore(t.udd)));
    await t.relaunch();
    t.log(`relaunched same profile; worker reached (${t.ctx.workerVia}) pid ${t.ctx.pid}`);
    await t.ctx.stopWorker();
    const woke = await t.ctx.sw(async () => self.location.href);
    t.log(`worker stopped via CDP; next evaluation reached it again (${t.ctx.workerVia}): ${woke}`);
    await expectInStore(t.udd, g.title, true, { why: 'group survives a full restart' });
    t.log('store after restart:\n' + (await formatStore(t.udd)));
  },

  async S1(t) {
    const titles = ['Sweep Alpha', 'Sweep Bravo', 'Sweep Charlie'];
    const groups = [];
    for (const title of titles) groups.push(await makeGroup(t.ctx, { title, tabs: 2 }));
    await sleep(SETTLE_MS);
    for (const g of groups) await expectInStore(t.udd, g.title, true, { why: 'precondition' });
    const page = await openSweep(t.ctx);
    let s = await sweepState(page);
    check(Array.isArray(s.open), 'sweep.html has no #open list');
    check(s.open.length === 3, `#open should have 3 rows, has ${s.open.length}: ${JSON.stringify(s.open)}`);
    for (const g of groups) {
      const row = s.open.find((r) => r.id === String(g.gid));
      check(row, `#open has no li[data-id="${g.gid}"] for "${g.title}"`);
      check(row.title.includes(g.title), `row ${g.gid} text ${JSON.stringify(row.title)} lacks title "${g.title}"`);
      check(row.checked === false, `open row "${g.title}" should be UNCHECKED by default`);
    }
    check(s.primaryDisabled === true, '#primary should be disabled while nothing is checked');
    await page.click('#selectAll');
    s = await sweepState(page);
    check(s.open.every((r) => r.checked), `#selectAll did not tick every open row: ${JSON.stringify(s.open)}`);
    const end = await clickPrimary(page);
    await expectDone(page, end);
    for (const g of groups) await expectInStore(t.udd, g.title, false, { why: 'deleted open group' });
    const tabs = await tabsInfo(t.ctx, groups.flatMap((g) => g.tabIds));
    check(tabs.every((x) => !x.exists), `group tabs should be closed (#closeTabs default): ${JSON.stringify(tabs.filter((x) => x.exists))}`);
    const [self] = await tabsInfo(t.ctx, [page.sweepTabId]);
    check(self.exists && !page.isClosed(), 'the sweep.html tab itself was closed');
  },

  async S2(t) {
    const g = await makeGroup(t.ctx, { title: 'Ungroup Only', tabs: 2 });
    await sleep(SETTLE_MS);
    await expectInStore(t.udd, g.title, true, { why: 'precondition' });
    const page = await openSweep(t.ctx);
    let s = await sweepState(page);
    check(s.closeTabs === true, `#closeTabs should be checked by default (got ${s.closeTabs})`);
    // Tick the row first: the page may keep #closeTabs disabled until an open row is picked.
    const sel = `#open > li[data-id="${g.gid}"] input[type=checkbox]`;
    check(await page.$(sel), `no checkbox for ${sel}; state=${JSON.stringify(s)}`);
    await page.click(sel);
    check(await page.$eval('#closeTabs', (e) => !e.disabled), '#closeTabs is disabled although an open row is ticked');
    await page.click('#closeTabs');
    s = await sweepState(page);
    check(s.closeTabs === false, '#closeTabs did not untick');
    check(s.primaryDisabled === false, '#primary still disabled after ticking a row');
    const end = await clickPrimary(page);
    await expectDone(page, end);
    await expectInStore(t.udd, g.title, false, { why: 'ungroup-only delete' });
    const tabs = await tabsInfo(t.ctx, g.tabIds);
    check(tabs.every((x) => x.exists && x.groupId === -1), `tabs should stay open and ungrouped: ${JSON.stringify(tabs)}`);
  },

  async S3(t) {
    const page = await openSweep(t.ctx);
    const baseline = await normalWindowCount(t.ctx);
    const g = await makeGroup(t.ctx, { title: 'Closed By Window', tabs: 2, newWindow: true });
    await sleep(SETTLE_MS);
    await closeWindow(t.ctx, g.windowId);
    await sleep(SETTLE_MS);
    await expectInStore(t.udd, g.title, true, { why: 'closed window keeps its group saved' });
    await expectWindowCount(t.ctx, baseline, 'after closing the group window');
    check(await page.$('#refresh'), 'sweep.html has no #refresh button');
    await page.click('#refresh');
    await deleteClosedGroup(t, page, g.title, baseline);
  },

  // Chrome keeps this group saved but brings back a lone tab, not the group, from Recently
  // closed. The page must say so instead of claiming a deletion, and must leave nothing behind.
  async S4(t) {
    const baseline = await normalWindowCount(t.ctx);
    const g = await makeGroup(t.ctx, { title: 'Closed By Tabs', tabs: 2, newWindow: true });
    await sleep(SETTLE_MS);
    await removeTabs(t.ctx, g.tabIds);
    await sleep(SETTLE_MS);
    await expectInStore(t.udd, g.title, true, { why: 'removing every tab of a group-only window keeps it saved' });
    await expectWindowCount(t.ctx, baseline, 'after removing the tabs');
    const page = await openSweep(t.ctx);
    await waitClosedRow(page, g.title);
    const end = await clickPrimary(page);
    check(end.mode === 'error', `mode should be "error" when Chrome does not bring the group back, got "${end.mode}" (${end.summary})`);
    check(/0 groups deleted/.test(end.summary), `summary must not claim a deletion: ${JSON.stringify(end.summary)}`);
    await sleep(SETTLE_MS);
    const saved = (await storeGroups(t.udd)).filter((x) => x.title === g.title);
    check(saved.length === 1, `store should hold the one original group and no copy, has ${saved.length}`);
    await expectWindowCount(t.ctx, baseline, 'after the attempt (no restored window left open)');
    const s = await sweepState(page);
    check(!rowFor(s.closed, g.title), 'the group is still offered for deletion after Chrome failed to bring it back');
    const aside = await page.$eval('#unreachable', (e) => ({ hidden: e.hidden, text: e.textContent }));
    check(!aside.hidden && aside.text.includes(g.title), `#unreachable should name the group: ${JSON.stringify(aside)}`);
  },

  // Chrome itself deletes a group whose tabs are closed in a window that stays open. The
  // tracker cannot tell, so the row appears; deleting it must report "already gone".
  async S8(t) {
    const g = await makeGroup(t.ctx, { title: 'Tabs Closed Here', tabs: 2 });
    await sleep(SETTLE_MS);
    await expectInStore(t.udd, g.title, true, { why: 'precondition' });
    const tabsBefore = await t.ctx.sw(async () => (await chrome.tabs.query({})).length);
    await removeTabs(t.ctx, g.tabIds);
    await expectInStore(t.udd, g.title, false, { why: 'Chrome deletes a group whose tabs close while the window stays' });
    const baseline = await normalWindowCount(t.ctx);
    const page = await openSweep(t.ctx);
    await waitClosedRow(page, g.title);
    const end = await clickPrimary(page);
    await expectDone(page, end);
    check(/already gone/.test(end.summary), `summary should say the group was already gone: ${JSON.stringify(end.summary)}`);
    await sleep(SETTLE_MS);
    await expectInStore(t.udd, g.title, false, { timeout: 500, why: 'no copy of the group may be left saved' });
    await expectWindowCount(t.ctx, baseline, 'after the attempt');
    const tabsAfter = await t.ctx.sw(async () => (await chrome.tabs.query({})).length);
    check(tabsAfter === tabsBefore - 2 + 1, `the reopened tab should be closed again: ${tabsBefore} tabs before, ${tabsAfter} after (sweep.html adds one)`);
    const left = closedKeys(await storageAll(t.ctx));
    check(left.length === 0, `closed: keys left behind: ${JSON.stringify(left)}`);
  },

  // Two closed groups with the same name and color that share a page, as agents leave behind.
  // Deleting the older one must delete that one, not the newer group Chrome lists first.
  async S9(t) {
    const page = await openSweep(t.ctx);
    const baseline = await normalWindowCount(t.ctx);
    const url = (text) => 'data:text/html,' + encodeURIComponent(`<title>${text}</title><p>${text}</p>`);
    const shared = url('Twin shared page');
    const twin = async (own) => {
      const made = await t.ctx.sw(async (urls) => {
        const win = await chrome.windows.create({ url: urls[0], focused: false });
        const second = await chrome.tabs.create({ windowId: win.id, url: urls[1], active: false });
        const gid = await chrome.tabs.group({ tabIds: [win.tabs[0].id, second.id], createProperties: { windowId: win.id } });
        await chrome.tabGroups.update(gid, { title: 'Twin', color: 'blue' });
        return { windowId: win.id };
      }, [shared, url(own)]);
      await sleep(SETTLE_MS);
      await closeWindow(t.ctx, made.windowId);
      await sleep(SETTLE_MS);
    };
    await twin('Twin older page');
    await twin('Twin newer page');
    const twins = async () => {
      const records = await readStore(t.udd);
      const guids = records.filter((r) => r.kind === 'group' && r.title === 'Twin').map((r) => r.guid);
      // A saved tab names its group in field 2.5.1.
      const has = (text) => records.some((r) => r.kind === 'tab' && guids.some((g) => r.fields.includes('2.5.1=' + g)) &&
        r.fields.some((f) => f.includes(encodeURIComponent(text))));
      return { count: guids.length, older: has('Twin older page'), newer: has('Twin newer page') };
    };
    let saved;
    check(await waitFor(async () => (saved = await twins()).count === 2, { timeout: 6000, interval: 300 }), `precondition: two saved Twin groups, got ${JSON.stringify(saved)}`);
    const stored = await storageAll(t.ctx);
    const keyOf = (text) => closedKeys(stored).find((k) => stored[k].urls.some((u) => u.includes(encodeURIComponent(text))));
    const older = keyOf('Twin older page');
    const newer = keyOf('Twin newer page');
    check(older && newer && older !== newer, `both twins should be remembered separately: ${JSON.stringify(closedKeys(stored))}`);
    await page.click('#refresh');
    await waitClosedRow(page, 'Twin');
    // Closed rows start ticked. Untick the newer twin so only the older one is deleted.
    const box = `#closed > li[data-key="${newer.slice('closed:'.length)}"] input[type=checkbox]`;
    // Find and click in one step: a click on a row the list has just replaced changes nothing.
    const tick = () => page.evaluate((selector) => document.querySelector(selector).click(), box);
    await tick();
    check(await waitFor(() => page.$eval(box, (input) => !input.checked).catch(() => false), { timeout: 3000, interval: 150 }),
      `the newer twin could not be unticked; state=${JSON.stringify(await sweepState(page))} storage=${JSON.stringify(await storageAll(t.ctx))}`);
    const end = await clickPrimary(page);
    await expectDone(page, end);
    check(await waitFor(async () => (saved = await twins()).count === 1, { timeout: 6000, interval: 300 }), `one Twin should remain saved, got ${JSON.stringify(saved)}`);
    check(saved.newer && !saved.older, `the older twin should be the one deleted: ${JSON.stringify(saved)}`);
    await expectWindowCount(t.ctx, baseline, 'after deleting one twin');
    const left = closedKeys(await storageAll(t.ctx));
    check(left.length === 1 && left[0] === newer, `only the newer twin should still be remembered: ${JSON.stringify(left)}`);
    // The remaining twin is still listed and still deletable.
    await page.click('#refresh');
    await waitClosedRow(page, 'Twin');
    await tick();
    check(await waitFor(() => page.$eval(box, (input) => input.checked).catch(() => false), { timeout: 3000, interval: 150 }), 'the remaining twin could not be ticked');
    await expectDone(page, await clickPrimary(page));
    check(await waitFor(async () => (saved = await twins()).count === 0, { timeout: 6000, interval: 300 }), `no Twin should remain saved, got ${JSON.stringify(saved)}`);
    await expectWindowCount(t.ctx, baseline, 'after deleting the second twin');
    check(closedKeys(await storageAll(t.ctx)).length === 0, 'closed: keys left behind after both twins were deleted');
  },

  // A group that synced from another computer is saved in Chrome but was never open here, and no
  // extension API reports it. The page must not claim there is nothing to clean up, and must
  // point to the review that can list it. Wiping the tracker's note stands in for the sync.
  async S10(t) {
    const g = await makeGroup(t.ctx, { title: 'Synced From Elsewhere', tabs: 1, newWindow: true });
    await sleep(SETTLE_MS);
    await closeWindow(t.ctx, g.windowId);
    await sleep(SETTLE_MS);
    await forgetClosed(t.ctx);
    await expectInStore(t.udd, g.title, true, { why: 'precondition: saved in Chrome, unknown to Tab Sweep' });
    const page = await openSweep(t.ctx);
    const s = await sweepState(page);
    check(!rowFor(s.open, g.title) && !rowFor(s.closed, g.title), `precondition: the group should be unknown to the page: ${JSON.stringify(s)}`);
    check(!/no tab groups/i.test(s.summary), `summary claims there are no groups while Chrome has one saved: ${JSON.stringify(s.summary)}`);
    const pointer = await page.$eval('#helper a[href="review.html"]', (a) => a.checkVisibility()).catch(() => false);
    check(pointer, 'the page does not point to the review of every saved group');
  },

  // A closed group starts ticked. Filtered off screen it must be neither counted nor deleted.
  async S16(t) {
    const open = await makeGroup(t.ctx, { title: 'Filter Open', tabs: 2 });
    const closed = await makeGroup(t.ctx, { title: 'Filter Closed', tabs: 1, newWindow: true });
    await sleep(SETTLE_MS);
    await closeWindow(t.ctx, closed.windowId);
    await sleep(SETTLE_MS);
    const page = await openSweep(t.ctx);
    const before = await waitClosedRow(page, closed.title);
    check(rowFor(before.closed, closed.title).checked, 'precondition: the closed group starts ticked');
    await page.click('#filters [data-show="open"]');
    const label = () => page.$eval('#primary', (b) => b.textContent.trim());
    check((await sweepState(page)).primaryDisabled, `Delete is enabled by a hidden ticked group: "${await label()}"`);
    await page.click('#selectAll');
    check((await label()) === 'Delete 1 group', `select all counted a hidden group: "${await label()}"`);
    await expectDone(page, await clickPrimary(page));
    await expectInStore(t.udd, open.title, false, { why: 'the visible group was deleted' });
    await expectInStore(t.udd, closed.title, true, { why: 'the group hidden by the filter was kept' });
    await page.click('#filters [data-show="all"]');
    await waitClosedRow(page, closed.title);
  },

  // With file access on, Chrome's own list shows a group Tab Sweep never saw. Opening it (here by
  // restoring its window, which runs Chrome's "open saved group" code) deletes it, and a
  // look-alike an agent opens meanwhile is left alone.
  async S11(t) {
    const site = await startSite();
    try {
      const hidden = await makeSiteGroup(t.ctx, site.url, 'Claude', ['/one', '/two']);
      const other = await makeSiteGroup(t.ctx, site.url, 'Kept elsewhere', ['/three']);
      for (const g of [other, hidden]) await closeWindow(t.ctx, g.windowId);
      await sleep(SETTLE_MS);
      await forgetClosed(t.ctx);
      for (const g of [hidden, other]) await expectInStore(t.udd, g.title, true, { why: 'precondition' });
      const page = await openSweep(t.ctx);
      check((await sweepState(page)).closed.length === 0, 'precondition: both groups should be unknown before file access');
      await showSaved(page, t.udd);
      const s = await waitClosedRow(page, 'Claude');
      check(rowFor(s.closed, 'Kept elsewhere'), `the second hidden group is not listed: ${JSON.stringify(s)}`);
      check(s.closed.every((r) => r.checked === false), 'a group Tab Sweep never saw close must not start ticked');
      check(s.open.length === 0, `no group is open, but #open has rows: ${JSON.stringify(s.open)}`);

      await page.evaluate(() => [...document.querySelectorAll('#closed li')].find((li) => li.textContent.includes('Claude')).querySelector('input').click());
      await page.click('#primary');
      await waitMode(page, ['waiting'], 5000, 'after #primary with a saved group ticked');
      const twin = await makeSiteGroup(t.ctx, site.url, 'Claude', ['/other', '/pages']);
      await sleep(SETTLE_MS);
      check((await tabsInfo(t.ctx, twin.tabIds)).every((x) => x.exists && x.groupId === twin.gid), 'a different open group with the same name was touched');
      check((await sweepState(page)).mode === 'waiting', 'the look-alike ended the wait');

      await openSavedGroup(t.ctx, hidden.urls);
      await expectDone(page, await waitMode(page, ['done', 'error'], 15000, 'after the saved group was opened'));
      const left = await storeGroups(t.udd);
      check(left.filter((g) => g.title === 'Claude').length === 1, `only the look-alike should be left: ${JSON.stringify(left)}`);
      check(left.some((g) => g.title === 'Kept elsewhere'), 'the group that was not ticked is gone');
      check((await tabsInfo(t.ctx, twin.tabIds)).every((x) => x.exists && x.groupId === twin.gid), 'the look-alike was touched');
      check(closedKeys(await storageAll(t.ctx)).length === 0, 'the deleted group was remembered as closed');
    } finally {
      site.close();
    }
  },

  // Stop ends the wait and deletes nothing, and an empty list may say so once it is complete.
  async S12(t) {
    const site = await startSite();
    try {
      const page = await openSweep(t.ctx);
      await showSaved(page, t.udd);
      const empty = await waitMode(page, ['ready'], 5000, 'with nothing saved');
      check(/no tab groups/i.test(empty.summary), `a complete, empty list should say so: ${JSON.stringify(empty.summary)}`);
      const g = await makeSiteGroup(t.ctx, site.url, 'Leave me', ['/x']);
      await closeWindow(t.ctx, g.windowId);
      await sleep(SETTLE_MS);
      await forgetClosed(t.ctx);
      await page.click('#refresh');
      // The page was open when the group closed, so wait for the row from Chrome's list to replace the remembered one.
      await page.waitForSelector('#closed li[data-guid]', { timeout: 8000 });
      await page.click('#selectAll');
      await page.click('#primary');
      await waitMode(page, ['waiting'], 5000, 'after #primary');
      await page.click('#primary');
      const end = await waitMode(page, ['done'], 5000, 'after Stop');
      check(/^0 groups deleted/.test(end.summary), `Stop should report nothing deleted: ${JSON.stringify(end.summary)}`);
      await expectInStore(t.udd, 'Leave me', true, { why: 'Stop must not delete' });
      check(rowFor(end.closed, 'Leave me'), 'the group is no longer listed after Stop');
    } finally {
      site.close();
    }
  },

  // The pages of an old group often redirect, for example to a sign-in page, and may include a new tab.
  async S13(t) {
    const site = await startSite();
    try {
      const g = await makeSiteGroup(t.ctx, site.url, 'Moved', ['/a', '/b', 'chrome://newtab/']);
      await closeWindow(t.ctx, g.windowId);
      await sleep(SETTLE_MS);
      await forgetClosed(t.ctx);
      const page = await openSweep(t.ctx);
      await showSaved(page, t.udd);
      await waitClosedRow(page, 'Moved');
      await page.click('#selectAll');
      await page.click('#primary');
      await waitMode(page, ['waiting'], 5000, 'after #primary');
      site.redirect = true;
      await openSavedGroup(t.ctx, g.urls.filter((u) => u.startsWith('http')));
      await expectDone(page, await waitMode(page, ['done', 'error'], 15000, 'after the group opened and redirected'));
      await expectInStore(t.udd, 'Moved', false, { why: 'deleted as it opened' });
    } finally {
      site.close();
    }
  },

  // Two saved groups with the same name, color and pages: opening either one deletes one copy.
  async S15(t) {
    const site = await startSite();
    try {
      const first = await makeSiteGroup(t.ctx, site.url, 'Twin', ['/same']);
      const second = await makeSiteGroup(t.ctx, site.url, 'Twin', ['/same']);
      for (const g of [first, second]) await closeWindow(t.ctx, g.windowId);
      await sleep(SETTLE_MS);
      await forgetClosed(t.ctx);
      const page = await openSweep(t.ctx);
      await showSaved(page, t.udd);
      check((await sweepState(page)).closed.length === 2, 'both twins should be listed');
      await page.click('#selectAll');
      await page.click('#primary');
      await waitMode(page, ['waiting'], 5000, 'after #primary');
      for (const left of [1, 0]) {
        await openSavedGroup(t.ctx, first.urls);
        const ok = await waitFor(async () => (await storeGroups(t.udd)).length === left, { timeout: 8000, interval: 300 });
        check(ok, `${left} saved twins expected, store has ${JSON.stringify(await storeGroups(t.udd))}`);
      }
      const end = await waitMode(page, ['done', 'error'], 15000, 'after both twins were opened');
      await expectDone(page, end);
      check(/^2 groups deleted/.test(end.summary), `both should be reported: ${JSON.stringify(end.summary)}`);
    } finally {
      site.close();
    }
  },

  // A Web Store install starts with "Allow access to file URLs" off.
  async S14(t) {
    await t.relaunch({ detachable: true });
    const id = new URL(t.ctx.origin).host;
    // Changing the switch reloads the extension and closes its pages, so the settings page opens a new one.
    const visit = async (fileAccess, state) => {
      const settings = await t.ctx.browser.newPage();
      await settings.goto('chrome://extensions/');
      await sleep(800);
      await settings.evaluate((id, fileAccess, settle) => {
        const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        (async () => {
          await pause(500);
          // Without developer mode, Chrome disables an extension loaded from the command line when it reloads.
          await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
          await chrome.developerPrivate.updateExtensionConfiguration({ extensionId: id, fileAccess });
          await pause(settle);
          window.open(`chrome-extension://${id}/sweep.html`);
        })();
      }, id, fileAccess, SETTLE_MS);
      await t.ctx.unwatched(5000);
      const page = (await t.ctx.browser.pages()).find((p) => p.url() === `${t.ctx.origin}sweep.html`);
      check(page, 'Tab Sweep did not open after the switch changed');
      const found = await page.$eval('#files', (n) => ({ state: n.dataset.state, visible: n.checkVisibility() }));
      check(found.state === state && found.visible, `#files should show "${state}" with file access ${fileAccess}: ${JSON.stringify(found)}`);
      return page;
    };
    const page = await visit(false, 'switch');
    await page.click('#filesAction');
    const opened = await waitFor(async () => (await t.ctx.browser.pages()).some((p) => p.url() === `chrome://extensions/?id=${id}`));
    check(opened, 'the button did not open this extension’s settings page');
    await visit(true, 'grant');
  },

  async S5(t) {
    await t.ctx.sw(async () => chrome.storage.local.set({ settings: { auto: 'match', match: 'agent' } }));
    const baseline = await normalWindowCount(t.ctx);
    const agent = await makeGroup(t.ctx, { title: 'Agent run', tabs: 2, newWindow: true });
    const keep = await makeGroup(t.ctx, { title: 'Keep me', tabs: 2, newWindow: true });
    await sleep(SETTLE_MS);
    await expectInStore(t.udd, agent.title, true, { why: 'precondition' });
    await expectInStore(t.udd, keep.title, true, { why: 'precondition' });
    await closeWindow(t.ctx, agent.windowId);
    await closeWindow(t.ctx, keep.windowId);
    await expectInStore(t.udd, agent.title, false, { timeout: 8000, why: 'auto-sweep of a matching closed group, no page open' });
    await sleep(1500);
    await expectInStore(t.udd, keep.title, true, { timeout: 1000, why: 'non-matching group must be kept' });
    await expectWindowCount(t.ctx, baseline, 'after auto-sweep');
  },

  async S6(t) {
    const g = await makeGroup(t.ctx, { title: 'Survives Restart', tabs: 2 });
    await sleep(SETTLE_MS);
    await expectInStore(t.udd, g.title, true, { why: 'precondition' });
    await t.relaunch();
    await expectInStore(t.udd, g.title, true, { why: 'group still saved after restart' });
    const page = await openSweep(t.ctx);
    const s = await waitClosedRow(page, g.title);
    const row = rowFor(s.closed, g.title);
    check(row.checked === true, `#closed row should be CHECKED by default after restart; row=${JSON.stringify(row)}`);
    const end = await clickPrimary(page);
    await expectDone(page, end);
    await expectInStore(t.udd, g.title, false, { why: 'deleted after restart' });
  },

  async S7(t) {
    const g = await makeGroup(t.ctx, { title: 'Leave Me Alone', tabs: 2 });
    await sleep(SETTLE_MS);
    await expectInStore(t.udd, g.title, true, { why: 'precondition' });
    const page = await openSweep(t.ctx);
    const s = await sweepState(page);
    const row = (s.open || []).find((r) => r.id === String(g.gid));
    check(row, `#open has no row for "${g.title}"; state=${JSON.stringify(s)}`);
    check(row.checked === false, 'open row should be unchecked by default');
    check(s.primaryDisabled === true, `#primary should be disabled with nothing ticked (disabled=${s.primaryDisabled})`);
    await page.evaluate(() => document.querySelector('#primary')?.click());
    await sleep(1500);
    const after = await sweepState(page);
    check(after.mode === 'ready', `mode changed to "${after.mode}" after clicking a disabled #primary`);
    await expectInStore(t.udd, g.title, true, { timeout: 500, why: 'nothing ticked, store must be unchanged' });
    const tabs = await tabsInfo(t.ctx, g.tabIds);
    check(tabs.every((x) => x.exists && x.groupId === g.gid), `group tabs changed: ${JSON.stringify(tabs)}`);
  },
};

// Diagnostics printed with a failure (best effort; the browser may be gone).
export async function diagnostics(t) {
  const out = [];
  out.push('store dump:\n' + (await formatStore(t.udd).catch((e) => '  (store read failed: ' + e.message + ')')));
  if (t.ctx && !t.ctx.closed) {
    try {
      const pages = (await t.ctx.browser.pages()).filter((p) => p.url().startsWith(t.ctx.origin + 'sweep.html'));
      for (const p of pages) out.push('sweep.html state: ' + JSON.stringify(await sweepState(p)));
    } catch (e) {
      out.push('sweep.html state: unavailable (' + e.message + ')');
    }
    try {
      out.push('chrome.storage.local: ' + JSON.stringify(await storageAll(t.ctx)).slice(0, 1500));
      const wins = await t.ctx.sw(async () =>
        (await chrome.windows.getAll({ populate: true })).map((w) => ({
          id: w.id,
          type: w.type,
          tabs: w.tabs.map((x) => `${x.id}:g${x.groupId}:${(x.url || x.pendingUrl || '').slice(0, 60)}`),
        })),
      );
      out.push('windows: ' + JSON.stringify(wins));
    } catch (e) {
      out.push('worker state: unavailable (' + e.message + ')');
    }
  }
  return out.join('\n');
}

