import assert from "node:assert/strict";
import { readFile, realpath, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { connect, makeWorkspace, startServer } from "./harness.mjs";
import { seedSession, sessionsDirOf } from "./multiProjectHarness.mjs";

// openlore: scenario=TenPopulatedSwitchesPublishBeforeExtensionsBind spec=extension-startup
test("TenPopulatedSwitchesPublishBeforeExtensionsBind", async (t) => {
  const root = await realpath(await makeWorkspace());
  t.after(() => rm(root, { recursive: true, force: true }));
  const outcomes = path.join(root, "session-lifecycle.jsonl");
  const extension = path.join(root, "switch-fixture.mjs");
  await writeFile(extension, `
import { appendFileSync, watch } from "node:fs";
export default (pi) => {
  let watcher;
  let current;
  const record = (event) => appendFileSync(${JSON.stringify(outcomes)}, JSON.stringify({ event, file: current }) + "\\n");
  pi.on("session_start", async (event, ctx) => {
    current = ctx.sessionManager.getSessionFile();
    watcher = watch(ctx.cwd, () => {});
    record("open");
    if (event.reason === "resume") {
      await ctx.ui.confirm("Start this session?", "The transcript should already be visible.");
      record("bound");
    }
  });
  pi.on("session_shutdown", async () => {
    watcher.close();
    record("close");
    await new Promise(resolve => setTimeout(resolve, 250));
  });
};`);
  const seed = (text) => seedSession(root, sessionsDirOf(root), Array.from({ length: 166 }, (_, i) => ["user", `${text} message ${i}`]));
  const files = [await seed("alpha"), await seed("beta")];
  const env = Object.fromEntries(Object.keys(process.env).filter((name) => /API_KEY|AUTH_TOKEN|_TOKEN$/.test(name)).map((name) => [name, undefined]));
  const server = await startServer(root, { extensionPaths: [extension] }, { env });
  const client = connect(server.wsUrl());
  try {
    await client.waitFor("hello");
    const times = [];
    for (let i = 0; i < 10; i++) {
      const seen = client.received.length;
      const next = (predicate) => client.waitFor((message) => client.received.indexOf(message) >= seen && predicate(message), 15_000);
      const started = performance.now();
      const file = files[i % files.length];
      client.send({ type: "switch_session", path: file });
      const snapshot = await next((message) => message.type === "session_replaced");
      times.push(performance.now() - started);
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
      assert.ok(bound.elapsedMs >= 0);
      assert.ok(bound.sessionSwitch.sdkReplaceMs >= bound.sessionSwitch.runtimeBuildMs);
    }
    assert.ok(times[9] <= 1.5 * times[0], `first and tenth switch timings: ${times[0].toFixed(0)} and ${times[9].toFixed(0)} ms`);
    const lifecycle = (await readFile(outcomes, "utf8")).trim().split(/\r?\n/).map((line) => JSON.parse(line));
    const events = ["open"];
    for (let i = 0; i < 10; i++) events.push("close", "open", "bound");
    assert.deepEqual(lifecycle.map(({ event }) => event), events);
  } finally {
    client.close();
    await server.stop();
  }
});
