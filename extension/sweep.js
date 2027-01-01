import {deleteOpenGroup, findOpened, listOpenGroups, MAX_SESSIONS, reconcile, sameGroup, SweepError} from "./sweep-core.mjs";
import {fileAccess, findProfile, isThisProfile, profileUrl, readSavedGroups, unlisted} from "./saved-groups.mjs";

const el = Object.fromEntries([...document.querySelectorAll("[id]")].map(node => [node.id, node]));
const groupAccess = {permissions: ["tabGroups"]};
const closedAccess = {permissions: ["tabs", "sessions"]};
const savedAccess = {origins: ["file:///*"]};
const count = n => n + (n === 1 ? " group" : " groups");
const tabCount = n => n + (n === 1 ? " tab" : " tabs");
const named = group => group.title || "Unnamed group";
// Tells the background tracker that this page, not the person, is removing the group.
const mark = id => chrome.storage.session.set({["sweeping:" + id]: true});
const hints = {
  off: "Closed groups wait in the list. Chrome only lets extensions reach its 25 most recently closed tabs, so delete them soon after they close.",
  match: "A group with a matching name is deleted about a second after it closes. Chrome reopens it for an instant to remove it.",
  all: "Every group is deleted about a second after it closes, including groups you meant to keep for later."
};

const self = await chrome.tabs.getCurrent();
const choice = new Map(); // what the person ticked, kept across refreshes
let rows = [];
let busy = false;
let version = 0;
let stopWaiting; // set while the person is opening saved groups for Tab Sweep to delete
let profile; // this profile's folder, once found
let complete = false; // whether the lists hold every group Chrome has saved
let filter = "all"; // which list is on screen: all, open or closed
let result; // the outcome of the last sweep, shown until the person or the lists change
// A group hidden by the filter is never counted or deleted, so Delete only acts on what is on screen.
const shown = entry => filter === "all" || (entry.kind === "open") === (filter === "open");
const listed = () => rows.map(entry => entry.id).join();

function show(mode, summary, notice = "") {
  document.body.dataset.mode = mode;
  el.summary.textContent = summary;
  el.notice.textContent = notice;
  el.notice.hidden = !notice;
  el.notice.dataset.error = String(mode === "error");
  el.live.textContent = [summary, notice].filter(Boolean).join(". ");
}

