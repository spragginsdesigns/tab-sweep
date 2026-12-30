// Chrome for Testing discovery, the patched extension copy, launch/quit, and
// evaluation inside the extension's own service worker.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const E2E = path.resolve(HERE, '..');
export const REPO = path.resolve(E2E, '..', '..');
export const EXTENSION_SRC = path.join(REPO, 'extension');
const BROWSERS = path.join(E2E, '.browsers');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SW_CALL_MS = 20000;

export function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, rej) => {
      timer = setTimeout(() => rej(Object.assign(new Error(`${label} timed out after ${ms} ms`), { timeout: true })), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

export async function waitFor(fn, { timeout = 5000, interval = 250 } = {}) {
  const end = Date.now() + timeout;
  let last;
  for (;;) {
    last = await fn();
    if (last) return last;
    if (Date.now() >= end) return last;
    await sleep(interval);
  }
}

// ---------- Chrome for Testing ----------
const EXE_NAMES = new Set(['Google Chrome for Testing', 'chrome', 'chrome.exe']);

function findExecutable(root) {
  if (!fs.existsSync(root)) return null;
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 7) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p, depth + 1);
      else if (EXE_NAMES.has(ent.name) && (process.platform !== 'darwin' || p.includes('/Contents/MacOS/'))) found.push(p);
    }
  };
  walk(root, 0);
  // Newest build wins (directory names carry the build id).
  return found.sort().at(-1) ?? null;
}

