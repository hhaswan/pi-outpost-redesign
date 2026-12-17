import assert from "node:assert/strict";
import { readFile, realpath, rm } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { connect, makeWorkspace, startServer } from "./harness.mjs";
import { seedSession, sessionsDirOf } from "./multiProjectHarness.mjs";

// openlore: scenario=TenPopulatedSwitchesPublishBeforeExtensionsBind spec=extension-startup
test("TenPopulatedSwitchesPublishBeforeExtensionsBind with four slow MCP servers", { timeout: 120_000 }, async (t) => {
  const root = await realpath(await makeWorkspace());
  t.after(() => rm(root, { recursive: true, force: true }));
  const outcomes = path.join(root, "session-lifecycle.jsonl");
  const extension = fileURLToPath(new URL("./fixtures/slow-mcp-extension.mjs", import.meta.url));
  const seed = (text) => seedSession(root, sessionsDirOf(root), Array.from({ length: 166 }, (_, i) => ["user", `${text} message ${i}`]));
  const files = [await seed("alpha"), await seed("beta")];
  const env = Object.fromEntries(Object.keys(process.env).filter((name) => /API_KEY|AUTH_TOKEN|_TOKEN$/.test(name)).map((name) => [name, undefined]));
  env.OUTPOST_MCP_SWITCH_LOG = outcomes;
  const server = await startServer(root, { extensionPaths: [extension] }, { env });
  const client = connect(server.wsUrl());
  try {
    await client.waitFor("hello");
    // Measure switching an already-running session. The first hello can arrive
    // during the project's initial binding, before its clients have connected.
    const readLifecycle = async () => (await readFile(outcomes, "utf8")).trim().split(/\r?\n/).map((line) => JSON.parse(line));
    const startupDeadline = performance.now() + 15_000;
    for (;;) {
      const startup = await readLifecycle().catch((error) => {
        if (error.code === "ENOENT") return [];
        throw error;
      });
      if (startup.some(({ event }) => event === "bound")) break;
      assert.ok(performance.now() < startupDeadline, "initial MCP binding did not finish");
      await delay(25);
    }
    const times = [];
    for (let i = 0; i < 10; i++) {
      const seen = client.received.length;
      const next = (predicate) => client.waitFor((message) => client.received.indexOf(message) >= seen && predicate(message), 15_000);
      const started = performance.now();
      const file = files[i % files.length];
      client.send({ type: "switch_session", path: file });
      const snapshot = await next((message) => message.type === "session_replaced");
      const transcriptMs = performance.now() - started;
      assert.ok(transcriptMs < 2000, `switch ${i + 1} transcript: ${transcriptMs.toFixed(0)} ms`);
      assert.equal(snapshot.items.length, 166);
      const label = i % files.length === 0 ? "alpha" : "beta";
      assert.equal(snapshot.items[0].text, label + " message 0");
      assert.equal(snapshot.items.at(-1).text, label + " message 165");
      assert.equal(snapshot.extensionsBinding, true);
      const asked = await next((message) => message.type === "extension_ui_request"
        && message.title === "Start this session?"
        && client.received.indexOf(message) > client.received.indexOf(snapshot));
      assert.equal(client.received.slice(seen).some((message) => message.type === "extensions_bound"), false);
      client.send({ type: "extension_ui_response", id: asked.id, confirmed: true });
      const bound = await next((message) => message.type === "extensions_bound");
      const boundMs = performance.now() - started;
      assert.ok(boundMs >= 5000);
      assert.ok(bound.sessionSwitch.sessionOpenAndShutdownMs >= 0);
      assert.ok(bound.sessionSwitch.sdkReplaceMs >= bound.sessionSwitch.runtimeBuildMs);
      times.push({ transcriptMs, boundMs });
      t.diagnostic(JSON.stringify({ switch: i + 1, transcriptMs, boundMs, extensionsMs: bound.elapsedMs, ...bound.sessionSwitch }));
    }
    for (const stage of ["transcriptMs", "boundMs"]) {
      assert.ok(times[9][stage] <= 1.5 * times[0][stage], `${stage}: ${times[0][stage].toFixed(0)} → ${times[9][stage].toFixed(0)} ms`);
    }
    const lifecycle = await readLifecycle();
    const events = ["open", "bound"];
    for (let i = 0; i < 10; i++) events.push("close", "open", "bound");
    assert.deepEqual(lifecycle.map(({ event }) => event), events);
    for (let i = 0; i < 10; i++) {
      const [opened, initialized, closed] = lifecycle.slice(i * 3, i * 3 + 3);
      assert.equal(opened.pids.length, 4);
      assert.deepEqual(initialized.servers.map(({ pid }) => pid), opened.pids);
      assert.ok(initialized.servers.every(({ initializeMs, pause }) => initializeMs >= pause));
      assert.deepEqual(closed.pids, opened.pids);
      assert.equal(closed.watcherClosed, true);
    }
  } finally {
    client.close();
    await server.stop();
  }
});
