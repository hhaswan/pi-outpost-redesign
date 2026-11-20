#!/usr/bin/env node
/**
 * Built app, real browser, phone conditions: switching to a project whose session is
 * long lands on that project, without a "Disconnected" or "Reconnecting" status on the
 * way, and the snapshot that answers the switch is the transcript's tail, not all of it.
 * The composer on the touch screen takes Enter as a newline and sends nothing.
 *
 * The phone is a 390x844 touch context with a slowed CPU behind a TCP proxy that
 * throttles what the server sends — the conditions under which a multi-megabyte
 * snapshot used to outlast the client's connection probe and drop a healthy socket.
 * The proxy, not the browser's network emulation, does the throttling: Chromium's
 * emulation does not slow WebSocket frames.
 *
 * Offline fixture, no model calls; private stores.
 * Usage: node scripts/check-mobile-switch.mjs [--turns=800] [--kbps=1600] [--entry=cli/dist/pi-outpost.mjs]
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { chromium } from 'playwright';
import { SessionManager } from '@earendil-works/pi-coding-agent';
import { connect, makeWorkspace, startServer } from '../server/test/harness.mjs';

const arg = (name, fallback) => Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback);
const TURNS = arg('turns', 800);
const KBPS = arg('kbps', 1600);
// The old snapshot of this fixture is several megabytes; the tail must stay well under one.
const MAX_SNAPSHOT_BYTES = 1024 * 1024;

const root = await fs.realpath(await makeWorkspace({ 'a.md': 'alpha\n' }));
const other = path.join(root, 'project-b');
await fs.mkdir(other);
const stores = {};
for (const name of ['bridges', 'handoffs', 'reservations']) {
  stores[name] = path.join(root, name);
  await fs.mkdir(stores[name], { mode: 0o700 });
}
const usage = { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
const sessionDir = (cwd) => path.join(root, '.pi-agent', 'sessions', `--${path.resolve(cwd).replace(/^[/\\]/, '').replace(/[/\\:]/g, '-')}--`);
function seed(cwd, name, turns, size) {
  const m = SessionManager.create(cwd, sessionDir(cwd));
  for (let i = 1; i <= turns; i++) {
    m.appendMessage({ role: 'user', content: [{ type: 'text', text: `ask ${i}` }] });
    if (i === 1) m.appendSessionInfo(name);
    m.appendMessage({
      role: 'assistant', api: 'anthropic-messages', provider: 'anthropic', model: 'claude-sonnet-4-6', timestamp: Date.now(), stopReason: 'stop', usage,
      // Random text: the socket compresses frames, and repeated words would travel as nothing.
      content: [{ type: 'text', text: `answer ${i} ${randomBytes(size * 20).toString('base64')}` }],
    });
  }
  return m.getSessionFile();
}
seed(root, 'A talk', 2, 1);
const bigSession = seed(other, 'B long talk', TURNS, 200);  // ~5 kB of incompressible text per reply

// Every status the activity strip ever showed, from the first frame.
const watch = () => {
  window.__statuses = [];
  const check = () => {
    const status = document.querySelector('section[aria-label="Activity"] [role="status"] p')?.textContent;
    if (status && window.__statuses.at(-1) !== status) window.__statuses.push(status);
  };
  new MutationObserver(check).observe(document, { subtree: true, childList: true, characterData: true });
};

/**
 * A loopback proxy whose server-to-browser direction runs at `rate()` bytes per second
 * (unlimited while it returns 0). Every connection shares the one budget, as one radio link does.
 */
function throttlingProxy(target, rate) {
  const queue = [];
  let timer;
  const pump = () => {
    timer = undefined;
    let budget = rate() ? rate() / 20 : Infinity;
    while (queue.length && budget > 0) {
      const item = queue[0];
      const take = Math.min(item.chunk.length, budget);
      if (!item.socket.destroyed) item.socket.write(item.chunk.subarray(0, take));
      budget -= take;
      if (take === item.chunk.length) queue.shift();
      else item.chunk = item.chunk.subarray(take);
    }
    if (queue.length) timer = setTimeout(pump, 50);
  };
  const proxy = net.createServer((client) => {
    const upstream = net.connect(target.port, '127.0.0.1');
    client.pipe(upstream);
    upstream.on('data', (chunk) => { globalThis.__proxied = (globalThis.__proxied ?? 0) + chunk.length; queue.push({ socket: client, chunk }); if (!timer) pump(); });
    const end = () => { client.destroy(); upstream.destroy(); };
    client.on('error', end); upstream.on('error', end); client.on('close', end); upstream.on('close', end);
  });
  return new Promise((resolve) => proxy.listen(0, '127.0.0.1', () => resolve(proxy)));
}

