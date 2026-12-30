// Deletes saved tab groups through Chrome's extension APIs. No menus, pointer or keyboard.
// Removing every tab from a group deletes its saved copy. A closed group has to be reopened
// first, which Chrome only allows through an entry in its Recently closed list.
// Every function takes the chrome API object so the tests can pass a stand-in.

export const MAX_SESSIONS = 25; // chrome.sessions.MAX_SESSION_RESULTS
const GENERIC = new Set(["about:blank", "chrome://newtab/", "chrome://new-tab-page/"]);

export class SweepError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(read, timeout, step = 40) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await read();
    if (value || Date.now() >= deadline) return value;
    await pause(step);
  }
}
const groupOrNull = (api, id) => api.tabGroups.get(id).catch(() => null);
const address = tab => tab.url || tab.pendingUrl || "";
const sameLook = (a, b) => (a.title || "") === (b.title || "") && a.color === b.color;
const sameIds = (a, b) => a.length === b.length && a.every(id => b.includes(id));
const MONTH = 30 * 24 * 60 * 60 * 1000;

// Same name, color and exactly the same pages.
export function sameGroup(a, b) {
  const pages = new Set(a.urls);
  const other = new Set(b.urls);
  return sameLook(a, b) && pages.size === other.size && [...pages].every(url => other.has(url));
}

// Tab URLs are present only with the optional "tabs" permission.
export async function listOpenGroups(api) {
  const [groups, tabs] = await Promise.all([api.tabGroups.query({}), api.tabs.query({})]);
  const members = new Map(groups.map(group => [group.id, []]));
  for (const tab of tabs) members.get(tab.groupId)?.push(tab);
  return groups.map(group => ({
    id: group.id,
    title: group.title || "",
    color: group.color,
    shared: Boolean(group.shared),
    windowId: group.windowId,
    tabIds: members.get(group.id).map(tab => tab.id),
    urls: members.get(group.id).map(address).filter(Boolean)
  }));
}

async function ungroupAndVerify(api, groupId, options) {
  const {closeTabs = true, keepTabIds = [], alsoClose = [], beforeUngroup, timeout = 1500} = options;
  // Only the tabs the caller checked. A tab that joins the group after that keeps it alive.
  const tabIds = options.tabIds || (await api.tabs.query({groupId})).map(tab => tab.id);
  if (beforeUngroup) await beforeUngroup(groupId);
  if (tabIds.length) await api.tabs.ungroup(tabIds);
  // Chrome removes the group, and its saved copy, when the last tab leaves it.
  const gone = await until(async () => !(await groupOrNull(api, groupId)), timeout);
  if (!gone) throw new SweepError("stuck", "Chrome kept this group. Refresh and try again.");
  let closed = 0;
  if (closeTabs) {
    const targets = [...new Set([...tabIds, ...alsoClose])].filter(id => !keepTabIds.includes(id));
    const results = await Promise.allSettled(targets.map(id => api.tabs.remove(id)));
    closed = results.filter(result => result.status === "fulfilled").length;
  }
  return {status: "deleted", tabs: tabIds.length, closed};
}

// `target` is the row the person reviewed. A group that changed since then is left alone.
export async function deleteOpenGroup(api, target, options = {}) {
  const current = await groupOrNull(api, target.id);
  if (!current) return {status: "gone", tabs: 0, closed: 0};
  if (current.shared) {
    throw new SweepError("shared", "This group is shared. Delete it from Chrome so the people in it are asked first.");
  }
  const tabIds = (await api.tabs.query({groupId: current.id})).map(tab => tab.id);
  // A tab added since the review, by the person or an agent still working, was never agreed to.
  if (!sameLook(current, target) || (target.tabIds && !sameIds(tabIds, target.tabIds))) {
    throw new SweepError("changed", "This group changed after you reviewed it. Refresh and check it again.");
  }
  return ungroupAndVerify(api, current.id, {...options, tabIds});
}

