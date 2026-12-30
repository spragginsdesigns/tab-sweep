#!/usr/bin/env node
// Tab Sweep end-to-end runner.
//   node tests/e2e/run.mjs [--headed] [--only S3[,S5]] [--keep]
// Each scenario gets a fresh Chrome for Testing profile with a patched temp copy of
// extension/ loaded. Prints one PASS/FAIL line per scenario; exits 1 on any failure.
import fs from 'node:fs';
import path from 'node:path';
import { alive, chromeVersion, withTimeout, ensureChrome, launch, makeTempRoot, prepareExtension } from './lib/browser.mjs';
import { AssertionFailure } from './lib/helpers.mjs';
import { diagnostics, scenarios } from './scenarios.mjs';

const argv = process.argv.slice(2);
const headed = argv.includes('--headed');
const keep = argv.includes('--keep');
const onlyIdx = argv.indexOf('--only');
const only = onlyIdx >= 0 ? (argv[onlyIdx + 1] || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) : null;
const SCENARIO_TIMEOUT_MS = 120000;

const names = only ?? Object.keys(scenarios);
for (const n of names) {
  if (!scenarios[n]) {
    console.error(`unknown scenario ${n}; known: ${Object.keys(scenarios).join(', ')}`);
    process.exit(2);
  }
}

const exe = ensureChrome();
const root = makeTempRoot();
const ext = prepareExtension(root);
console.log(`# chrome   ${chromeVersion(exe)}  (${exe})`);
console.log(`# ext      ${ext.id}  copy=${ext.dir}  permissions=${JSON.stringify(ext.manifest.permissions)}`);
console.log(`# workdir  ${root}  headless=${!headed}`);

let failures = 0;
for (const name of names) {
  const udd = path.join(root, 'profile-' + name);
  fs.mkdirSync(udd, { recursive: true });
  const sessions = [];
  const logs = [];
  const t = {
    udd,
    ctx: null,
    log: (...a) => logs.push(a.join(' ')),
    async relaunch(options = {}) {
      await quitChecked(t.ctx);
      t.ctx = await launch({ exe, udd, ext, headless: !headed, ...options });
      sessions.push(t.ctx);
    },
  };
  const started = Date.now();
  let error = null;
  let diag = '';
  try {
    t.ctx = await launch({ exe, udd, ext, headless: !headed });
    sessions.push(t.ctx);
    let timer;
    await Promise.race([
      scenarios[name](t),
      new Promise((_, rej) => (timer = setTimeout(() => rej(new Error(`scenario timed out after ${SCENARIO_TIMEOUT_MS} ms`)), SCENARIO_TIMEOUT_MS))),
    ]).finally(() => clearTimeout(timer));
  } catch (e) {
    error = e;
    diag = await withTimeout(diagnostics(t), 30000, 'diagnostics').catch((d) => 'diagnostics failed: ' + d.message);
  }
  const quitResults = [];
  for (const s of sessions) quitResults.push({ pid: s.pid, gone: await s.quit() });
  const leaked = quitResults.filter((q) => !q.gone || alive(q.pid));
  if (!error && leaked.length) error = new Error(`browser PID(s) still alive after quit: ${leaked.map((q) => q.pid)}`);
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  if (error) {
    failures++;
    const kind = error instanceof AssertionFailure ? 'assertion' : 'error';
    console.log(`FAIL ${name} (${secs}s) ${kind}: ${error.message}`);
    if (!(error instanceof AssertionFailure) && error.stack) console.log(indent(error.stack.split('\n').slice(1, 6).join('\n')));
    if (logs.length) console.log(indent(logs.join('\n')));
    console.log(indent(diag));
    console.log(indent(`profile kept: ${udd}`));
  } else {
    console.log(`PASS ${name} (${secs}s)`);
    if (logs.length) console.log(indent(logs.join('\n')));
    if (!keep) fs.rmSync(udd, { recursive: true, force: true });
  }
  console.log(indent(`browser quit: ${quitResults.map((q) => `pid ${q.pid} ${q.gone ? 'gone' : 'STILL ALIVE'}`).join(', ')}`));
}

if (!failures && !keep) fs.rmSync(root, { recursive: true, force: true });
console.log(`# ${names.length - failures}/${names.length} passed`);
process.exit(failures ? 1 : 0);

async function quitChecked(ctx) {
  if (!ctx) return;
  const gone = await ctx.quit();
  if (!gone) throw new Error(`browser pid ${ctx.pid} did not exit`);
}

function indent(s) {
  return s
    .split('\n')
    .map((l) => '    ' + l)
    .join('\n');
}