let server, browser, observer, proxy, page;
const errors = [];
try {
  server = await startServer(root, { sandbox: false, noExtensions: true }, {
    entry: path.resolve(process.argv.find((a) => a.startsWith('--entry='))?.slice('--entry='.length) ?? 'cli/dist/pi-outpost.mjs'),
    env: { HOME: path.join(root, 'home'), PI_OFFLINE: '1', ANTHROPIC_API_KEY: 'fixture-no-model-calls', PI_OUTPOST_BRIDGE_DIR: stores.bridges, PI_OUTPOST_HANDOFF_DIR: stores.handoffs, PI_OUTPOST_RESERVATION_DIR: stores.reservations },
  });
  // Project B open, its main session on the long conversation; then nobody watches it.
  observer = connect(server.wsUrl());
  await observer.waitFor('hello');
  observer.send({ type: 'open_project', root: other });
  await observer.waitFor((m) => m.type === 'workspace_switched' && m.workspace?.root === other);
  observer.send({ type: 'switch_session', path: bigSession });
  await observer.waitFor('session_replaced', 120000);
  observer.close();

  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await context.addInitScript(watch);
  page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  const frames = [];
  page.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => {
    const text = typeof payload === 'string' ? payload : payload.toString();
    const type = /^\{"type":"([a-z_]+)"/.exec(text)?.[1];
    if (type === 'workspace_switched' || type === 'workspace_starting' || type === 'hello') frames.push({ type, bytes: text.length, at: Date.now() });
  }));
  let throttle = 0;
  proxy = await throttlingProxy({ port: Number(new URL(server.base).port) }, () => throttle);
  await page.goto(`http://127.0.0.1:${proxy.address().port}/`);
  // Start in project A: the tab must make the switch itself.
  await page.getByTestId('start-recent-row').filter({ hasText: 'A talk' }).first().click();
  await page.getByTestId('start-screen').waitFor({ state: 'detached', timeout: 30000 });
  await page.getByText('ask 2', { exact: true }).first().waitFor();
  await page.getByTitle(/^Project:/).first().waitFor();
  assert.equal(await page.getByTitle(/^Project: project-b/).count(), 0, 'the tab starts outside project B');

  // Phone conditions from here on: the switch is what is measured.
  const cdp = await context.newCDPSession(page);
  throttle = (KBPS * 1024) / 8;
  const proxiedBefore = globalThis.__proxied;
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => { window.__statuses = []; });

  const started = Date.now();
  await page.getByTitle(/^Project:/).first().click();
  await page.getByRole('menuitem').filter({ hasText: 'project-b' }).first().click();
  await page.getByTitle(/^Project: project-b/).first().waitFor({ timeout: 120000 });
  await page.getByText(`ask ${TURNS}`, { exact: true }).first().waitFor({ timeout: 120000 });
  const switchMs = Date.now() - started;
  // Linger past the probe deadline a slow socket used to miss.
  await page.waitForTimeout(8000);

  const statuses = await page.evaluate(() => window.__statuses);
  console.log(JSON.stringify({ bytesPerSecond: throttle, bytesSentDuringSwitch: globalThis.__proxied - proxiedBefore, switchMs, statuses, snapshots: frames.map((f) => `${f.type}:${f.bytes}`) }));
  assert.ok(!statuses.some((s) => /Disconnected|Reconnecting/.test(s)), `the switch dropped the connection: ${JSON.stringify(statuses)}`);
  await page.getByTitle(/^Project: project-b/).first().waitFor();
  const answer = frames.filter((f) => f.type === 'workspace_switched').at(-1);
  assert.ok(answer, 'the switch was answered');
  assert.ok(answer.bytes < MAX_SNAPSHOT_BYTES, `the switch snapshot is ${answer.bytes} bytes; only its tail should travel`);
  await page.getByRole('button', { name: /Load \d+ earlier messages/ }).first().waitFor({ timeout: 10000 });

  // Touch composer: Enter is a newline, nothing is sent.
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  throttle = 0;
  const box = page.getByRole('textbox').last();
  await box.click();
  await box.type('line one');
  await page.keyboard.press('Enter');
  await box.type('line two');
  assert.equal(await box.inputValue(), 'line one\nline two', 'Enter on a touch screen inserts a newline');
  assert.equal(await page.getByText('line one', { exact: false }).count(), 1, 'nothing was sent: the text is only in the composer');

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ result: 'passed', turns: TURNS, kbps: KBPS, switchMs, snapshotBytes: answer.bytes, statuses }));
} catch (error) {
  console.log(server?.log().split('\n').slice(-15).join('\n'));
  // What the tab showed on the way: the statuses are the evidence of a dropped switch.
  console.log(JSON.stringify({ failedStatuses: await page?.evaluate(() => window.__statuses).catch(() => null) }));
  throw error;
} finally {
  observer?.close();
  proxy?.close();
  await browser?.close();
  await server?.stop();
  await fs.rm(root, { recursive: true, force: true });
}
