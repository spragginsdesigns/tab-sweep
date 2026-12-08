import {renameGroup} from "./rename-group.mjs";

const $ = id => document.getElementById(id);
const permission = {permissions: ["tabGroups"]};
let groups = new Map();
let version = 0;
let busy = false;
let baseline;

function selected() {
  return groups.get(Number($("group").value));
}
function updateSave() {
  const name = $("name").value.trim();
  $("save").disabled = busy || !baseline || !name || name === (baseline.title || "");
}
function choose(group) {
  baseline = group;
  $("name").value = group?.title || "";
  $("shared").hidden = !group?.shared;
  updateSave();
}
async function refresh() {
  const request = ++version;
  if (busy) return;
  try {
    const allowed = await chrome.permissions.contains(permission);
    if (request !== version) return;
    $("allow").hidden = allowed;
    $("editor").hidden = !allowed;
    if (!allowed) {
      $("summary").textContent = "Allow Tab Sweep to read and rename your open groups.";
      return;
    }
    const [open, tabs, here] = await Promise.all([
      chrome.tabGroups.query({}), chrome.tabs.query({}), chrome.windows.getCurrent()
    ]);
    if (request !== version || busy) return;
    const firstTab = new Map();
    for (const tab of tabs) {
      if (tab.groupId >= 0 && (!firstTab.has(tab.groupId) || tab.index < firstTab.get(tab.groupId))) {
        firstTab.set(tab.groupId, tab.index);
      }
    }
    open.sort((a,b) => Number(b.windowId === here.id) - Number(a.windowId === here.id) ||
      a.windowId - b.windowId || (firstTab.get(a.id) ?? 0) - (firstTab.get(b.id) ?? 0));
    const previous = baseline;
    const draft = $("name").value;
    groups = new Map(open.map(g => [g.id,g]));
    const options = open.map(g => {
      const location = g.windowId === here.id ? "this window" : "window " + g.windowId;
      const position = firstTab.has(g.id) ? ", tab " + (firstTab.get(g.id) + 1) : "";
      return new Option((g.title || "Unnamed group") + " · " + g.color + " · " + location + position, String(g.id));
    });
    $("group").replaceChildren(...options);
    $("editor").hidden = !open.length;
    $("summary").textContent = open.length ? "Choose an open group in this profile." : "There are no open groups in this profile.";
    if (previous && groups.has(previous.id)) $("group").value = String(previous.id);
    choose(selected());
    if (baseline && previous?.id === baseline.id && previous.title === baseline.title) {
      $("name").value = draft;
      updateSave();
    }
  } catch (error) {
    $("status").textContent = error.message;
    $("editor").hidden = true;
  }
}

$("allow").addEventListener("click", async () => {
  try {
    const granted = await chrome.permissions.request(permission);
    $("status").textContent = granted ? "" : "Allow tab group access when you want to rename a group.";
    await refresh();
  } catch (error) { $("status").textContent = error.message; }
});
$("group").addEventListener("change", () => { $("status").textContent = ""; choose(selected()); });
$("name").addEventListener("input", updateSave);
$("editor").addEventListener("submit", async event => {
  event.preventDefault();
  const target = baseline;
  const title = $("name").value.trim();
  if (busy || !target || !title || title === target.title) return;
  busy = true;
  ++version;
  $("group").disabled = $("name").disabled = true;
  updateSave();
  try {
    const saved = await renameGroup(chrome.tabGroups, target, title);
    choose(saved);
    $("status").textContent = "Renamed to “" + saved.title + "”.";
  } catch (error) {
    $("status").textContent = "Couldn’t save the name. " + error.message;
  } finally {
    busy = false;
    $("group").disabled = $("name").disabled = false;
    await refresh();
  }
});
window.addEventListener("focus", refresh);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
refresh();
