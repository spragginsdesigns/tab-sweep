import test from "node:test";
import assert from "node:assert/strict";
import {
  closedCandidate, deleteClosedGroup, deleteOpenGroup, findSessionTabs, listOpenGroups, matchesRule, reconcile,
  sameGroup, sessionPlan
} from "../extension/sweep-core.mjs";

// A stand-in for Chrome that follows what Chrome for Testing 159 did in the lab: ungrouping
// the last tab deletes the saved group, closing a window's last tabs keeps it saved, and
// restoring one closed tab reopens the whole saved group with that tab added once more.
function chrome() {
  const state = {tabs: new Map(), groups: new Map(), saved: new Map(), sessions: [], calls: [], nextId: 100};
  const dropEmptyGroups = keepSaved => {
    for (const id of [...state.groups.keys()]) {
      if ([...state.tabs.values()].some(tab => tab.groupId === id)) continue;
      state.groups.delete(id);
      if (!keepSaved) state.saved.delete(id);
    }
  };
  const api = {
    tabGroups: {
      async get(id) {
        if (!state.groups.has(id)) throw new Error("No group with id: " + id);
        return {...state.groups.get(id)};
      },
      async query() { return [...state.groups.values()].map(group => ({...group})); }
    },
    tabs: {
      async query(filter = {}) {
        return [...state.tabs.values()]
          .filter(tab => filter.groupId === undefined || tab.groupId === filter.groupId)
          .filter(tab => filter.active === undefined || Boolean(tab.active) === filter.active)
          .map(tab => ({...tab}));
      },
      async update(id) {
        if (!state.tabs.has(id)) throw new Error("No tab with id: " + id);
        state.calls.push("focus:" + id);
      },
      async get(id) {
        if (!state.tabs.has(id)) throw new Error("No tab with id: " + id);
        return {...state.tabs.get(id)};
      },
      async ungroup(ids) {
        state.calls.push("ungroup");
        for (const id of ids) state.tabs.get(id).groupId = -1;
        if (!state.stuck) dropEmptyGroups(false);
      },
      async remove(id) {
        state.calls.push("remove");
        const tab = state.tabs.get(id);
        if (!state.tabs.delete(id)) throw new Error("No tab with id: " + id);
        // Closing the last tabs of a window keeps the group saved. Otherwise Chrome deletes it.
        dropEmptyGroups(![...state.tabs.values()].some(other => other.windowId === tab.windowId));
      }
    },
    windows: {async update() {}},
    sessions: {
      async getRecentlyClosed() { return state.sessions; },
      async restore(sessionId) {
        state.calls.push("restore:" + sessionId);
        const plan = state.restores?.[sessionId];
        if (!plan) throw new Error("Invalid session id");
        let groupId = plan.joins ?? -1;
        // Something else opening a tab while the restore is under way.
        if (plan.meanwhile) state.tabs.set(900, {id: 900, groupId: -1, url: plan.meanwhile, windowId: 1});
        if (plan.group) {
          groupId = state.nextId++;
          state.groups.set(groupId, {id: groupId, shared: false, windowId: 9, ...plan.group});
          state.saved.set(groupId, plan.group.title);
        }
        const made = plan.urls.map(url => {
          const tab = {id: state.nextId++, groupId, url, windowId: 9};
          state.tabs.set(tab.id, tab);
          return tab;
        });
        if (plan.rejects) throw new Error("No active tab.");
        return {tab: {...made[0]}};
      }
    }
  };
  const group = (id, title, urls, extra = {}) => {
    state.groups.set(id, {id, title, color: "blue", shared: false, windowId: 1, ...extra});
    state.saved.set(id, title);
    return urls.map((url, index) => {
      const tab = {id: id * 10 + index, groupId: id, url, windowId: 1};
      state.tabs.set(tab.id, tab);
      return tab.id;
    });
  };
  return {api, state, group};
}
const closed = (title, urls, extra = {}) => ({key: "k-" + title, title, color: "blue", urls, closedAt: 1, via: "window", ...extra});
const closedTab = (sessionId, url) => ({lastModified: 1, tab: {sessionId, url}});
const fast = {timeout: 80, settle: 80};

