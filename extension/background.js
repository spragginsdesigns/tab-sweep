import {closedCandidate, deleteClosedGroup, listOpenGroups, matchesRule, sameGroup, sessionPlan} from "./sweep-core.mjs";

const page = chrome.runtime.getURL("sweep.html");
const closedAccess = {permissions: ["tabs", "sessions"]};

chrome.action.onClicked.addListener(async () => {
  const [open] = await chrome.runtime.getContexts({documentUrls: [page], contextTypes: ["TAB"]});
  if (open && open.tabId >= 0) {
    await chrome.windows.update(open.windowId, {focused: true});
    await chrome.tabs.update(open.tabId, {active: true});
    await chrome.tabs.sendMessage(open.tabId, {action: "changed"}).catch(() => {});
  } else {
    await chrome.tabs.create({url: page});
  }
});

// Chrome can deliver several events at once. Handle them one at a time so a snapshot never
// overwrites the record a removal is about to read, and two deletions never overlap.
let queue = Promise.resolve();
function enqueue(job) {
  const run = queue.then(beginSession).then(job);
  queue = run.catch(error => console.warn("Tab Sweep:", error));
  return run;
}
const refreshPages = () => chrome.runtime.sendMessage({action: "changed"}).catch(() => {});
const normalWindows = () => chrome.windows.getAll({windowTypes: ["normal"]});
// The page and this worker both delete groups. The mark tells the tracker a removal is ours.
const mark = id => chrome.storage.session.set({["sweeping:" + id]: true});

// The first job after Chrome starts sorts out what the last session left behind.
// Session storage is empty at that point, which is how a new session is recognized.
async function beginSession() {
  if ((await chrome.storage.session.get("started")).started) return;
  await chrome.storage.session.set({started: true});
  const {live = {}, settings, ...stored} = await chrome.storage.local.get(null);
  const openIds = chrome.tabGroups ? (await chrome.tabGroups.query({})).map(group => group.id) : [];
  const plan = sessionPlan(live, openIds, stored, Date.now(), () => crypto.randomUUID());
  if (plan.remove.length) await chrome.storage.local.remove(plan.remove);
  await chrome.storage.local.set({live: plan.live, ...plan.set});
}

// `live` remembers what each open group contains, because Chrome reports nothing about a
// group once it has closed.
async function snapshot() {
  if (!chrome.tabGroups) return;
  const {live = {}, ...stored} = await chrome.storage.local.get(null);
  const open = await listOpenGroups(chrome);
  let changed = false;
  for (const group of open) {
    const entry = {title: group.title, color: group.color, windowId: group.windowId, tabIds: group.tabIds, urls: group.urls};
    // Storage hands keys back in its own order, so compare field by field.
    changed ||= !live[group.id] || Object.keys(entry).some(field => String(live[group.id][field]) !== String(entry[field]));
    live[group.id] = entry;
  }
  // Chrome restored the last session, so a group that was open at quit is open again.
  const restored = Object.entries(stored)
    .filter(([name, value]) => name.startsWith("closed:") && value.via === "quit" && open.some(group => sameGroup(group, value)))
    .map(([name]) => name);
  if (restored.length) await chrome.storage.local.remove(restored);
  if (!changed && !restored.length) return;
  await chrome.storage.local.set({live});
  // An open review page shows tab counts, and a group is only deleted as it was reviewed.
  refreshPages();
}

async function remember(candidate) {
  await chrome.storage.local.set({["closed:" + candidate.key]: candidate});
  refreshPages();
}

