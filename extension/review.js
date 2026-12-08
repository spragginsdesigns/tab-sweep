const el = Object.fromEntries([...document.querySelectorAll("[id]")].map(node => [node.id, node]));
const token = crypto.randomUUID();
const reviewTitle = "Tab Sweep · " + token;
const host = "com.tabsweep.helper";
const platform = (await chrome.runtime.getPlatformInfo()).os;
const isWindows = platform === "win";
const desktop = isWindows ? "Windows" : "Mac";
el.helperGuide.href = "https://github.com/spragginsdesigns/tab-sweep#" + (isWindows ? "windows-helper" : "mac-helper");
el.helperGuide.textContent = "Get the " + desktop + " helper";
let port;
let mode = "loading";
let total = 0;
let verified = 0;
const count = n => n + (n === 1 ? " group" : " groups");

function screen(state, heading, summary, button, effect = "", notice = "") {
  mode = state;
  document.title = ["loading", "deleting"].includes(state) ? reviewTitle : "Tab Sweep";
  el.heading.textContent = heading;
  el.summary.textContent = summary;
  el.primary.textContent = button;
  el.effect.textContent = effect;
  el.notice.textContent = notice;
  el.notice.hidden = !notice;
  el.notice.dataset.error = String(state === "error");
  el.primary.disabled = state === "loading" || state === "deleting";
  el.refresh.disabled = el.primary.disabled;
  el.renameLink.hidden = el.primary.disabled;
  el.helperGuide.hidden = true;
  el.listArea.hidden = state !== "ready" && state !== "deleting";
  el.live.textContent = [heading, summary, notice].filter(Boolean).join(". ");
}

function error(message) {
  if (message === "accessibility") {
    screen("error", "Allow menu access", "One-time Mac setup", "Check again",
      "Open System Settings → Privacy & Security → Accessibility. Enable Tab Sweep Helper, then return here.",
      "The helper needs permission to use Chrome’s Tab groups menu.");
  } else {
    screen("error", "Review interrupted", verified ? count(verified) + " verified deleted" : "Refresh for the current saved list", "Refresh groups", "", message);
  }
}

function scan() {
  if (!isWindows && platform !== "mac") {
    screen("done", "Saved-group review requires Windows or macOS", "You can still rename open groups.", "Done");
    return;
  }
  if (port) { const previous = port; port = undefined; previous.disconnect(); }
  verified = 0;
  screen("loading", "Saved tab groups", "Reading this Chrome profile…", "Reading groups…");
  const connection = chrome.runtime.connectNative(host);
  port = connection;
  connection.onMessage.addListener(message => {
    if (port !== connection) return;
    switch (message.type) {
      case "list": {
        total = message.groups.length;
        const items = message.groups.map(title => {
          const li = document.createElement("li");
          const icon = document.createElement("span");
          icon.className = "file";
          icon.setAttribute("aria-hidden", "true");
          const label = document.createElement("bdi");
          label.textContent = title || "Unnamed group";
          li.append(icon, label);
          return li;
        });
        el.groups.replaceChildren(...items);
        if (total === 0) {
          screen("empty", "No saved groups", "Chrome’s saved group list is empty.", "Done");
        } else {
          screen("ready", "Saved tab groups", count(total) + " in this Chrome profile", "Delete " + (total === 1 ? "1 group" : "all " + count(total)),
            "Chrome closes any open tabs in these groups. If sync is on, the groups are also deleted from your other devices.");
        }
        break;
      }
      case "progress":
        verified = message.count;
        screen("deleting", "Deleting groups", verified + " of " + total + " verified deleted", "Deleting…", "Keep this Chrome window in front until the sweep finishes.");
        break;
      case "done":
        screen("done", "All groups deleted", count(message.count) + " removed. Chrome’s saved group list is empty.", "Done");
        break;
      case "error":
        verified = message.verified;
        error(message.message);
    }
  });
  connection.onDisconnect.addListener(() => {
    const detail = chrome.runtime.lastError?.message || "The helper disconnected.";
    if (port !== connection || ["done", "empty"].includes(mode)) return;
    port = undefined;
    if (detail.includes("not found") || detail.includes("Access to the specified native messaging host is forbidden")) {
      screen("error", "Connect the " + desktop + " helper", "One-time " + desktop + " setup", "Check connection",
        isWindows ? "Install Tab Sweep Helper for your Windows account, then check the connection here." :
          "Install the Mac helper, enable its Accessibility permission, then check the connection here.");
      el.helperGuide.hidden = false;
    } else { error(detail + " Refresh to read the saved groups again."); }
  });
  connection.postMessage({action: "scan", token});
}

el.primary.addEventListener("click", async () => {
  if (mode === "ready") {
    screen("deleting", "Deleting groups", "0 of " + total + " verified deleted", "Deleting…", "Keep this Chrome window in front until the sweep finishes.");
    port.postMessage({action: "deleteAll", token});
  } else if (mode === "error") {
    scan();
  } else if (mode === "done" || mode === "empty") {
    const tab = await chrome.tabs.getCurrent();
    if (tab) await chrome.tabs.remove(tab.id);
  }
});
el.refresh.addEventListener("click", scan);
chrome.runtime.onMessage.addListener(message => {
  if (message.action === "refresh" && !["loading", "deleting"].includes(mode)) scan();
});
scan();
