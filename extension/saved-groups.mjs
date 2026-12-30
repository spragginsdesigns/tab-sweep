// Lists every tab group saved in this Chrome profile, including the closed ones no extension
// API reports. Chrome keeps them in a LevelDB database in the profile folder. An extension can
// read that folder once the person turns on "Allow access to file URLs". Nothing is written.
// `io` is {read(url) -> Uint8Array, list(url) -> [{name, dir}]}, so the tests can pass a stand-in.

const PREFIX = "saved_tab_group-dt-";
const COLORS = ["grey", "grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"];
const EPOCH = 11644473600000; // milliseconds from 1601, Chrome's epoch, to 1970
const text = new TextDecoder();
const latin = bytes => String.fromCharCode(...bytes);

export class StoreError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const damaged = detail => new StoreError("damaged", "Chrome’s saved group list couldn’t be read (" + detail + ").");

// ---------- bytes ----------
class Bytes {
  constructor(data) {
    this.data = data;
    this.at = 0;
  }
  get more() { return this.at < this.data.length; }
  take(length) {
    if (length < 0 || this.at + length > this.data.length) throw damaged("cut short");
    return this.data.subarray(this.at, this.at += length);
  }
  byte() { return this.take(1)[0]; }
  // Multiplies instead of shifting, because timestamps and sequence numbers exceed 32 bits.
  varint() {
    let value = 0;
    for (let scale = 1, i = 0; i < 10; i++, scale *= 128) {
      const next = this.byte();
      value += (next & 127) * scale;
      if (next < 128) return value;
    }
    throw damaged("bad number");
  }
  chunk() { return this.take(this.varint()); }
}
const uint32 = (data, at) => (data[at] | data[at + 1] << 8 | data[at + 2] << 16 | data[at + 3] << 24) >>> 0;

// ---------- LevelDB ----------
// A log is 32 KB blocks of [checksum 4][length 2][type 1][payload]. A record may span blocks.
// Chrome may be appending while this reads, so an unfinished last record is ignored.
export function logRecords(data) {
  const records = [];
  let parts = null;
  for (let at = 0; at + 7 <= data.length;) {
    const room = 32768 - at % 32768;
    if (room < 7) { at += room; continue; }
    const length = data[at + 4] | data[at + 5] << 8;
    const type = data[at + 6];
    if (type === 0 && length === 0) { at += room; continue; } // preallocated space
    if (at + 7 + length > data.length) break;
    const payload = data.subarray(at + 7, at + 7 + length);
    at += 7 + length;
    if (type === 1) { records.push(payload); parts = null; }
    else if (type === 2) parts = [payload];
    else if (parts && (type === 3 || type === 4)) {
      parts.push(payload);
      if (type === 4) { records.push(join(parts)); parts = null; }
    }
  }
  return records;
}
function join(parts) {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { whole.set(part, at); at += part.length; }
  return whole;
}

// The manifest says which files are current. A leftover file could bring back a deleted group.
export function liveFiles(manifest) {
  const tables = new Map();
  let log = 0;
  let previous = 0;
  for (const record of logRecords(manifest)) {
    const edit = new Bytes(record);
    while (edit.more) {
      const tag = edit.varint();
      if (tag === 1) edit.chunk();
      else if (tag === 2) log = edit.varint();
      else if (tag === 3 || tag === 4) edit.varint();
      else if (tag === 5) { edit.varint(); edit.chunk(); }
      else if (tag === 6) { edit.varint(); tables.delete(edit.varint()); }
      else if (tag === 7) {
        edit.varint();
        const number = edit.varint();
        edit.varint();
        const [first, last] = [edit.chunk(), edit.chunk()].map(key => latin(key.subarray(0, -8)));
        tables.set(number, {first, last});
      } else if (tag === 9) previous = edit.varint();
      else throw damaged("unknown manifest entry " + tag);
    }
  }
  return {tables, log, previous};
}

export function unsnap(data) {
  const input = new Bytes(data);
  const out = new Uint8Array(input.varint());
  let at = 0;
  while (input.more) {
    const tag = input.byte();
    let length = (tag >> 2) + 1;
    if ((tag & 3) === 0) {
      if (length > 60) length = input.take(length - 60).reduce((sum, byte, i) => sum + byte * 256 ** i, 1);
      if (at + length > out.length) throw damaged("bad compression");
      out.set(input.take(length), at);
      at += length;
      continue;
    }
    let offset;
    if ((tag & 3) === 1) { length = (tag >> 2 & 7) + 4; offset = (tag >> 5) * 256 + input.byte(); }
    else offset = input.take((tag & 3) === 2 ? 2 : 4).reduce((sum, byte, i) => sum + byte * 256 ** i, 0);
    if (!offset || offset > at || at + length > out.length) throw damaged("bad compression");
    // A copy may overlap what it is writing, so go byte by byte.
    for (; length; length--, at++) out[at] = out[at - offset];
  }
  if (at !== out.length) throw damaged("bad compression");
  return out;
}

