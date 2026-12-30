import test from "node:test";
import assert from "node:assert/strict";
import {findProfile, parseListing, profileUrl, readSavedGroups, unlisted, unsnap} from "../extension/saved-groups.mjs";
import {findOpened} from "../extension/sweep-core.mjs";

const bytes = (...parts) => Uint8Array.from(parts.flatMap(part =>
  typeof part === "string" ? [...new TextEncoder().encode(part)] : typeof part === "number" ? [part] : [...part]));
const varint = n => n > 127 ? [(n % 128) | 128, ...varint(Math.floor(n / 128))] : [n];
const chunk = value => { const data = bytes(value); return bytes(varint(data.length), data); };
const field = (id, value) => typeof value === "number" ? bytes(varint(id * 8), varint(value)) : bytes(varint(id * 8 + 2), chunk(value));
const record = data => bytes(0, 0, 0, 0, data.length & 255, data.length >> 8, 1, data);
const batch = (order, ...ops) => record(bytes([order, 0, 0, 0, 0, 0, 0, 0], [ops.length, 0, 0, 0], ...ops));
const put = (id, value) => bytes(1, chunk("saved_tab_group-dt-" + id), chunk(value));
const drop = id => bytes(0, chunk("saved_tab_group-dt-" + id));
const group = (id, title, color, local) => bytes(field(1, 1), field(2, bytes(field(1, id), field(4, bytes(field(2, title), field(3, color))))),
  local ? field(3, local) : []);
const tab = (id, owner, url, position = 0) => field(2, bytes(field(1, id), field(5, bytes(field(1, owner), field(2, position), field(3, url)))));

// A stand-in for the file system: {url: bytes}.
const disk = files => ({
  async read(url) { if (!files[url]) throw new TypeError("Failed to fetch"); return files[url]; },
  async list(url) {
    const names = new Map(Object.keys(files).filter(name => name.startsWith(url)).map(name => {
      const [first, ...rest] = name.slice(url.length).split("/");
      return [decodeURIComponent(first), rest.length > 0];
    }));
    if (!names.size) throw new TypeError("Failed to fetch");
    return [...names].map(([name, dir]) => ({name, dir}));
  }
});
const PROFILE = "file:///P/";
const DB = PROFILE + "Sync%20Data/LevelDB/";
const store = (...logs) => ({
  [DB + "CURRENT"]: bytes("MANIFEST-000001\n"), [DB + "MANIFEST-000001"]: record(bytes(2, 3)), [DB + "000003.log"]: bytes(...logs)
});

test("lists saved groups with their pages in order, and leaves out deleted, hidden and empty ones", async () => {
  const files = store(
    batch(1, put("a", group("a", "✅Claude", 2)), put("t2", tab("t2", "a", "https://b.com/", 1)), put("t1", tab("t1", "a", "https://a.com/"))),
    batch(9, put("b", group("b", "Deleted", 1)), put("t3", tab("t3", "b", "https://c.com/")), drop("b")),
    batch(20, put("c", group("c", "Now shared", 1, field(7, 1))), put("t4", tab("t4", "c", "https://d.com/"))),
    batch(30, put("d", group("d", "No tabs yet", 1)))
  );
  files[DB + "000002.log"] = batch(99, put("old", group("old", "From a leftover log", 1)), put("t9", tab("t9", "old", "https://e.com/")));
  assert.deepEqual(await readSavedGroups(disk(files), PROFILE),
    [{guid: "a", title: "✅Claude", color: "blue", updatedAt: 0, urls: ["https://a.com/", "https://b.com/"]}]);
});

test("ignores a record Chrome is still writing, and reports a missing or damaged store", async () => {
  const whole = batch(1, put("a", group("a", "Whole", 1)), put("t", tab("t", "a", "https://a.com/")));
  const files = store(whole, batch(5, drop("a")).slice(0, -3));
  assert.equal((await readSavedGroups(disk(files), PROFILE)).length, 1);
  await assert.rejects(readSavedGroups(disk({}), PROFILE, 1), /Failed to fetch/);
  await assert.rejects(readSavedGroups(disk({...files, [DB + "CURRENT"]: bytes("nonsense")}), PROFILE, 1), /couldn’t be read/);
});