test("lists open groups with their tabs", async () => {
  const {api, group} = chrome();
  group(4, "Build", ["https://a.test/", "https://b.test/"]);
  assert.deepEqual(await listOpenGroups(api), [{
    id: 4, title: "Build", color: "blue", shared: false, windowId: 1, tabIds: [40, 41], urls: ["https://a.test/", "https://b.test/"]
  }]);
});

test("deleting an open group removes its saved copy and closes its tabs", async () => {
  const {api, state, group} = chrome();
  group(4, "Build", ["https://a.test/", "https://b.test/"]);
  const [target] = await listOpenGroups(api);
  assert.deepEqual(await deleteOpenGroup(api, target), {status: "deleted", tabs: 2, closed: 2});
  assert.equal(state.saved.size, 0);
  assert.equal(state.tabs.size, 0);
});

test("ungroups before closing, because closing first leaves the group saved", async () => {
  const {api, state, group} = chrome();
  group(4, "Build", ["https://a.test/"]);
  const [target] = await listOpenGroups(api);
  await deleteOpenGroup(api, target);
  assert.deepEqual(state.calls, ["ungroup", "remove"]);
});

test("can delete the group and leave its tabs open", async () => {
  const {api, state, group} = chrome();
  group(4, "Build", ["https://a.test/", "https://b.test/"]);
  const [target] = await listOpenGroups(api);
  assert.deepEqual(await deleteOpenGroup(api, target, {closeTabs: false}), {status: "deleted", tabs: 2, closed: 0});
  assert.equal(state.saved.size, 0);
  assert.deepEqual([...state.tabs.values()].map(tab => tab.groupId), [-1, -1]);
});

test("never closes the review tab, even inside a swept group", async () => {
  const {api, state, group} = chrome();
  const [review, other] = group(4, "Build", ["chrome-extension://x/sweep.html", "https://b.test/"]);
  const [target] = await listOpenGroups(api);
  const outcome = await deleteOpenGroup(api, target, {keepTabIds: [review]});
  assert.equal(outcome.closed, 1);
  assert.ok(state.tabs.has(review) && !state.tabs.has(other));
});

test("announces the group before ungrouping it", async () => {
  const {api, state, group} = chrome();
  group(4, "Build", ["https://a.test/"]);
  const [target] = await listOpenGroups(api);
  await deleteOpenGroup(api, target, {beforeUngroup: id => state.calls.push("mark:" + id)});
  assert.deepEqual(state.calls, ["mark:4", "ungroup", "remove"]);
});

test("leaves a shared group alone", async () => {
  const {api, state, group} = chrome();
  group(4, "Team", ["https://a.test/"]);
  const [target] = await listOpenGroups(api);
  state.groups.get(4).shared = true;
  await assert.rejects(deleteOpenGroup(api, target), {code: "shared"});
  assert.equal(state.saved.size, 1);
  assert.deepEqual(state.calls, []);
});

test("leaves a group that was renamed or recolored after review", async () => {
  for (const change of [{title: "Keep this"}, {color: "red"}]) {
    const {api, state, group} = chrome();
    group(4, "Build", ["https://a.test/"]);
    const [target] = await listOpenGroups(api);
    Object.assign(state.groups.get(4), change);
    await assert.rejects(deleteOpenGroup(api, target), {code: "changed"});
    assert.deepEqual(state.calls, []);
  }
});

test("treats a group that is already gone as done", async () => {
  const {api, state} = chrome();
  assert.equal((await deleteOpenGroup(api, {id: 4, title: "Build", color: "blue"})).status, "gone");
  assert.deepEqual(state.calls, []);
});