// Recently closed tabs that can bring the group back, best first. A group that closed with its
// window left every one of its pages in that window's entry, so a closed window holding only
// some of them belongs to a different group. Agents reuse names and localhost, so a page that
// few closed tabs share is tried before a common one, and blank pages last.
export function findSessionTabs(sessions, urls) {
  const wanted = new Set(urls);
  const shared = new Map();
  const found = [];
  for (const session of sessions) {
    const tabs = session.tab ? [session.tab] : session.window?.tabs || [];
    for (const tab of tabs) shared.set(tab.url, (shared.get(tab.url) || 0) + 1);
    if (session.window && ![...wanted].every(url => tabs.some(tab => tab.url === url))) continue;
    for (const tab of tabs) {
      if (tab.sessionId && wanted.has(tab.url)) found.push({sessionId: tab.sessionId, url: tab.url, generic: GENERIC.has(tab.url)});
    }
  }
  return found.sort((a, b) => a.generic - b.generic || shared.get(a.url) - shared.get(b.url)).map(tab => tab.sessionId);
}

// Splits remembered closed groups by what can still be done with them. A remembered group with
// an identical open twin is hidden, not dropped: Chrome may hold both, and only one is open.
export function reconcile(candidates, open, sessions) {
  const result = {reachable: [], unreachable: [], hidden: []};
  for (const candidate of candidates) {
    if (open.some(group => sameGroup(group, candidate))) result.hidden.push(candidate);
    else if (!candidate.missing && findSessionTabs(sessions, candidate.urls).length) result.reachable.push(candidate);
    else result.unreachable.push(candidate);
  }
  return result;
}

// Restoring one closed tab makes Chrome reopen its whole saved group, which can then be deleted.
// Only a group that did not exist before the restore and holds exactly the remembered pages is
// touched, and only the tab this call restored is closed, so nothing the person or another
// agent has open is affected, and neither is a different closed group with the same name.
export async function deleteClosedGroup(api, candidate, options = {}) {
  // Reopening a group moves focus to it. Put the person back where they were afterwards.
  const [active] = await api.tabs.query({active: true, lastFocusedWindow: true}).catch(() => []);
  try {
    return await reopenAndDelete(api, candidate, options);
  } finally {
    if (active) {
      await api.tabs.update(active.id, {active: true}).catch(() => {});
      await api.windows.update(active.windowId, {focused: true}).catch(() => {});
    }
  }
}

async function reopenAndDelete(api, candidate, options) {
  const {attempts = 3, settle = 800} = options;
  const sessions = await api.sessions.getRecentlyClosed({maxResults: MAX_SESSIONS});
  const sessionIds = findSessionTabs(sessions, candidate.urls);
  if (!sessionIds.length) {
    throw new SweepError("unreachable", "This group has left Chrome’s Recently closed list. Reopen it from Chrome’s Tab groups menu, then delete it here.");
  }
  const wanted = new Set(candidate.urls);
  const pagesOf = tabs => ({title: candidate.title, color: candidate.color, urls: tabs.map(address).filter(Boolean)});
  for (const sessionId of sessionIds.slice(0, attempts)) {
    const known = new Set((await api.tabGroups.query({})).map(group => group.id));
    const before = new Set((await api.tabs.query({})).map(tab => tab.id));
    // Chrome can reject this call after it has already restored the tab.
    const restored = await api.sessions.restore(sessionId).catch(() => null);
    const restoredId = restored?.tab?.id;
    const found = await until(async () => {
      if (restoredId !== undefined) {
        const tab = await api.tabs.get(restoredId).catch(() => null);
        if (!tab) return {};
        if (tab.groupId < 0) return null;
        // Joining a group that was already open means this tab was not the closed group's.
        return known.has(tab.groupId) ? {} : {group: await groupOrNull(api, tab.groupId)};
      }
      // Without the restored tab to follow, accept only one new group made of new tabs that
      // hold exactly the remembered pages.
      const fresh = [];
      for (const group of await api.tabGroups.query({})) {
        if (known.has(group.id) || !sameLook(group, candidate)) continue;
        const tabs = await api.tabs.query({groupId: group.id});
        if (tabs.every(tab => !before.has(tab.id)) && sameGroup(candidate, pagesOf(tabs))) fresh.push(group);
      }
      return fresh.length === 1 ? {group: fresh[0]} : null;
    }, settle);
    const group = found?.group;
    if (!group) {
      // That closed tab came back on its own. Close it again and try the next match.
      if (restoredId !== undefined) {
        await api.tabs.remove(restoredId).catch(() => {});
        continue;
      }
      // Chrome rejected the restore, so there is no tab to follow. Close the one new loose tab
      // that can only be ours and stop, instead of reopening more tabs blind.
      const strays = (await api.tabs.query({})).filter(tab => !before.has(tab.id) && tab.groupId < 0 && wanted.has(address(tab)));
      if (strays.length === 1) await api.tabs.remove(strays[0].id).catch(() => {});
      break;
    }
    // Chrome adds the saved tabs alongside the restored one. Wait until they have arrived.
    const expected = candidate.urls.length + (restoredId === undefined ? 0 : 1);
    let members = [];
    await until(async () => {
      members = await api.tabs.query({groupId: group.id});
      return members.length >= expected && sameGroup(candidate, pagesOf(members));
    }, settle);
    const copy = restoredId !== undefined && members.every(tab => tab.id === restoredId);
    // Two closed groups can share a name, a color and a page. Only the remembered pages prove
    // which one Chrome reopened.
    if (group.shared || !sameLook(group, candidate) || (!copy && !sameGroup(candidate, pagesOf(members)))) {
      throw new SweepError("mismatch", "Chrome reopened “" + (group.title || "Unnamed group") + "” with different pages. It was left open for you to check.");
    }
    const outcome = await ungroupAndVerify(api, group.id, {
      ...options, closeTabs: true, tabIds: members.map(tab => tab.id), alsoClose: restoredId === undefined ? [] : [restoredId]
    });
    if (!copy) return outcome;
    // Only the restored tab came back, in a new group of its own: the saved group did not
    // reopen. That new group is deleted again above. Where the window stayed open, Chrome
    // had already deleted the saved group when its tabs closed.
    if (candidate.via === "tabs") return {status: "gone"};
    throw new SweepError("missing", "Chrome brought back one tab instead of this group. If the group is still in Chrome’s Tab groups menu, reopen it there and delete it under Open now.");
  }
  throw new SweepError("missing", "Chrome didn’t bring this group back from Recently closed. It may already be deleted.");
}

