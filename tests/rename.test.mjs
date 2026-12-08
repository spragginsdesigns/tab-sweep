import test from "node:test";
import assert from "node:assert/strict";
import {renameGroup} from "../extension/rename-group.mjs";

function groupStore() {
  const groups = new Map([41, 42].map(id => [id, {id, title: "Build", shared: false}]));
  const api = {
    async get(id) {
      if (!groups.has(id)) throw new Error("No group with ID " + id);
      return {...groups.get(id)};
    },
    async update(id, changes) { Object.assign(groups.get(id), changes); }
  };
  return {groups, api};
}

test("updates only the chosen ID when two titles match", async () => {
  const {api} = groupStore();
  const renamed = await renameGroup(api, await api.get(42), "✅ Keep");
  assert.equal(renamed.title, "✅ Keep");
  assert.equal((await api.get(41)).title, "Build");
});
test("refuses an edit after another window changes the title", async () => {
  const {api} = groupStore();
  const target = await api.get(42);
  await api.update(42, {title: "Somebody renamed this"});
  await assert.rejects(renameGroup(api, target, "Overwrite"), /changed/);
  assert.equal((await api.get(42)).title, "Somebody renamed this");
});
test("checks shared status again before renaming", async () => {
  const {api} = groupStore();
  const target = await api.get(41);
  await api.update(41, {shared: true});
  await assert.rejects(renameGroup(api, target, "Public name"), /changed/);
});
test("cannot redirect a closed group's edit to its duplicate", async () => {
  const {api, groups} = groupStore();
  const target = await api.get(42);
  groups.delete(42);
  await assert.rejects(renameGroup(api, target, "Other"), /No group/);
  assert.equal((await api.get(41)).title, "Build");
});
test("requires Chrome to read back the requested name", async () => {
  const {api} = groupStore();
  api.update = async () => {};
  await assert.rejects(renameGroup(api, await api.get(42), "Draft"), /different name/);
});