test("reports a group Chrome kept, and closes nothing", async () => {
  const {api, state, group} = chrome();
  group(4, "Build", ["https://a.test/"]);
  const [target] = await listOpenGroups(api);
  state.stuck = true;
  await assert.rejects(deleteOpenGroup(api, target, fast), {code: "stuck"});
  assert.equal(state.tabs.size, 1);
});

test("finds a group's closed tabs as loose entries and inside closed windows", () => {
  const sessions = [
    closedTab("s1", "https://other.test/"),
    {lastModified: 2, window: {sessionId: "w", tabs: [{sessionId: "s2", url: "about:blank"}, {sessionId: "s3", url: "https://a.test/"}]}},
    closedTab("s4", "https://b.test/")
  ];
  assert.deepEqual(findSessionTabs(sessions, ["about:blank", "https://a.test/"]), ["s3", "s2"]); // blank pages last
  // A closed window holding only some of the group's pages closed with a different group.
  assert.deepEqual(findSessionTabs(sessions, ["https://a.test/", "https://b.test/"]), ["s4"]);
  assert.deepEqual(findSessionTabs(sessions, ["https://nowhere.test/"]), []);
});

const closedWindow = (id, urls) => ({lastModified: 1, window: {sessionId: id, tabs: urls.map((url, index) => ({sessionId: id + index, url}))}});

test("picks its own closed tab when two closed groups share a name and a page", async () => {
  const {api, state} = chrome();
  const local = "http://localhost:3000/";
  // The other group closed more recently, so its localhost tab is listed first.
  state.sessions = [closedWindow("b", [local, "https://docs-b.test/"]), closedWindow("a", [local, "https://docs-a.test/"])];
  assert.deepEqual(findSessionTabs(state.sessions, [local, "https://docs-a.test/"]), ["a1", "a0"]);
  state.restores = {a1: {group: {title: "Claude", color: "blue"}, urls: ["https://docs-a.test/", local, "https://docs-a.test/"]}};
  const outcome = await deleteClosedGroup(api, closed("Claude", [local, "https://docs-a.test/"]), fast);
  assert.equal(outcome.status, "deleted");
  assert.deepEqual(state.calls.filter(call => call.startsWith("restore")), ["restore:a1"]);
});

test("leaves a reopened group with the same name but different pages open", async () => {
  const {api, state} = chrome();
  const local = "http://localhost:3000/";
  state.sessions = [closedTab("s1", local)];
  state.restores = {s1: {group: {title: "Claude", color: "blue"}, urls: [local, local, "https://docs-b.test/"]}};
  await assert.rejects(deleteClosedGroup(api, closed("Claude", [local, "https://docs-a.test/"]), fast), {code: "mismatch"});
  assert.equal(state.saved.size, 1);
  assert.equal(state.tabs.size, 3);
  assert.ok(!state.calls.includes("ungroup"));
});

test("leaves an open group that gained a tab after it was reviewed", async () => {
  const {api, state, group} = chrome();
  group(4, "Claude", ["https://a.test/"]);
  const [target] = await listOpenGroups(api);
  state.tabs.set(99, {id: 99, groupId: 4, url: "https://still-working.test/", windowId: 1});
  await assert.rejects(deleteOpenGroup(api, target), {code: "changed"});
  assert.deepEqual(state.calls, []);
  assert.equal(state.tabs.size, 2);
});

test("after a rejected restore, closes the one loose tab it reopened and stops", async () => {
  const {api, state} = chrome();
  state.tabs.set(1, {id: 1, groupId: -1, url: "https://a.test/", windowId: 1}); // the person's own tab, same page
  state.sessions = [closedTab("s1", "https://a.test/"), closedTab("s2", "https://a.test/")];
  state.restores = {s1: {urls: ["https://a.test/"], rejects: true}, s2: {urls: ["https://a.test/"], rejects: true}};
  await assert.rejects(deleteClosedGroup(api, closed("Agent", ["https://a.test/"]), fast), {code: "missing"});
  assert.deepEqual([...state.tabs.keys()], [1]);
  assert.deepEqual(state.calls.filter(call => call.startsWith("restore")), ["restore:s1"]);
});