async function groupRemoved(group) {
  const flag = "sweeping:" + group.id;
  const [{live = {}}, marks] = await Promise.all([chrome.storage.local.get("live"), chrome.storage.session.get(flag)]);
  const entry = live[group.id];
  delete live[group.id];
  await chrome.storage.local.set({live});
  if (marks[flag]) return chrome.storage.session.remove(flag);
  if (!(await chrome.permissions.contains(closedAccess))) return;
  // A window whose last tabs were just closed takes a moment to go away. Whether it stays
  // decides what Chrome did with the group, so look once things have settled.
  await new Promise(resolve => setTimeout(resolve, 300));
  const [tabs, windows] = await Promise.all([chrome.tabs.query({}), normalWindows()]);
  const candidate = closedCandidate(entry, tabs.map(tab => tab.id), {
    key: crypto.randomUUID(),
    now: Date.now(),
    via: windows.some(window => window.id === entry?.windowId) ? "tabs" : "window"
  });
  if (!candidate) return;
  await remember(candidate);
  const {settings} = await chrome.storage.local.get("settings");
  if (matchesRule(candidate.title, settings)) {
    // Give Chrome a moment to record the closed tabs before asking for them back.
    setTimeout(() => enqueue(() => autoSweep(candidate.key)), 500);
  }
}

// Deletes one remembered group. Always answers with {status} or {error}, never throws.
async function sweepClosed(key, keepTabIds = []) {
  const name = "closed:" + key;
  const candidate = (await chrome.storage.local.get(name))[name];
  if (!candidate) return {status: "deleted"}; // already removed by an earlier request
  try {
    if ((await listOpenGroups(chrome)).some(group => sameGroup(group, candidate))) {
      throw Object.assign(new Error("A group with this name and these pages is open. Delete that one under Open now."), {code: "open"});
    }
    const outcome = await deleteClosedGroup(chrome, candidate, {beforeUngroup: mark, keepTabIds});
    await chrome.storage.local.remove(name);
    return outcome;
  } catch (error) {
    // One automatic attempt per group. After a failure it waits in the review page.
    await chrome.storage.local.set({[name]: {...candidate, autoTried: true, missing: error.code === "missing" || candidate.missing}});
    return {error: {code: error.code || "failed", message: error.message}};
  } finally {
    refreshPages();
  }
}

async function autoSweep(key) {
  // With no window left, Chrome is quitting or idle. Reopening a group now would bring it back.
  if (!(await normalWindows()).length) return;
  const outcome = await sweepClosed(key);
  if (outcome.error) console.warn("Tab Sweep left a closed group for review:", outcome.error.message);
}

// Groups closed along with the last window wait here until Chrome has a window again.
async function sweepWaiting() {
  const {settings, ...stored} = await chrome.storage.local.get(null);
  for (const [name, candidate] of Object.entries(stored)) {
    if (name.startsWith("closed:") && candidate.via !== "quit" && !candidate.autoTried && matchesRule(candidate.title, settings)) {
      await autoSweep(candidate.key);
    }
  }
}

let attached = false;
function attach() {
  // tabGroups is an optional permission, so its events exist only after it is granted.
  if (attached || !chrome.tabGroups) return;
  attached = true;
  for (const event of ["onCreated", "onUpdated", "onMoved"]) {
    chrome.tabGroups[event].addListener(() => enqueue(snapshot));
  }
  chrome.tabGroups.onRemoved.addListener(group => enqueue(() => groupRemoved(group)));
  enqueue(snapshot);
}

chrome.runtime.onStartup.addListener(() => enqueue(snapshot));
chrome.runtime.onInstalled.addListener(() => enqueue(snapshot));
chrome.permissions.onAdded.addListener(() => { attach(); enqueue(snapshot); });
chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (change.groupId !== undefined || (change.url && tab.groupId >= 0)) enqueue(snapshot);
});
// A tab closed out of a group changes what that group holds, in Chrome's saved copy too.
chrome.tabs.onRemoved.addListener((id, removal) => {
  if (!removal.isWindowClosing) enqueue(snapshot);
});
chrome.windows.onCreated.addListener(window => {
  if (window.type === "normal") setTimeout(() => enqueue(sweepWaiting), 1500);
});
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.action === "wake") {
    attach();
    enqueue(snapshot).then(() => respond({tracking: attached}), () => respond({tracking: attached}));
    return true;
  }
  if (message.action === "deleteClosed") {
    const keep = sender.tab ? [sender.tab.id] : [];
    enqueue(() => sweepClosed(message.key, keep)).then(respond, error => respond({error: {code: "failed", message: error.message}}));
    return true;
  }
});
attach();