export function ensureChrome() {
  const env = process.env.TAB_SWEEP_CHROME;
  if (env) {
    if (!fs.existsSync(env)) throw new Error(`TAB_SWEEP_CHROME points to a missing file: ${env}`);
    return env;
  }
  let exe = findExecutable(BROWSERS);
  if (exe) return exe;
  console.log(`# Chrome for Testing not cached; installing chrome@stable into ${BROWSERS}`);
  execFileSync('npx', ['--yes', '@puppeteer/browsers', 'install', 'chrome@stable', '--path', BROWSERS], {
    cwd: E2E,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  exe = findExecutable(BROWSERS);
  if (!exe) throw new Error('Chrome for Testing install finished but no executable was found under ' + BROWSERS);
  return exe;
}

export function chromeVersion(exe) {
  try {
    return execFileSync(exe, ['--version'], { encoding: 'utf8' }).trim();
  } catch {
    return '(unknown version)';
  }
}

// ---------- patched extension copy ----------
// chrome.permissions.request cannot be accepted by automation, so the copy has every
// optional permission granted up front. A tiny driver page is added to the COPY only;
// it is used to wake a stopped service worker. extension/ itself is never modified.
export const DRIVER_PAGE = 'e2e-driver.html';

export function prepareExtension(workRoot) {
  const dst = path.join(workRoot, 'extension');
  fs.rmSync(dst, { recursive: true, force: true });
  fs.cpSync(EXTENSION_SRC, dst, { recursive: true });
  const mf = path.join(dst, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
  const perms = new Set([...(manifest.permissions ?? []), ...(manifest.optional_permissions ?? [])]);
  manifest.permissions = [...perms];
  delete manifest.optional_permissions;
  fs.writeFileSync(mf, JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(dst, DRIVER_PAGE), '<!doctype html><title>e2e driver</title>');
  return { dir: dst, manifest, id: extensionId(manifest, dst) };
}

// Same derivation Chrome uses: sha256 of the public key (or of the unpacked path),
// first 16 bytes, hex digits mapped to a-p.
export function extensionId(manifest, dir) {
  const input = manifest.key ? Buffer.from(manifest.key, 'base64') : Buffer.from(path.resolve(dir));
  const hex = crypto.createHash('sha256').update(input).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

// ---------- launch / quit ----------
// `detachable: true` allows ctx.unwatched(), and skips the check that the worker answers.
export async function launch({ exe, udd, ext, headless = true, detachable = false }) {
  const browser = await puppeteer.launch({
    executablePath: exe,
    userDataDir: udd,
    headless,
    pipe: !detachable,
    // Load the extension at browser startup with --load-extension (Chrome for Testing
    // still honours it), not puppeteer's enableExtensions. enableExtensions installs it
    // over CDP after startup and the install is not kept in the profile, so on a relaunch
    // the extension would be a fresh install that never sees runtime.onStartup, unlike a
    // real user's restart (verified on Chrome for Testing 159).
    ignoreDefaultArgs: ['--disable-sync', '--disable-extensions'],
    args: [
      `--load-extension=${ext.dir}`,
      `--disable-extensions-except=${ext.dir}`,
      '--window-size=1000,760',
      '--no-default-browser-check',
      '--no-first-run',
    ],
    defaultViewport: null,
  });
  const pid = browser.process()?.pid;
  const ctx = new Session(browser, pid, ext, udd);
  if (detachable) return ctx;
  try {
    await ctx.worker(); // proves the extension loaded and its worker is reachable
    const wins = await ctx.sw(async () => (await chrome.windows.getAll({ windowTypes: ['normal'] })).map((w) => w.id));
    ctx.mainWindowId = wins[0];
  } catch (e) {
    await ctx.quit(); // never leave our own browser behind
    throw e;
  }
  return ctx;
}

export function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// Runs `fn(...args)` in the target and returns its JSON value. fn must be self-contained.
async function cdpEvaluate(session, fn, args) {
  const expression = `(${fn.toString()})(...${JSON.stringify(args)})`;
  const r = await session.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) {
    const d = r.exceptionDetails;
    throw new Error('service worker threw: ' + (d.exception?.description || d.text));
  }
  return r.result.value;
}

class Session {
  constructor(browser, pid, ext, udd) {
    this.browser = browser;
    this.pid = pid;
    this.ext = ext;
    this.udd = udd;
    this.origin = `chrome-extension://${ext.id}/`;
    this._worker = null;
    this.closed = false;
    browser.on('targetdestroyed', (t) => {
      if (t.type() === 'service_worker' && t.url().startsWith(this.origin)) this._worker = null;
    });
  }

  // Returns a live handle to the extension's service worker, found by origin (independent
  // of the worker's file name). Evaluation goes through our own CDP session per target:
  // after Chrome stops and restarts a worker it keeps the same target id, and an old
  // session (including puppeteer's cached WebWorker) hangs forever, while a fresh session
  // works. Every candidate is probed; if none answers, the worker is woken by posting a
  // message to it from an extension page (the driver page in the copy).
  async worker() {
    if (this._worker) return this._worker;
    const isOurs = (t) => t.type() === 'service_worker' && t.url().startsWith(this.origin);
    const probe = async () => {
      for (const t of this.browser.targets().filter(isOurs).reverse()) {
        try {
          const session = await withTimeout(t.createCDPSession(), 2000, 'worker attach');
          const w = { url: t.url(), session, evaluate: (fn, ...args) => cdpEvaluate(session, fn, args) };
          if ((await withTimeout(w.evaluate(() => typeof chrome.tabs), 2000, 'worker probe')) === 'object') return w;
          session.detach().catch(() => {});
        } catch {}
      }
      return null;
    };
    let w = await waitFor(probe, { timeout: 5000, interval: 250 });
    this.workerVia = 'running';
    if (!w) {
      this.workerVia = 'woken';
      const page = await this.browser.newPage();
      try {
        await page.goto(this.origin + DRIVER_PAGE);
        await page.evaluate(async () => {
          const reg = await navigator.serviceWorker.getRegistration();
          const sw = reg && (reg.active || reg.waiting || reg.installing);
          if (sw) sw.postMessage({ e2eWake: true });
        });
        w = await waitFor(probe, { timeout: 15000, interval: 300 });
      } finally {
        await page.close().catch(() => {});
      }
    }
    if (!w) throw new Error(`extension service worker for ${this.origin} never answered`);
    this._worker = w;
    return w;
  }

  // Evaluate a function inside the service worker. If the call stalls or the worker went
  // away, the call is retried once on a fresh worker, but only when the old one is
  // confirmed dead (so a slow but live call is never run twice).
  async sw(fn, ...args) {
    const w = await this.worker();
    try {
      return await withTimeout(w.evaluate(fn, ...args), SW_CALL_MS, 'service worker evaluate');
    } catch (e) {
      const dead =
        /Target closed|Session closed|detached|Execution context|No target/i.test(String(e.message)) ||
        (e.timeout && !(await withTimeout(w.evaluate(() => 1), 2000, 'probe').catch(() => 0)));
      if (!dead) throw e;
      w.session.detach().catch(() => {});
      this._worker = null;
      return withTimeout((await this.worker()).evaluate(fn, ...args), SW_CALL_MS, 'service worker evaluate (retry)');
    }
  }

  // Runs `ms` milliseconds with no debugger attached, as in a real browser. When an extension
  // reloads, puppeteer sometimes leaves its new worker paused at startup, and a page that
  // messages the worker then waits forever.
  async unwatched(ms) {
    const browserWSEndpoint = this.browser.wsEndpoint();
    await this.browser.disconnect();
    await sleep(ms);
    this.browser = await puppeteer.connect({ browserWSEndpoint, defaultViewport: null });
  }

  // Stops the extension's worker (as Chrome does after ~30 s idle); the next sw() call must wake it.
  async stopWorker() {
    const page = await this.browser.newPage();
    try {
      const cdp = await page.createCDPSession();
      await cdp.send('ServiceWorker.enable');
      await cdp.send('ServiceWorker.stopAllWorkers');
    } finally {
      await page.close().catch(() => {});
    }
    this._worker = null;
  }

  async quit() {
    if (this.closed) return true;
    this.closed = true;
    try {
      await this.browser.close();
    } catch {}
    for (let i = 0; i < 75; i++) {
      if (!alive(this.pid)) return true;
      await sleep(200);
    }
    // Only ever our own PID.
    try {
      process.kill(this.pid, 'SIGKILL');
    } catch {}
    await sleep(500);
    return !alive(this.pid);
  }
}

export function makeTempRoot() {
  const base = process.env.TAB_SWEEP_E2E_TMP || os.tmpdir();
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, 'tab-sweep-e2e-'));
}
