// Reads Chrome's on-disk saved tab group store (the sync LevelDB) from a COPY,
// so the running browser's LOCK is never touched.
//
// Facts this relies on (verified on Chrome for Testing 159):
// - each saved group or saved tab is a key `saved_tab_group-dt-<guid>`;
// - the value is a protobuf; a group record has its title at field path 2.4.2,
//   a tab record has fields under 2.5.x.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ClassicLevel } from 'classic-level';

export function storeDir(udd) {
  return path.join(udd, 'Default', 'Sync Data', 'LevelDB');
}

async function readAll(dir) {
  const db = new ClassicLevel(dir, { keyEncoding: 'buffer', valueEncoding: 'buffer', createIfMissing: false });
  await db.open();
  const out = [];
  try {
    for await (const [k, v] of db.iterator()) out.push({ key: k.toString('latin1'), value: v });
  } finally {
    await db.close();
  }
  return out;
}

// Returns every saved_tab_group data record, decoded. Empty when the store does not exist yet.
export async function readStore(udd) {
  const src = storeDir(udd);
  if (!fs.existsSync(src)) return [];
  const dst = fs.mkdtempSync(path.join(os.tmpdir(), 'tab-sweep-store-'));
  try {
    fs.cpSync(src, dst, { recursive: true });
    fs.rmSync(path.join(dst, 'LOCK'), { force: true });
    const all = await readAll(dst);
    return all
      .filter((e) => e.key.startsWith('saved_tab_group-dt-'))
      .map(({ key, value }) => {
        const guid = key.slice('saved_tab_group-dt-'.length);
        let fields;
        try {
          fields = flat(decodePb(value));
        } catch (e) {
          fields = ['undecodable: ' + e.message];
        }
        const title = fields.find((f) => f.startsWith('2.4.2='));
        const isTab = fields.some((f) => f.startsWith('2.5.'));
        return {
          guid,
          kind: title !== undefined ? 'group' : isTab ? 'tab' : 'other',
          title: title !== undefined ? title.slice('2.4.2='.length) : undefined,
          fields,
        };
      });
  } finally {
    fs.rmSync(dst, { recursive: true, force: true });
  }
}

// Saved groups currently in the store: [{guid, title}].
export async function storeGroups(udd) {
  return (await readStore(udd)).filter((r) => r.kind === 'group').map(({ guid, title }) => ({ guid, title }));
}

export async function groupInStore(udd, title) {
  return (await storeGroups(udd)).some((g) => g.title === title);
}

// Human-readable dump for failure output.
export async function formatStore(udd) {
  const recs = await readStore(udd);
  if (!recs.length) return '  (store empty or missing: ' + storeDir(udd) + ')';
  const lines = [];
  for (const r of recs) {
    if (r.kind === 'group') lines.push(`  group ${r.guid}  title=${JSON.stringify(r.title)}`);
  }
  for (const r of recs) {
    if (r.kind === 'group') continue;
    const strs = r.fields.filter((f) => /^2\.5\.1=/.test(f) || (/^2\.5\.[\d.]+=/.test(f) && /=[^0-9]/.test(f)) && !/=hex:|=f(32|64):/.test(f));
    lines.push(`  ${r.kind.padEnd(5)} ${r.guid}  ${strs.join('  ').slice(0, 220)}`);
  }
  return lines.join('\n');
}

// ---------- schema-less protobuf ----------
function readVarint(buf, pos) {
  let result = 0n;
  let shift = 0n;
  let b;
  do {
    if (pos >= buf.length) throw new Error('varint overflow');
    b = buf[pos++];
    result |= BigInt(b & 0x7f) << shift;
    shift += 7n;
  } while (b & 0x80);
  return [result, pos];
}

export function decodePb(buf, depth = 0) {
  const fields = [];
  let pos = 0;
  while (pos < buf.length) {
    let tag;
    [tag, pos] = readVarint(buf, pos);
    const fno = Number(tag >> 3n);
    const wt = Number(tag & 7n);
    if (fno === 0) throw new Error('field 0');
    if (wt === 0) {
      let v;
      [v, pos] = readVarint(buf, pos);
      fields.push([fno, v.toString()]);
    } else if (wt === 1) {
      if (pos + 8 > buf.length) throw new Error('f64');
      fields.push([fno, 'f64:' + buf.readBigUInt64LE(pos).toString()]);
      pos += 8;
    } else if (wt === 5) {
      if (pos + 4 > buf.length) throw new Error('f32');
      fields.push([fno, 'f32:' + buf.readUInt32LE(pos)]);
      pos += 4;
    } else if (wt === 2) {
      let len;
      [len, pos] = readVarint(buf, pos);
      len = Number(len);
      if (pos + len > buf.length) throw new Error('len');
      const sub = buf.subarray(pos, pos + len);
      pos += len;
      fields.push([fno, decodeLen(sub, depth)]);
    } else throw new Error('wiretype ' + wt);
  }
  return fields;
}

function decodeLen(sub, depth) {
  const s = sub.toString('utf8');
  const printable = sub.length > 0 && /^[\x20-\x7e\u00a0-\uffff]*$/.test(s) && !s.includes('\ufffd');
  if (printable && sub.length < 400) return s;
  if (depth < 8) {
    try {
      return { msg: decodePb(sub, depth + 1) };
    } catch {}
  }
  if (printable) return s;
  return 'hex:' + sub.toString('hex');
}

function flat(fields, prefix = '') {
  const out = [];
  for (const [f, v] of fields) {
    const p = prefix ? `${prefix}.${f}` : `${f}`;
    if (v && typeof v === 'object' && v.msg) out.push(...flat(v.msg, p));
    else out.push(`${p}=${typeof v === 'string' && v.length > 160 ? v.slice(0, 160) + '…' : v}`);
  }
  return out;
}
