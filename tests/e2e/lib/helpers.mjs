// Scenario helpers: setup through the extension's service worker, and the sweep.html
// DOM contract (body[data-mode], #open, #closed, #selectAll, #closeTabs, #primary,
// #summary, #refresh).
import { sleep, waitFor } from './browser.mjs';
import { groupInStore } from './store.mjs';

export class AssertionFailure extends Error {}

export function check(cond, message) {
  if (!cond) throw new AssertionFailure(message);
}

// Contract: the worker only tracks groups it has seen open; give it time.
export const SETTLE_MS = 1500;

// ---------- setup in the service worker ----------
export async function makeGroup(ctx, { title, tabs = 2, newWindow = false, windowId } = {}) {
  return ctx.sw(
    async ({ title, tabs, newWindow, windowId }) => {
      const url = (i) => 'data:text/html,' + encodeURIComponent(`<title>${title} tab ${i}</title><p>${title} ${i}</p>`);
      const ids = [];
      let winId = windowId;
      if (newWindow) {
        const win = await chrome.windows.create({ url: url(0), focused: false });
        winId = win.id;
        ids.push(win.tabs[0].id);
      }
      for (let i = ids.length; i < tabs; i++) ids.push((await chrome.tabs.create({ windowId: winId, url: url(i), active: false })).id);
      const gid = await chrome.tabs.group({ tabIds: ids, createProperties: { windowId: winId } });
      await chrome.tabGroups.update(gid, { title });
      return { gid, tabIds: ids, windowId: winId, title };
    },
    { title, tabs, newWindow, windowId: windowId ?? ctx.mainWindowId },
  );
}

export async function tabsInfo(ctx, ids) {
  return ctx.sw(async (ids) => {
    const out = [];
    for (const id of ids) {
      try {
        const t = await chrome.tabs.get(id);
        out.push({ id, exists: true, groupId: t.groupId, windowId: t.windowId });
      } catch {
        out.push({ id, exists: false });
      }
    }
    return out;
  }, ids);
}

export async function normalWindowCount(ctx) {
  return ctx.sw(async () => (await chrome.windows.getAll({ windowTypes: ['normal'] })).length);
}

export async function storageAll(ctx) {
  return ctx.sw(async () => (chrome.storage ? chrome.storage.local.get(null) : { '(chrome.storage unavailable)': true }));
}

export async function closeWindow(ctx, windowId) {
  await ctx.sw(async (id) => chrome.windows.remove(id), windowId);
}

export async function removeTabs(ctx, ids) {
  await ctx.sw(async (ids) => chrome.tabs.remove(ids), ids);
}

// ---------- store waits ----------
export async function expectInStore(udd, title, present, { timeout = 6000, why = '' } = {}) {
  const ok = await waitFor(async () => (await groupInStore(udd, title)) === present, { timeout, interval: 300 });
  check(ok, `store: group "${title}" expected ${present ? 'PRESENT' : 'GONE'} within ${timeout} ms${why ? ' (' + why + ')' : ''}`);
}

// ---------- sweep.html ----------
// Opens sweep.html as a normal tab in the main window (so no window is added) and waits for mode "ready".
export async function openSweep(ctx) {
  const url = ctx.origin + 'sweep.html';
  const tab = await ctx.sw(async (a) => chrome.tabs.create({ windowId: a.windowId, url: a.url, active: true }), {
    windowId: ctx.mainWindowId,
    url,
  });
  const target = await ctx.browser
    .waitForTarget((t) => t.type() === 'page' && t.url().startsWith(url), { timeout: 10000 })
    .catch(() => null);
  if (!target) {
    const info = await ctx.sw(async (id) => chrome.tabs.get(id).then((t) => ({ url: t.url, pendingUrl: t.pendingUrl, status: t.status, title: t.title })), tab.id).catch((e) => String(e));
    throw new AssertionFailure(`sweep.html did not open as a page (tab: ${JSON.stringify(info)})`);
  }
  const page = await target.page();
  page.sweepTabId = tab.id;
  await waitMode(page, ['ready'], 15000, 'after load');
  return page;
}

export async function waitMode(page, modes, timeout, when) {
  const ok = await page
    .waitForFunction((m) => m.includes(document.body?.dataset.mode), { timeout, polling: 100 }, modes)
    .then(() => true)
    .catch(() => false);
  if (!ok) {
    const s = await sweepState(page).catch((e) => ({ error: String(e) }));
    throw new AssertionFailure(`sweep.html mode expected ${modes.join('|')} ${when} within ${timeout} ms; state=${JSON.stringify(s)}`);
  }
  return sweepState(page);
}

export async function sweepState(page) {
  return page.evaluate(() => {
    const rows = (sel, attr) =>
      [...document.querySelectorAll(`${sel} > li`)].map((li) => {
        const cb = li.querySelector('input[type=checkbox]');
        return {
          [attr]: li.dataset[attr],
          title: li.textContent.trim().replace(/\s+/g, ' '),
          checked: cb ? cb.checked : null,
          disabled: cb ? cb.disabled : null,
        };
      });
    const q = (s) => document.querySelector(s);
    return {
      url: location.href,
      mode: document.body?.dataset.mode,
      summary: q('#summary')?.textContent.trim() ?? null,
      open: q('#open') ? rows('#open', 'id') : null,
      closed: q('#closed') ? rows('#closed', 'key') : null,
      selectAll: q('#selectAll') ? q('#selectAll').checked : null,
      closeTabs: q('#closeTabs') ? q('#closeTabs').checked : null,
      primaryDisabled: q('#primary') ? q('#primary').disabled : null,
    };
  });
}

// Title text match: the row text contains the group title.
export const rowFor = (rows, title) => (rows || []).find((r) => r.title.includes(title));

export async function clickPrimary(page) {
  check(await page.$('#primary'), 'sweep.html has no #primary button');
  await page.click('#primary');
  return waitMode(page, ['done', 'error'], 30000, 'after #primary');
}

export async function expectDone(page, state) {
  check(state.mode === 'done', `sweep.html mode is "${state.mode}" after delete, expected "done"; summary=${JSON.stringify(state.summary)}`);
  check(state.summary && state.summary.length > 0, 'sweep.html #summary is empty after delete');
}

export { sleep, waitFor };
