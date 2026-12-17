import assert from "node:assert/strict";
import { mkdir, realpath, rm, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { connect, makeWorkspace, startServer } from "./harness.mjs";
import { cliSessionDirectory } from "../src/externalCliHistory.ts";

// openlore: scenario=IndexedPagePrecedesCliHistory spec=session-search
// openlore: scenario=StableTitlesAcrossReloads spec=session-search
test("the indexed page precedes merged CLI history and titles stay stable across reloads", async t => {
  const root = await realpath(await makeWorkspace());
  t.after(() => rm(root, { recursive: true, force: true }));
  const agentDir = path.join(root, ".pi-agent");
  const store = path.join(agentDir, "sessions");
  const directory = cliSessionDirectory(agentDir, root);
  await mkdir(directory, { recursive: true });
  const session = async (dir, id, name, day, count = 1, filename = id) => {
    const timestamp = new Date(Date.UTC(2026, 0, day));
    const file = path.join(dir, `${filename}.jsonl`);
    const entries = [
      { type: "session", version: 3, id, cwd: root, timestamp },
      { type: "session_info", id: "name", parentId: null, timestamp, name },
      ...Array.from({ length: count }, (_, i) => ({
        type: "message", id: `m${i}`, parentId: i ? `m${i - 1}` : "name", timestamp,
        message: { role: i ? "assistant" : "user", content: `Fixture message ${i}` },
      })),
    ];
    await writeFile(file, entries.map(entry => JSON.stringify(entry)).join("\n") + "\n");
    await utimes(file, timestamp, timestamp);
    return file;
  };
  await Promise.all(Array.from({ length: 24 }, (_, i) => session(store, `web-${i}`, `Indexed ${i}`, i + 1)));
  await session(directory, "web-23", "Fallback title", 25, 3, "copy");
  const cliFile = await session(directory, "cli-only", "Terminal title", 26, 2);
  const server = await startServer(root, { sandbox: false, noExtensions: true });
  t.after(() => server.stop());

  const indexed = (limit) => Array.from({ length: limit }, (_, j) => ({
    id: `web-${23 - j}`, name: `Indexed ${23 - j}`, messageCount: 1,
  }));
  const metadata = ({ id, name, messageCount }) => ({ id, name, messageCount });
  let snapshot;
  for (let i = 0; i < 5; i++) {
    const ws = connect(server.wsUrl());
    try {
      await ws.waitFor("hello");
      const at = performance.now();
      ws.send({ type: "list_sessions", progressive: true });
      const first = await ws.waitFor("sessions");
      t.diagnostic(`Indexed page ${i + 1}: ${Math.round(performance.now() - at)} ms`);
      assert.equal(first.partial, true);
      assert.deepEqual(first.sessions.map(row => row.id), Array.from({ length: 20 }, (_, j) => `web-${23 - j}`));
      assert.deepEqual(first.sessions.map(metadata), indexed(20));
      const complete = await ws.waitFor(msg => msg.type === "sessions" && !msg.partial);
      assert.equal(complete.sessions.length, 25);
      assert.deepEqual(complete.sessions.map(metadata), [
        { id: "cli-only", name: "Terminal title", messageCount: 2 },
        ...indexed(24),
      ]);
      if (i === 0) snapshot = complete.sessions;
      else assert.deepEqual(complete.sessions, snapshot);

      ws.send({ type: "recent_sessions", progressive: true });
      const recent = await ws.waitFor(msg => msg.type === "recent_sessions" && msg.partial === true);
      assert.deepEqual(recent.sessions.map(metadata), indexed(5));
      const finalRecent = await ws.waitFor(msg => msg.type === "recent_sessions" && !msg.partial);
      assert.deepEqual(finalRecent.sessions.map(metadata), complete.sessions.slice(0, 5).map(metadata));
    } finally {
      ws.close();
    }
  }
  const legacy = connect(server.wsUrl());
  try {
    await legacy.waitFor("hello");
    legacy.send({ type: "list_sessions" });
    assert.deepEqual(await legacy.waitFor("sessions"), { type: "sessions", sessions: snapshot });
    legacy.send({ type: "recent_sessions", progressive: true });
    const recent = await legacy.waitFor("recent_sessions");
    assert.equal(recent.partial, true);
    assert.equal(recent.sessions.length, 5);
    assert.ok(recent.sessions.every(row => row.name.startsWith("Indexed")));
    const merged = await legacy.waitFor(msg => msg.type === "recent_sessions" && !msg.partial);
    assert.equal(merged.sessions.length, 5);
    assert.equal(merged.sessions[0].path, cliFile);

    // An append changes the file's mtime without changing the directory mtime.
    await session(directory, "cli-only", "Updated title", 27, 4);
    legacy.send({ type: "recent_sessions" });
    const updated = await legacy.waitFor(msg => msg.type === "recent_sessions" && msg.sessions[0]?.name === "Updated title");
    assert.equal(updated.sessions[0].messageCount, 4);

    await rm(path.join(directory, "copy.jsonl"));
    await session(directory, "removed", "Removed title", 28, 2);
    legacy.send({ type: "recent_sessions" });
    await legacy.waitFor(msg => msg.type === "recent_sessions" && msg.sessions[0]?.id === "removed");
    await rm(path.join(directory, "removed.jsonl"));
    legacy.send({ type: "recent_sessions" });
    const refreshed = await legacy.waitFor(msg => msg.type === "recent_sessions" && msg !== updated && msg.sessions[0]?.name === "Updated title");
    assert.equal(refreshed.sessions[0].messageCount, 4);
    assert.ok(refreshed.sessions.every(row => row.id !== "removed"));
  } finally {
    legacy.close();
  }
});