// Chrome won't let an extension open a saved group it can't find in Recently closed. The person
// opens it instead. Returns the group they just opened if it is one of `targets`: it wasn't open
// before, and its name, color and pages all match, so a new group an agent makes is never taken.
export async function findOpened(api, targets, known) {
  for (const group of await listOpenGroups(api)) {
    if (known.has(group.id) || group.shared) continue;
    const target = targets.find(item => group.tabIds.length >= item.urls.length && sameGroup(item, group));
    if (target) return {target, group};
  }
  return null;
}

// settings.auto is "off", "match" (the title contains a listed fragment) or "all".
export function matchesRule(title, settings = {}) {
  if (settings.auto === "all") return true;
  if (settings.auto !== "match") return false;
  const name = (title || "").toLowerCase();
  return (settings.match || "").split(/[,\n]/).map(part => part.trim().toLowerCase())
    .filter(Boolean).some(part => name.includes(part));
}

// Decides whether a group that left the tab strip is still saved in Chrome.
// `entry` is the last snapshot of it, `openTabIds` the tabs that exist now.
export function closedCandidate(entry, openTabIds, details) {
  if (!entry?.urls?.length) return null;
  const open = new Set(openTabIds);
  // Its tabs are still open, so they were ungrouped and Chrome deleted the saved copy.
  if (entry.tabIds.some(id => open.has(id))) return null;
  return {key: details.key, title: entry.title || "", color: entry.color, urls: entry.urls, closedAt: details.now, via: details.via};
}

// Runs once per browser session. Groups that were open when Chrome last quit stay saved, so
// they become remembered groups. Nothing left over from an earlier session is deleted
// automatically, and notes older than a month are dropped.
export function sessionPlan(live, openIds, stored, now, makeKey) {
  const open = new Set(openIds.map(String));
  const plan = {live: {}, set: {}, remove: []};
  for (const [name, value] of Object.entries(stored)) {
    if (!name.startsWith("closed:")) continue;
    if (now - value.closedAt > MONTH) plan.remove.push(name);
    else if (!value.autoTried) plan.set[name] = {...value, autoTried: true};
  }
  for (const [id, entry] of Object.entries(live)) {
    if (open.has(id)) {
      plan.live[id] = entry; // the extension restarted, Chrome did not
      continue;
    }
    const candidate = closedCandidate(entry, [], {key: makeKey(), now, via: "quit"});
    if (candidate) plan.set["closed:" + candidate.key] = candidate;
  }
  return plan;
}