function ago(time) {
  const minutes = Math.round((Date.now() - time) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + " min ago";
  const hours = Math.round(minutes / 60);
  return hours < 24 ? hours + (hours === 1 ? " hour ago" : " hours ago") : Math.round(hours / 24) + " d ago";
}

const idField = {open: "id", closed: "key", saved: "guid"};
function row(kind, item, note, disabled = false) {
  const id = kind + ":" + item[idField[kind]];
  const li = document.createElement("li");
  li.dataset[idField[kind]] = item[idField[kind]];
  const label = document.createElement("label");
  label.className = "pick";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.disabled = disabled;
  // Closed groups are what gets left behind, so they start ticked. Open groups may be in use, and
  // a saved group Tab Sweep never saw close may be one the person keeps on purpose.
  box.checked = !disabled && (choice.get(id) ?? kind === "closed");
  box.addEventListener("change", () => { choice.set(id, box.checked); result = undefined; update(); });
  const dot = document.createElement("span");
  dot.className = "dot";
  dot.dataset.color = item.color;
  dot.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.className = "text";
  const name = document.createElement("bdi");
  name.textContent = name.title = named(item);
  const detail = document.createElement("small");
  detail.textContent = note;
  text.append(name, detail);
  const tabs = (item.tabIds || item.urls || []).length;
  const size = document.createElement("span");
  size.className = "pill";
  size.textContent = tabCount(tabs);
  label.append(box, dot, text, size);
  li.append(label);
  rows.push({kind, item, box, id, tabs});
  return li;
}

function update() {
  const usable = rows.filter(entry => !entry.box.disabled && shown(entry));
  const picked = usable.filter(entry => entry.box.checked);
  el.selectAll.disabled = busy || !usable.length;
  el.selectAll.checked = usable.length > 0 && picked.length === usable.length;
  el.selectAll.indeterminate = picked.length > 0 && picked.length < usable.length;
  el.primary.disabled = !stopWaiting && (busy || !picked.length);
  el.primaryLabel.textContent = stopWaiting ? "Stop" : busy ? "Deleting…" : picked.length ? "Delete " + count(picked.length) : "Delete groups";
  el.refresh.disabled = busy;
  el.closeTabs.disabled = busy || !picked.some(entry => entry.kind === "open");
  el.picked.textContent = picked.length + " selected";
  el.effect.textContent = picked.length ? "If tab group sync is on, these groups are also deleted from your other devices." :
    "Select one or more tab groups to delete them in one sweep.";
  for (const entry of rows) entry.box.disabled ||= busy;
  const open = rows.filter(entry => entry.kind === "open").length;
  const closed = rows.length - open;
  const visible = rows.filter(shown);
  const tabsIn = entries => entries.reduce((sum, entry) => sum + entry.tabs, 0);
  el.openStat.textContent = el.openCount.textContent = open;
  el.closedStat.textContent = el.closedCount.textContent = closed;
  el.tabStat.textContent = tabsIn(rows);
  el.shown.textContent = count(visible.length) + " · " + tabCount(tabsIn(visible));
  el.openCard.hidden = filter === "closed";
  el.closedCard.hidden = filter === "open";
  for (const button of el.filters.children) {
    button.disabled = busy;
    button.setAttribute("aria-pressed", String(button.dataset.show === filter));
    button.lastElementChild.textContent = "(" + {all: rows.length, open, closed}[button.dataset.show] + ")";
  }
  if (busy || result) return;
  // Without Chrome's own list, no rows only means Tab Sweep knows of no groups.
  show("ready", rows.length ? open + " open · " + closed + " closed and still saved" :
    complete ? "No tab groups to clean up" : "No groups Tab Sweep can see");
}

// Finds the folder of the profile this page runs in, by a marker only its own storage holds.
async function locate(path) {
  const os = (await chrome.runtime.getPlatformInfo()).os;
  const marker = crypto.randomUUID();
  await chrome.storage.local.set({marker});
  if (path && await isThisProfile(fileAccess, path, chrome.runtime.id, marker)) return path;
  return findProfile(fileAccess, os, chrome.runtime.id, marker);
}

// Chrome's own list of saved groups, or what still has to happen before it can be read.
async function readSaved(path) {
  if (!(await chrome.extension.isAllowedFileSchemeAccess())) return {state: "switch"};
  if (!(await chrome.permissions.contains(savedAccess))) return {state: "grant"};
  try {
    if (!profile) {
      profile = await locate(path);
      if (!profile) return {state: "lost"};
      if (profile !== path) await chrome.storage.local.set({profile});
    }
    return {state: "on", groups: await readSavedGroups(fileAccess, profile)};
  } catch (error) {
    return {state: "error", message: error.message};
  }
}

const filesCopy = {
  switch: ["Some saved groups may be missing here. Chrome doesn’t tell extensions about a closed group that synced from another computer, or that closed before Tab Sweep was watching. To list them, turn on “Allow access to file URLs” for Tab Sweep. That lets it read files on this computer, and it uses it only for Chrome’s own list of groups. Chrome closes this page when you do, so click the Tab Sweep icon to come back.", "Open the setting"],
  grant: ["Some saved groups may be missing here, such as ones that synced from another computer. Tab Sweep can read Chrome’s own list of saved groups to show them all. Nothing leaves this computer.", "Show every saved group"],
  lost: ["Tab Sweep couldn’t find this Chrome profile’s folder. Open chrome://version, copy Profile Path and paste it here.", "Use this folder"]
};
function showFiles(files) {
  const [message, action] = filesCopy[files.state] || [files.message, "Try again"];
  el.files.dataset.state = files.state;
  el.files.hidden = files.state === "on" || files.state === "off";
  el.filesText.textContent = message || "";
  el.filesAction.textContent = action;
  el.profile.hidden = el.profileLabel.hidden = files.state !== "lost";
  el.helperText.textContent = files.state === "on" ?
    "To clear everything without opening each group, review every saved group with the desktop helper." :
    "See every group Chrome has saved and clear them all in one pass with the desktop helper.";
}

async function load() {
  if (busy) return;
  const request = ++version;
  const allowed = await chrome.permissions.contains(groupAccess);
  el.setup.hidden = allowed;
  el.lists.hidden = el.stats.hidden = el.foot.hidden = el.rules.hidden = el.helper.hidden = !allowed;
  if (!allowed) {
    el.refresh.disabled = true;
    return show("setup", "Allow Tab Sweep to see your tab groups.");
  }
  // Starts the background tracker if Chrome had it asleep or the permission is new.
  await chrome.runtime.sendMessage({action: "wake"}).catch(() => {});
  const [closedAllowed, open, here, stored] = await Promise.all([
    chrome.permissions.contains(closedAccess), listOpenGroups(chrome), chrome.windows.getCurrent(), chrome.storage.local.get(null)
  ]);
  let sorted = {reachable: [], unreachable: [], hidden: []};
  if (closedAllowed) {
    const candidates = Object.entries(stored).filter(([key]) => key.startsWith("closed:"))
      .map(([, value]) => value).sort((a, b) => b.closedAt - a.closedAt);
    sorted = reconcile(candidates, open, await chrome.sessions.getRecentlyClosed({maxResults: MAX_SESSIONS}));
  }
  const files = closedAllowed ? await readSaved(stored.profile) : {state: "off"};
  let saved = [];
  if (files.state === "on") {
    const {left, matched} = unlisted(files.groups, [...open.filter(group => !group.shared), ...sorted.reachable]);
    saved = left.sort((a, b) => b.updatedAt - a.updatedAt);
    // Chrome's list settles what the notes can't: a noted group it doesn't have is already gone.
    sorted.reachable = sorted.reachable.filter(item => matched.has(item));
    sorted.unreachable = [];
  }
  if (request !== version || busy) return;
  complete = files.state === "on";
  showFiles(files);

  rows = [];
  open.sort((a, b) => Number(b.windowId === here.id) - Number(a.windowId === here.id));
  // When every group is in this window the heading says so once. Otherwise the ones elsewhere are marked.
  el.openWhere.textContent = open.length && open.every(group => group.windowId === here.id) ? "This window" : "";
  el.open.replaceChildren(...open.map(group => group.shared ? row("open", group, "Shared. Delete it from Chrome.", true) :
    row("open", group, group.windowId === here.id ? "" : "In another window")));
  el.closed.replaceChildren(...sorted.reachable.map(item =>
    row("closed", item, item.via === "quit" ? "Open when Chrome last quit" : "Closed " + ago(item.closedAt))),
  ...saved.map(item => row("saved", item, "You open it to delete")));
  el.savedNote.hidden = !saved.length;
  el.openEmpty.hidden = open.length > 0;
  el.closedSetup.hidden = closedAllowed;
  el.closedEmpty.hidden = !closedAllowed || sorted.reachable.length + saved.length > 0;
  el.closedEmpty.textContent = complete ? "No closed groups are saved." : "No closed groups Tab Sweep can reach.";
  el.unreachable.hidden = !sorted.unreachable.length;
  el.unreachable.dataset.keys = JSON.stringify(sorted.unreachable.map(item => "closed:" + item.key));
  el.unreachableText.textContent = count(sorted.unreachable.length) + " can’t be reached through Chrome’s Recently closed list: " +
    sorted.unreachable.map(named).join(", ") + ". If one is still in Chrome’s Tab groups menu, reopen it there and it appears under Open now.";

  const settings = {auto: "off", match: "", ...stored.settings};
  el.auto.disabled = el.match.disabled = !closedAllowed;
  el.auto.value = closedAllowed ? settings.auto : "off";
  if (document.activeElement !== el.match) el.match.value = settings.match;
  el.match.hidden = el.matchLabel.hidden = el.auto.value !== "match";
  el.rulesHint.textContent = closedAllowed ? hints[el.auto.value] : "Allow closed group cleanup first to use this.";
  if (result?.listed !== undefined && result.listed !== listed()) result = undefined;
  update();
  if (result) show(result.mode, result.summary, result.notice);
}

// Resolves once every target has been opened by the person and deleted, or they click Stop.
function deleteAsOpened(targets, known, failed) {
  const left = [...targets];
  let done = 0;
  let work = Promise.resolve();
  const ask = () => show("waiting", left.length + (done ? " more" : "") + " to open in Chrome",
    "Click each of these in Chrome’s bookmarks bar, or under ⋮ → Tab groups. Tab Sweep deletes it as it opens: " + left.map(named).join(", ") + ".");
  return new Promise(resolve => {
    const events = [chrome.tabGroups.onCreated, chrome.tabGroups.onUpdated, chrome.tabs.onCreated, chrome.tabs.onUpdated];
    const finish = () => {
      for (const event of events) event.removeListener(check);
      stopWaiting = undefined;
      // A deletion that has already started still finishes and counts.
      work.then(() => resolve(done));
    };
    const attempt = async () => {
      const found = stopWaiting && await findOpened(chrome, left, known);
      if (!found) return;
      const {target, group} = found;
      known.add(group.id);
      left.splice(left.indexOf(target), 1);
      try {
        // Chrome's own list is the proof. It is written a moment after the group goes. Saved groups
        // can be identical, and nothing says which of them opened, so any one of them leaving counts.
        const copies = async () => (await readSavedGroups(fileAccess, profile)).filter(item => sameGroup(item, target)).length;
        const before = await copies();
        await deleteOpenGroup(chrome, group, {beforeUngroup: mark});
        for (let tries = 0; await copies() >= before; tries++) {
          if (tries === 12) throw new SweepError("kept", "Chrome still has this group saved. Refresh and try again.");
          await new Promise(next => setTimeout(next, 250));
        }
        done++;
      } catch (error) {
        failed.push(named(target) + ": " + error.message);
      }
      if (self) await chrome.tabs.update(self.id, {active: true}).catch(() => {});
      if (left.length && stopWaiting) ask();
      else if (stopWaiting) finish();
    };
    const check = () => { work = work.then(attempt).catch(error => console.warn("Tab Sweep:", error)); };
    stopWaiting = finish;
    for (const event of events) event.addListener(check);
    ask();
    update();
  });
}

async function sweep() {
  const chosen = rows.filter(entry => entry.box.checked && !entry.box.disabled && shown(entry));
  if (busy || !chosen.length) return;
  busy = true;
  result = undefined;
  update();
  const keepTabIds = self ? [self.id] : [];
  const failed = [];
  let done = 0;
  let gone = 0;
  const direct = chosen.filter(entry => entry.kind !== "saved");
  const toOpen = chosen.filter(entry => entry.kind === "saved");
  for (const [index, entry] of direct.entries()) {
    show("deleting", "Deleting " + (index + 1) + " of " + direct.length + "…");
    try {
      let outcome;
      if (entry.kind === "open") {
        outcome = await deleteOpenGroup(chrome, entry.item, {closeTabs: el.closeTabs.checked, keepTabIds, beforeUngroup: mark});
      } else {
        // The background worker deletes closed groups so that two requests never overlap.
        outcome = await chrome.runtime.sendMessage({action: "deleteClosed", key: entry.item.key});
        if (!outcome || outcome.error) throw new SweepError(outcome?.error.code, outcome?.error.message || "Tab Sweep’s background worker didn’t answer. Refresh and try again.");
      }
      choice.delete(entry.id);
      // "gone" means Chrome had already deleted the group before Tab Sweep got to it.
      if (outcome.status === "gone") gone++;
      else done++;
    } catch (error) {
      failed.push(named(entry.item) + ": " + error.message);
    }
  }
  // Reopening a closed group moves focus to its window. Bring the review back.
  if (self && chosen.some(entry => entry.kind === "closed")) {
    await chrome.windows.update(self.windowId, {focused: true}).catch(() => {});
  }
  if (toOpen.length) {
    const known = new Set((await chrome.tabGroups.query({})).map(group => group.id));
    done += await deleteAsOpened(toOpen.map(entry => entry.item), known, failed);
  }
  busy = false;
  const tally = count(done) + " deleted" + (gone ? " · " + gone + " already gone" : "");
  result = failed.length ?
    {mode: "error", summary: tally + " · " + failed.length + " left to check", notice: failed.join(" ")} :
    {mode: "done", summary: tally, notice: ""};
  await load();
  result.listed = listed();
}

async function request(access, refusal) {
  try {
    const granted = await chrome.permissions.request(access);
    result = granted ? undefined : {mode: "ready", summary: refusal, notice: ""};
  } catch (error) {
    result = {mode: "error", summary: "Chrome couldn’t ask for that permission", notice: error.message};
  }
  await load();
}
async function saveRules() {
  await chrome.storage.local.set({settings: {auto: el.auto.value, match: el.match.value.trim()}});
  el.match.hidden = el.matchLabel.hidden = el.auto.value !== "match";
  el.rulesHint.textContent = hints[el.auto.value];
}

el.allow.addEventListener("click", () => request(groupAccess, "Tab Sweep needs tab group access to list your groups."));
el.allowClosed.addEventListener("click", () => request(closedAccess, "Closed group cleanup stays off."));
el.primary.addEventListener("click", () => stopWaiting ? stopWaiting() : sweep());
el.filesAction.addEventListener("click", async () => {
  const state = el.files.dataset.state;
  if (state === "switch") return chrome.tabs.create({url: "chrome://extensions/?id=" + chrome.runtime.id});
  if (state === "grant") return request(savedAccess, "Tab Sweep can’t read Chrome’s saved group list.");
  if (state === "lost") {
    const path = profileUrl(el.profile.value);
    profile = path && await locate(path);
    if (!profile) {
      result = {mode: "error", summary: "That isn’t this profile’s folder", notice: "Copy the whole Profile Path line from chrome://version in this Chrome window."};
      return load();
    }
    await chrome.storage.local.set({profile});
  }
  result = undefined;
  load();
});
el.refresh.addEventListener("click", () => { result = undefined; load(); });
el.selectAll.addEventListener("change", () => {
  for (const entry of rows) {
    if (entry.box.disabled || !shown(entry)) continue;
    entry.box.checked = el.selectAll.checked;
    choice.set(entry.id, entry.box.checked);
  }
  result = undefined;
  update();
});
el.filters.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button || busy) return;
  filter = button.dataset.show;
  result = undefined;
  update();
});
el.closeTabs.addEventListener("change", update);
el.auto.addEventListener("change", saveRules);
el.match.addEventListener("change", saveRules);
el.forget.addEventListener("click", async () => {
  await chrome.storage.local.remove(JSON.parse(el.unreachable.dataset.keys || "[]"));
  load();
});
chrome.runtime.onMessage.addListener(message => { if (message.action === "changed") load(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
el.version.textContent = "v" + chrome.runtime.getManifest().version;
load();