test("sorts remembered groups into hidden, reachable and out of reach", () => {
  const open = [{title: "Back", color: "blue", urls: ["https://back.test/"]}];
  const sorted = reconcile(
    [closed("Back", ["https://back.test/"]), closed("Near", ["https://near.test/"]), closed("Far", ["https://far.test/"]),
      closed("Tried", ["https://near.test/"], {missing: true})],
    open, [closedTab("s1", "https://near.test/")]
  );
  assert.deepEqual(sorted.hidden.map(item => item.title), ["Back"]);
  assert.deepEqual(sorted.reachable.map(item => item.title), ["Near"]);
  assert.deepEqual(sorted.unreachable.map(item => item.title), ["Far", "Tried"]);
});

test("an open group is the same group only with the same name, color and pages", () => {
  const agent = {title: "Claude", color: "blue", urls: ["http://localhost:3000/", "https://docs.test/"]};
  assert.equal(sameGroup(agent, {...agent, urls: [...agent.urls].reverse()}), true);
  assert.equal(sameGroup(agent, {...agent, urls: ["http://localhost:3000/"]}), false); // shares one page
  assert.equal(sameGroup(agent, {...agent, color: "red"}), false);
  assert.equal(sameGroup(agent, {...agent, title: "Codex"}), false);
  // Agents reuse names and localhost, so a closed group must not vanish behind a newer one.
  const sorted = reconcile([closed("Claude", ["http://localhost:3000/", "https://old.test/"])], [agent],
    [closedTab("s1", "https://old.test/")]);
  assert.deepEqual(sorted.reachable.map(item => item.title), ["Claude"]);
  assert.deepEqual(sorted.hidden, []);
});

test("deletes a closed group by reopening it from Recently closed", async () => {
  const {api, state} = chrome();
  state.tabs.set(1, {id: 1, groupId: -1, url: "https://mine.test/", windowId: 1});
  state.sessions = [closedTab("s1", "https://a.test/")];
  // Chrome reopens every saved tab plus the restored one.
  state.restores = {s1: {group: {title: "Agent", color: "blue"}, urls: ["https://a.test/", "https://a.test/", "https://b.test/"]}};
  const outcome = await deleteClosedGroup(api, closed("Agent", ["https://a.test/", "https://b.test/"]), fast);
  assert.deepEqual(outcome, {status: "deleted", tabs: 3, closed: 3});
  assert.equal(state.saved.size, 0);
  assert.deepEqual([...state.tabs.keys()], [1]);
  assert.deepEqual(state.calls, ["restore:s1", "ungroup", "remove", "remove", "remove"]);
});

test("puts the person back on the tab they were using", async () => {
  const {api, state} = chrome();
  state.tabs.set(1, {id: 1, groupId: -1, url: "https://mine.test/", windowId: 1, active: true});
  state.sessions = [closedTab("s1", "https://a.test/")];
  state.restores = {s1: {group: {title: "Agent", color: "blue"}, urls: ["https://a.test/", "https://a.test/"]}};
  await deleteClosedGroup(api, closed("Agent", ["https://a.test/"]), fast);
  assert.equal(state.calls.at(-1), "focus:1");
});

test("never touches a group that was already open", async () => {
  const {api, state, group} = chrome();
  // The newest closed tab with this address belongs to an open group of the same name.
  const tabs = group(4, "Agent", ["https://b.test/"]);
  state.sessions = [closedTab("s1", "http://localhost:3000/")];
  state.restores = {s1: {joins: 4, urls: ["http://localhost:3000/"]}};
  await assert.rejects(deleteClosedGroup(api, closed("Agent", ["http://localhost:3000/"]), fast), {code: "missing"});
  assert.equal(state.saved.size, 1);
  assert.deepEqual([...state.tabs.keys()], tabs);
  assert.ok(!state.calls.includes("ungroup"));
});