function* blockEntries(file, handle) {
  const end = handle.offset + handle.size;
  if (end + 5 > file.length) throw damaged("table cut short");
  let block = file.subarray(handle.offset, end);
  if (file[end] === 1) block = unsnap(block);
  else if (file[end] !== 0) throw damaged("unknown compression");
  const entries = new Bytes(block.subarray(0, block.length - 4 - 4 * uint32(block, block.length - 4)));
  let key = "";
  while (entries.more) {
    const shared = entries.varint();
    const added = entries.varint();
    const size = entries.varint();
    key = key.slice(0, shared) + latin(entries.take(added));
    yield [key, entries.take(size)];
  }
}
const handleFrom = bytes => ({offset: bytes.varint(), size: bytes.varint()});

// Yields the tab group records of one table. Blocks without any are never unpacked.
function* tableEntries(file) {
  if (file.length < 48 || uint32(file, file.length - 8) !== 0x8b80fb57 || uint32(file, file.length - 4) !== 0xdb477524) {
    throw damaged("not a table");
  }
  const footer = new Bytes(file.subarray(-48));
  handleFrom(footer);
  for (const [last, value] of blockEntries(file, handleFrom(footer))) {
    if (last.slice(0, -8) < PREFIX) continue; // the whole block sorts before the tab groups
    for (const [key, data] of blockEntries(file, handleFrom(new Bytes(value)))) {
      const name = key.slice(0, -8);
      if (name.startsWith(PREFIX)) {
        const tail = Uint8Array.from(key.slice(-8), char => char.charCodeAt(0));
        yield {name, order: uint32(tail, 4) * 2 ** 24 + (uint32(tail, 0) >>> 8), data: tail[0] === 1 ? data : null};
      } else if (name > PREFIX) return;
    }
  }
}

function* logEntries(file) {
  for (const record of logRecords(file)) {
    const batch = new Bytes(record);
    const head = batch.take(12);
    let order = uint32(head, 0) + uint32(head, 4) * 2 ** 32;
    for (; batch.more; order++) {
      const type = batch.byte();
      if (type > 1) throw damaged("unknown log entry");
      const name = latin(batch.chunk());
      const data = type === 1 ? batch.chunk() : null;
      if (name.startsWith(PREFIX)) yield {name, order, data};
    }
  }
}

async function records(io, dir) {
  const current = text.decode(await io.read(dir + "CURRENT")).trim();
  if (!/^MANIFEST-\d+$/.test(current)) throw damaged("no manifest");
  const {tables, log, previous} = liveFiles(await io.read(dir + current));
  const newest = new Map();
  const add = entries => {
    for (const entry of entries) {
      if (!(newest.get(entry.name)?.order > entry.order)) newest.set(entry.name, entry);
    }
  };
  const names = new Map((await io.list(dir)).map(item => [item.name.toLowerCase(), item.name]));
  for (const [number, range] of tables) {
    if (range.last < PREFIX || (range.first > PREFIX && !range.first.startsWith(PREFIX))) continue;
    const base = String(number).padStart(6, "0");
    add(tableEntries(await io.read(dir + (names.get(base + ".ldb") || names.get(base + ".sst") || base + ".ldb"))));
  }
  for (const name of names.values()) {
    const number = /^(\d+)\.log$/i.exec(name)?.[1];
    if (number !== undefined && (Number(number) >= log || Number(number) === previous)) add(logEntries(await io.read(dir + name)));
  }
  return [...newest.values()].filter(entry => entry.data);
}

// ---------- Chrome's records ----------
// Field numbers come from saved_tab_group_data.proto and saved_tab_group_specifics.proto.
function message(data) {
  const fields = {};
  const bytes = new Bytes(data);
  while (bytes.more) {
    const tag = bytes.varint();
    const wire = tag % 8;
    if (wire > 2 && wire !== 5) throw damaged("unknown record");
    fields[Math.floor(tag / 8)] = wire === 0 ? bytes.varint() : wire === 2 ? bytes.chunk() : bytes.take(wire === 1 ? 8 : 4);
  }
  return fields;
}
const string = value => value ? text.decode(value) : "";

export function decodeGroups(entries) {
  const groups = new Map();
  const tabs = [];
  for (const {data} of entries) {
    const outer = message(data);
    if (!outer[2]) continue;
    const item = message(outer[2]);
    if (item[4]) {
      const look = message(item[4]);
      const local = outer[3] ? message(outer[3]) : {};
      if (local[7]) continue; // Chrome hides the original of a group that became shared
      groups.set(string(item[1]), {
        guid: string(item[1]), title: string(look[2]), color: COLORS[look[3] || 0] || "grey",
        updatedAt: item[3] ? Math.round(item[3] / 1000 - EPOCH) : 0, urls: []
      });
    } else if (item[5]) {
      const tab = message(item[5]);
      tabs.push({group: string(tab[1]), position: tab[2] || 0, url: string(tab[3])});
    }
  }
  tabs.sort((a, b) => a.position - b.position);
  for (const tab of tabs) groups.get(tab.group)?.urls.push(tab.url);
  // Chrome doesn't show a group that has no tabs, for example while it is still syncing.
  return [...groups.values()].filter(group => group.urls.length);
}

