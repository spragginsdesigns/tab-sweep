import {deleteOpenGroup, listOpenGroups, MAX_SESSIONS, reconcile, SweepError} from "./sweep-core.mjs";

const el = Object.fromEntries([...document.querySelectorAll("[id]")].map(node => [node.id, node]));
const groupAccess = {permissions: ["tabGroups"]};
const closedAccess = {permissions: ["tabs", "sessions"]};
const count = n => n + (n === 1 ? " group" : " groups");
const named = group => group.title || "Unnamed group";
// Tells the background tracker that this page, not the person, is removing the group.
const mark = id => chrome.storage.session.set({["sweeping:" + id]: true});
const hints = {
  off: "Closed groups wait in the list above. Chrome only lets extensions reach its 25 most recently closed tabs, so delete them soon after they close.",
  match: "A group with a matching name is deleted about a second after it closes. Chrome reopens it for an instant to remove it.",
  all: "Every group is deleted about a second after it closes, including groups you meant to keep for later."
};

const self = await chrome.tabs.getCurrent();
const choice = new Map(); // what the person ticked, kept across refreshes
let rows = [];
let busy = false;
let version = 0;
let result; // the outcome of the last sweep, shown until the person or the lists change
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

function row(kind, item, note, disabled = false) {
  const id = kind + ":" + (kind === "open" ? item.id : item.key);
  const li = document.createElement("li");
  li.dataset[kind === "open" ? "id" : "key"] = kind === "open" ? item.id : item.key;
  const label = document.createElement("label");
  label.className = "pick";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.disabled = disabled;
  // Closed groups are what gets left behind, so they start ticked. Open groups may be in use.
  box.checked = !disabled && (choice.get(id) ?? kind === "closed");
  box.addEventListener("change", () => { choice.set(id, box.checked); result = undefined; update(); });
  const dot = document.createElement("span");
  dot.className = "dot";
  dot.dataset.color = item.color;
  dot.setAttribute("aria-hidden", "true");
  const name = document.createElement("bdi");
  name.textContent = named(item);
  const detail = document.createElement("small");
  detail.textContent = note;
  label.append(box, dot, name);
  li.append(label, detail);
  rows.push({kind, item, box, id});
  return li;
}

function update() {
  const usable = rows.filter(entry => !entry.box.disabled);
  const picked = usable.filter(entry => entry.box.checked);
  el.selectAll.disabled = busy || !usable.length;
  el.selectAll.checked = usable.length > 0 && picked.length === usable.length;
  el.selectAll.indeterminate = picked.length > 0 && picked.length < usable.length;
  el.primary.disabled = busy || !picked.length;
  el.primary.textContent = busy ? "Deleting…" : picked.length ? "Delete " + count(picked.length) : "Delete groups";
  el.refresh.disabled = busy;
  el.closeTabs.disabled = busy || !picked.some(entry => entry.kind === "open");
  el.effect.textContent = picked.length ? "If tab group sync is on, these groups are also deleted from your other devices." : "";
  for (const entry of rows) entry.box.disabled ||= busy;
  if (busy || result) return;
  const open = rows.filter(entry => entry.kind === "open").length;
  const closed = rows.length - open;
  // An empty list only means Tab Sweep knows of no groups. Chrome may still have some saved.
  show("ready", rows.length ? open + " open · " + closed + " closed and still saved" : "No groups Tab Sweep can see");
}

async function load() {
  if (busy) return;
  const request = ++version;
  const allowed = await chrome.permissions.contains(groupAccess);
  el.setup.hidden = allowed;
  el.lists.hidden = el.foot.hidden = el.rules.hidden = !allowed;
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
  if (request !== version || busy) return;

  rows = [];
  open.sort((a, b) => Number(b.windowId === here.id) - Number(a.windowId === here.id));
  el.open.replaceChildren(...open.map(group => {
    const tabs = group.tabIds.length + (group.tabIds.length === 1 ? " tab" : " tabs");
    return group.shared ? row("open", group, "Shared. Delete it from Chrome.", true) :
      row("open", group, tabs + (group.windowId === here.id ? " · this window" : ""));
  }));
  el.closed.replaceChildren(...sorted.reachable.map(item =>
    row("closed", item, item.via === "quit" ? "Open when Chrome last quit" : "Closed " + ago(item.closedAt))));
  el.openEmpty.hidden = open.length > 0;
  el.closedSetup.hidden = closedAllowed;
  el.closedEmpty.hidden = !closedAllowed || sorted.reachable.length > 0;
  el.unreachable.hidden = !sorted.unreachable.length;
  el.unreachable.dataset.keys = JSON.stringify(sorted.unreachable.map(item => "closed:" + item.key));
  el.unreachableText.textContent = count(sorted.unreachable.length) + " can’t be reached through Chrome’s Recently closed list: " +
    sorted.unreachable.map(named).join(", ") + ". If one is still in Chrome’s Tab groups menu, reopen it there and it appears under Open now.";

  const settings = {auto: "off", match: "", ...stored.settings};
  el.auto.disabled = el.match.disabled = !closedAllowed;
  el.auto.value = closedAllowed ? settings.auto : "off";
  if (document.activeElement !== el.match) el.match.value = settings.match;
  el.match.hidden = el.auto.value !== "match";
  el.rulesHint.textContent = closedAllowed ? hints[el.auto.value] : "Allow closed group cleanup above to use this.";
  if (result?.listed !== undefined && result.listed !== listed()) result = undefined;
  update();
  if (result) show(result.mode, result.summary, result.notice);
}

async function sweep() {
  const chosen = rows.filter(entry => entry.box.checked && !entry.box.disabled);
  if (busy || !chosen.length) return;
  busy = true;
  result = undefined;
  update();
  const keepTabIds = self ? [self.id] : [];
  const failed = [];
  let done = 0;
  let gone = 0;
  for (const [index, entry] of chosen.entries()) {
    show("deleting", "Deleting " + (index + 1) + " of " + chosen.length + "…");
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
  el.match.hidden = el.auto.value !== "match";
  el.rulesHint.textContent = hints[el.auto.value];
}

el.allow.addEventListener("click", () => request(groupAccess, "Tab Sweep needs tab group access to list your groups."));
el.allowClosed.addEventListener("click", () => request(closedAccess, "Closed group cleanup stays off."));
el.primary.addEventListener("click", sweep);
el.refresh.addEventListener("click", () => { result = undefined; load(); });
el.selectAll.addEventListener("change", () => {
  for (const entry of rows) {
    if (entry.box.disabled) continue;
    entry.box.checked = el.selectAll.checked;
    choice.set(entry.id, entry.box.checked);
  }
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
load();