test("closes only what it reopened, not a tab someone else opened meanwhile", async () => {
  const {api, state} = chrome();
  state.sessions = [closedTab("s1", "http://localhost:3000/")];
  state.restores = {s1: {group: {title: "Agent", color: "blue"}, urls: ["http://localhost:3000/", "http://localhost:3000/"],
    meanwhile: "http://localhost:3000/"}};
  await deleteClosedGroup(api, closed("Agent", ["http://localhost:3000/"]), fast);
  assert.deepEqual([...state.tabs.keys()], [900]);
});

test("says so when Chrome brings back one tab instead of the saved group", async () => {
  const {api, state} = chrome();
  state.saved.set(1, "Agent"); // the saved group Chrome did not reopen
  state.sessions = [closedTab("s1", "https://a.test/")];
  state.restores = {s1: {group: {title: "Agent", color: "blue"}, urls: ["https://a.test/"]}};
  await assert.rejects(deleteClosedGroup(api, closed("Agent", ["https://a.test/", "https://b.test/"]), fast), {code: "missing"});
  assert.deepEqual([...state.saved.keys()], [1]); // the one-tab copy is deleted again
  assert.equal(state.tabs.size, 0);
});

test("a one-tab copy means already deleted when the group's window stayed open", async () => {
  const {api, state} = chrome();
  state.sessions = [closedTab("s1", "https://a.test/")];
  state.restores = {s1: {group: {title: "Agent", color: "blue"}, urls: ["https://a.test/"]}};
  const outcome = await deleteClosedGroup(api, closed("Agent", ["https://a.test/"], {via: "tabs"}), fast);
  assert.deepEqual(outcome, {status: "gone"});
  assert.equal(state.saved.size, 0);
  assert.equal(state.tabs.size, 0);
});

test("still deletes when Chrome rejects the restore after doing it", async () => {
  const {api, state} = chrome();
  state.sessions = [closedTab("s1", "https://a.test/")];
  state.restores = {s1: {group: {title: "Agent", color: "blue"}, urls: ["https://a.test/"], rejects: true}};
  assert.equal((await deleteClosedGroup(api, closed("Agent", ["https://a.test/"]), fast)).status, "deleted");
  assert.equal(state.saved.size, 0);
  assert.equal(state.tabs.size, 0);
});

test("refuses a closed group that is no longer in Recently closed", async () => {
  const {api, state} = chrome();
  state.sessions = [closedTab("s1", "https://other.test/")];
  await assert.rejects(deleteClosedGroup(api, closed("Agent", ["https://a.test/"]), fast), {code: "unreachable"});
  assert.deepEqual(state.calls, []);
});

test("closes a restored tab that was not in a group and tries the next match", async () => {
  const {api, state} = chrome();
  state.sessions = [closedTab("s1", "https://a.test/"), closedTab("s2", "https://a.test/")];
  state.restores = {
    s1: {urls: ["https://a.test/"]},
    s2: {group: {title: "Agent", color: "blue"}, urls: ["https://a.test/", "https://a.test/"]}
  };
  assert.equal((await deleteClosedGroup(api, closed("Agent", ["https://a.test/"]), fast)).status, "deleted");
  assert.equal(state.tabs.size, 0);
  assert.deepEqual(state.calls, ["restore:s1", "remove", "restore:s2", "ungroup", "remove", "remove"]);
});

test("does not claim a deletion when no closed tab brings the group back", async () => {
  const {api, state} = chrome();
  state.sessions = [closedTab("s1", "https://a.test/")];
  state.restores = {s1: {urls: ["https://a.test/"]}};
  await assert.rejects(deleteClosedGroup(api, closed("Agent", ["https://a.test/"]), fast), {code: "missing"});
  assert.equal(state.tabs.size, 0);
});

