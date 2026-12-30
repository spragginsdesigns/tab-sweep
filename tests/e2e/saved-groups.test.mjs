// Checks extension/saved-groups.mjs against classic-level, a wrapper of the real LevelDB:
// random writes, deletes, compactions and reopened logs, with and without compression.
// Run: node --test tests/e2e/saved-groups.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ClassicLevel } from 'classic-level';
import { readSavedGroups } from '../../extension/saved-groups.mjs';

const io = {
  read: async (url) => new Uint8Array(fs.readFileSync(fileURLToPath(url))),
  list: async (url) => fs.readdirSync(fileURLToPath(url), { withFileTypes: true }).map((d) => ({ name: d.name, dir: d.isDirectory() })),
};
const varint = (n) => {
  const out = [];
  for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) | 128);
  return Buffer.from([...out, n]);
};
const field = (id, value) => (typeof value === 'number'
  ? Buffer.concat([varint(id * 8), varint(value)])
  : Buffer.concat([varint(id * 8 + 2), varint(Buffer.byteLength(value)), Buffer.from(value)]));
const all = (...parts) => Buffer.concat(parts);
const TIME = 13411670000000000; // microseconds since 1601, above 32 bits

for (const [seed, compression] of [[1, true], [22, true], [333, false]]) {
  test(`matches LevelDB on random data (seed ${seed}, ${compression ? 'Snappy' : 'no compression'})`, async () => {
    let state = seed;
    const random = (n) => (state = (state * 48271) % 2147483647) % n;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tab-sweep-reader-'));
    const dir = path.join(root, 'Sync Data', 'LevelDB');
    fs.mkdirSync(dir, { recursive: true });
    const options = { keyEncoding: 'buffer', valueEncoding: 'buffer', writeBufferSize: 32768, compression };
    let db = new ClassicLevel(dir, options);
    try {
      const want = new Map();
      let tables = 0;
      for (let step = 0; step < 8; step++) {
        const ops = [];
        for (let i = 0; i < 300; i++) {
          const id = `g${random(200)}`;
          const key = (name) => Buffer.from(`saved_tab_group-dt-${name}`);
          const noise = ['bookmarks-dt-', 'saved_tab_group-md-', 'sessions-dt-', 'zzz-'][random(4)] + random(5000);
          ops.push({ type: 'put', key: Buffer.from(noise), value: Buffer.alloc(random(900), `x${random(99)}`) });
          if (random(3) === 0) {
            want.delete(id);
            ops.push({ type: 'del', key: key(id) });
            continue;
          }
          const title = `✅ ${random(1e6)}${'pad'.repeat(random(60))}`;
          want.set(id, title);
          ops.push({ type: 'put', key: key(id), value: all(field(1, 1), field(2, all(field(1, id), field(3, TIME), field(4, all(field(2, title), field(3, 9)))))) });
          ops.push({ type: 'put', key: key(`t${id}`), value: field(2, all(field(1, `t${id}`), field(5, all(field(1, id), field(3, `https://e.com/${id}`))))) });
        }
        for (let i = 0; i < ops.length; i += 97) await db.batch(ops.slice(i, i + 97));
        if (random(3) === 0) await db.compactRange(Buffer.from('a'), Buffer.from('zzzz'));
        if (random(3) === 0) {
          await db.close();
          db = new ClassicLevel(dir, options);
          await db.open();
        }
        const groups = await readSavedGroups(io, `${pathToFileURL(root).href}/`);
        assert.deepEqual(new Map(groups.map((g) => [g.guid, g.title]).sort()), new Map([...want].sort()), `step ${step}`);
        assert.ok(groups.every((g) => g.color === 'orange' && g.urls[0] === `https://e.com/${g.guid}` && g.updatedAt === TIME / 1000 - 11644473600000));
        tables += fs.readdirSync(dir).filter((name) => name.endsWith('.ldb')).length;
      }
      assert.ok(tables > 0, 'the data never reached a table file');
    } finally {
      await db.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
}