test("reads again when Chrome tidies its files midway", async () => {
  const files = store(batch(1, put("a", group("a", "Back", 1)), put("t", tab("t", "a", "https://a.com/"))));
  const io = disk(files);
  let failures = 1;
  const read = io.read;
  io.read = async url => { if (url.endsWith(".log") && failures-- > 0) throw new TypeError("Failed to fetch"); return read(url); };
  assert.equal((await readSavedGroups(io, PROFILE))[0].title, "Back");
});

test("unpacks Snappy, including a copy that overlaps itself, and rejects bad data", () => {
  assert.equal(new TextDecoder().decode(unsnap(bytes(9, 2 << 2, "abc", (2 << 2) | 1, 3))), "abcabcabc");
  assert.throws(() => unsnap(bytes(9, 0, "a", (2 << 2) | 1, 5)), /bad compression/);
  assert.throws(() => unsnap(bytes(9, 2 << 2, "abc")), /bad compression/);
});

test("finds the profile that holds the marker, not another profile or account", async () => {
  const at = (user, folder) => `file:///C:/Users/${user}/AppData/Local/Google/Chrome/User%20Data/${folder}/Local%20Extension%20Settings/ext/000003.log`;
  const io = disk({[at("Someone%20Else", "Default")]: bytes("other"), [at("Me", "Default")]: bytes("other"), [at("Me", "Profile%202")]: bytes("x MARK x")});
  assert.equal(await findProfile(io, "win", "ext", "MARK"), "file:///C:/Users/Me/AppData/Local/Google/Chrome/User%20Data/Profile%202/");
  assert.equal(await findProfile(io, "win", "ext", "ABSENT"), "");
  assert.equal(await findProfile(io, "cros", "ext", "MARK"), "");
  const mac = "file:///Users/me/Library/Application%20Support/Google/Chrome/Default/";
  assert.equal(await findProfile(disk({[mac + "Local%20Extension%20Settings/ext/1.log"]: bytes("MARK")}), "mac", "ext", "MARK"), mac);
});

test("turns a pasted profile path into a file address", () => {
  assert.equal(profileUrl(" \"C:\\Users\\A B\\User Data\\Profile 1\\\" "), "file:///C:/Users/A%20B/User%20Data/Profile%201/");
  assert.equal(profileUrl("/Users/me/Chrome/Default"), "file:///Users/me/Chrome/Default/");
  assert.equal(profileUrl("https://example.com/"), "");
  assert.equal(profileUrl(""), "");
});

test("reads Chrome's folder listing", () => {
  assert.deepEqual(parseListing('<script>addRow("..","..",1,0,"0 B",0,"");</script><script>addRow("A \\"b\\"","A%20b",1,0,"0 B",0,"");</script>' +
    '<script>addRow("1.log","1.log",0,5,"5 B",0,"");</script>'), [{name: 'A "b"', dir: true}, {name: "1.log", dir: false}]);
});

test("leaves only the saved groups that nothing else on the page accounts for", () => {
  const saved = [
    {guid: "1", title: "Claude", color: "blue", urls: ["https://a.com/"]}, {guid: "2", title: "Claude", color: "blue", urls: ["https://b.com/"]},
    {guid: "3", title: "Claude", color: "cyan", urls: ["https://b.com/"]}
  ];
  const open = {title: "Claude", color: "blue", urls: ["https://b.com/", "https://new.com/"]};
  const stale = {title: "Gone", color: "red", urls: ["https://a.com/"]};
  const {left, matched} = unlisted(saved, [open, stale]);
  assert.deepEqual(left.map(item => item.guid), ["1", "3"]);
  assert.equal(matched.get(open).guid, "2");
  assert.equal(matched.has(stale), false);
});

test("takes only a newly opened, unshared group that matches exactly", async () => {
  const target = {title: "Claude", color: "blue", urls: ["https://a.com/", "https://b.com/"]};
  const api = (extra, urls = target.urls) => ({
    tabGroups: {query: async () => [{id: 7, title: "Claude", color: "blue", windowId: 1, ...extra}]},
    tabs: {query: async () => urls.map((url, i) => ({id: i, groupId: 7, url: "", pendingUrl: url}))}
  });
  assert.equal((await findOpened(api(), [target], new Set())).group.id, 7);
  assert.equal(await findOpened(api(), [target], new Set([7])), null);
  assert.equal(await findOpened(api({shared: true}), [target], new Set()), null);
  assert.equal(await findOpened(api({color: "red"}), [target], new Set()), null);
  assert.equal(await findOpened(api({}, ["https://a.com/"]), [target], new Set()), null);
});