// Chrome tidies its files now and then. If one moves while this reads, start over.
export async function readSavedGroups(io, profile, attempts = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      return decodeGroups(await records(io, profile + "Sync%20Data/LevelDB/"));
    } catch (error) {
      if (attempt >= attempts) throw error;
      await new Promise(resolve => setTimeout(resolve, 150 * attempt));
    }
  }
}

// ---------- finding this profile ----------
const HOMES = {
  win: {users: "file:///C:/Users/", data: ["Google/Chrome", "Google/Chrome%20Beta", "Google/Chrome%20Dev", "Google/Chrome%20SxS", "Chromium"]
    .map(name => "AppData/Local/" + name + "/User%20Data/")},
  mac: {users: "file:///Users/", data: ["Google/Chrome", "Google/Chrome%20Beta", "Google/Chrome%20Dev", "Google/Chrome%20Canary", "Chromium"]
    .map(name => "Library/Application%20Support/" + name + "/")},
  linux: {users: "file:///home/", data: ["google-chrome", "google-chrome-beta", "google-chrome-unstable", "chromium"].map(name => ".config/" + name + "/")}
};

// chrome://version shows the profile folder as a plain path.
export function profileUrl(path) {
  const clean = path.trim().replace(/^"|"$/g, "").replace(/\\/g, "/").replace(/\/+$/, "");
  if (!/^([a-z]:\/|\/)./i.test(clean)) return "";
  return "file://" + (clean.startsWith("/") ? "" : "/") + clean.split("/")
    .map((part, i) => i === 0 && /^[a-z]:$/i.test(part) ? part : encodeURIComponent(part)).join("/") + "/";
}

// This extension just saved `marker` in its own storage. Only the profile it runs in holds it.
export async function isThisProfile(io, profile, extensionId, marker) {
  const dir = profile + "Local%20Extension%20Settings/" + extensionId + "/";
  const files = await io.list(dir).catch(() => []);
  for (const {name} of files.filter(file => /\.(log|ldb)$/i.test(file.name)).reverse()) {
    const data = await io.read(dir + name).catch(() => new Uint8Array());
    if (text.decode(data).includes(marker)) return true;
  }
  return false;
}

export async function findProfile(io, os, extensionId, marker) {
  const home = HOMES[os];
  if (!home) return "";
  for (const user of (await io.list(home.users).catch(() => [])).filter(item => item.dir)) {
    for (const data of home.data) {
      const root = home.users + encodeURIComponent(user.name) + "/" + data;
      const folders = await io.list(root).catch(() => []);
      for (const folder of folders.filter(item => item.dir && /^(Default|Profile \d+)$/.test(item.name))) {
        const profile = root + encodeURIComponent(folder.name) + "/";
        if (await isThisProfile(io, profile, extensionId, marker)) return profile;
      }
    }
  }
  return "";
}

// ---------- the extension's own file access ----------
export function parseListing(html) {
  return [...html.matchAll(/addRow\(("(?:[^"\\]|\\.)*"),"(?:[^"\\]|\\.)*",([01])/g)]
    .map(([, name, dir]) => ({name: JSON.parse(name), dir: dir === "1"})).filter(item => item.name !== "..");
}
export const fileAccess = {
  async read(url) { return new Uint8Array(await (await fetch(url, {cache: "no-store"})).arrayBuffer()); },
  async list(url) { return parseListing(await (await fetch(url, {cache: "no-store"})).text()); }
};

// ---------- matching with what is already listed ----------
// Chrome gives extensions no shared ID, so pair each known group with the saved record that has
// its name and color, most pages in common first. Whatever is left is closed and unlisted.
export function unlisted(saved, known) {
  const left = [...saved];
  const pairs = [];
  known.forEach((group, k) => {
    const pages = new Set(group.urls);
    for (const record of saved) {
      if (record.title !== (group.title || "") || record.color !== group.color) continue;
      pairs.push({k, record, common: record.urls.filter(url => pages.has(url)).length});
    }
  });
  const used = new Set();
  const matched = new Map();
  for (const {k, record} of pairs.sort((a, b) => b.common - a.common)) {
    if (used.has(k) || !left.includes(record)) continue;
    used.add(k);
    matched.set(known[k], record);
    left.splice(left.indexOf(record), 1);
  }
  return {left, matched};
}