test("leaves a different or shared group open when Chrome reopens that instead", async () => {
  for (const reopened of [{title: "Research", color: "blue"}, {title: "Agent", color: "blue", shared: true}]) {
    const {api, state} = chrome();
    state.sessions = [closedTab("s1", "https://a.test/")];
    state.restores = {s1: {group: reopened, urls: ["https://a.test/"]}};
    await assert.rejects(deleteClosedGroup(api, closed("Agent", ["https://a.test/"]), fast), {code: "mismatch"});
    assert.equal(state.saved.size, 1);
    assert.equal(state.tabs.size, 1);
  }
});

test("stops after three restore attempts", async () => {
  const {api, state} = chrome();
  state.sessions = ["s1", "s2", "s3", "s4"].map(id => closedTab(id, "https://a.test/"));
  state.restores = Object.fromEntries(["s1", "s2", "s3", "s4"].map(id => [id, {urls: ["https://a.test/"]}]));
  await assert.rejects(deleteClosedGroup(api, closed("Agent", ["https://a.test/"]), fast), {code: "missing"});
  assert.equal(state.calls.filter(call => call.startsWith("restore")).length, 3);
});

test("automatic deletion follows the chosen rule", () => {
  assert.equal(matchesRule("Claude (MCP)", undefined), false);
  assert.equal(matchesRule("Claude (MCP)", {auto: "off", match: "claude"}), false);
  assert.equal(matchesRule("Claude (MCP)", {auto: "match", match: "codex, CLAUDE"}), true);
  assert.equal(matchesRule("Recipes", {auto: "match", match: "codex, claude"}), false);
  assert.equal(matchesRule("Recipes", {auto: "match", match: " , "}), false);
  assert.equal(matchesRule("", {auto: "match", match: "claude"}), false);
  assert.equal(matchesRule("Recipes", {auto: "all"}), true);
});

test("remembers a group only when its tabs closed with it", () => {
  const entry = {title: "Agent", color: "red", tabIds: [7, 8], urls: ["https://a.test/"]};
  const details = {key: "k", now: 5, via: "window"};
  assert.deepEqual(closedCandidate(entry, [1, 2], details),
    {key: "k", title: "Agent", color: "red", urls: ["https://a.test/"], closedAt: 5, via: "window"});
  assert.equal(closedCandidate(entry, [8], details), null); // ungrouped: Chrome already deleted it
  assert.equal(closedCandidate({...entry, urls: []}, [], details), null); // nothing to match it by later
  assert.equal(closedCandidate(undefined, [], details), null);
});

test("a new browser session turns groups left open at quit into remembered groups", () => {
  const day = 24 * 60 * 60 * 1000;
  const now = 100 * day;
  const live = {
    7: {title: "Agent", color: "red", windowId: 1, tabIds: [70], urls: ["https://a.test/"]},
    8: {title: "Still here", color: "blue", windowId: 1, tabIds: [80], urls: ["https://b.test/"]}
  };
  const stored = {
    "closed:old": closed("Old", ["https://o.test/"], {closedAt: now - 31 * day}),
    "closed:waiting": closed("Waiting", ["https://w.test/"], {closedAt: now - day}),
    "closed:tried": closed("Tried", ["https://t.test/"], {closedAt: now - day, autoTried: true}),
    other: {untouched: true}
  };
  const plan = sessionPlan(live, [8], stored, now, () => "new");
  assert.deepEqual(plan.live, {8: live[8]}); // the extension restarted while this group stayed open
  assert.deepEqual(plan.remove, ["closed:old"]);
  assert.deepEqual(Object.keys(plan.set).sort(), ["closed:new", "closed:waiting"]);
  assert.deepEqual(plan.set["closed:new"], {key: "new", title: "Agent", color: "red", urls: ["https://a.test/"], closedAt: now, via: "quit"});
  // Nothing left over from an earlier session is deleted automatically.
  assert.equal(plan.set["closed:waiting"].autoTried, true);
});
