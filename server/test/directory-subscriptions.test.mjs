import assert from "node:assert/strict";
import { mkdir, realpath, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { connect, makeWorkspace, startServer } from "./harness.mjs";

let alpha;
let beta;
let server;
let nextRequest = 0;

before(async () => {
  alpha = await realpath(await makeWorkspace({ "docs/note.md": "", "other/note.md": "", "unlisted/note.md": "" }));
  beta = await realpath(await makeWorkspace({ "docs/note.md": "" }));
  server = await startServer(alpha, { openProjects: [beta] });
});

after(async () => {
  await server?.stop();
  if (beta) await rm(beta, { recursive: true, force: true });
  if (alpha) await rm(alpha, { recursive: true, force: true });
});

async function client(t, root) {
  const url = new URL(server.wsUrl());
  if (root) url.searchParams.set("workspace", root);
  const socket = connect(url);
  t.after(() => socket.close());
  await socket.waitFor("hello");
  return socket;
}

async function request(socket, message) {
  const requestId = `directories-${++nextRequest}`;
  socket.send({ ...message, requestId });
  return socket.waitFor((reply) => reply.requestId === requestId);
}

async function list(socket, path) {
  const reply = await request(socket, { type: "list_directory", path });
  assert.equal(reply.type, "directory_listing");
}

async function barrier(socket) {
  assert.equal((await request(socket, { type: "connection_probe" })).type, "connection_probe_ack");
}

function observe(socket) {
  const start = socket.received.length;
  const isChanged = (message) => message.type === "directory_changed" && socket.received.indexOf(message) >= start;
  return {
    waitFor: (path) => socket.waitFor((message) => isChanged(message) && message.path === path, 10_000),
    paths: () => socket.received.slice(start).filter(isChanged).map((message) => message.path),
  };
}

test("DirectorySubscriptionsFilterEachSocket", async (t) => {
  const legacy = await client(t);
  const filtered = await client(t);
  await list(legacy, "docs");
  await list(legacy, "other");
  filtered.send({ type: "subscribe_directories", paths: ["docs"] });
  await barrier(filtered);
  const all = observe(legacy);
  const selected = observe(filtered);
  await writeFile(path.join(alpha, "other", "first.md"), "first");
  await writeFile(path.join(alpha, "docs", "first.md"), "first");
  await Promise.all([all.waitFor("other"), all.waitFor("docs"), selected.waitFor("docs")]);
  await barrier(filtered);
  assert.deepEqual(all.paths().sort(), ["docs", "other"]);
  assert.deepEqual(selected.paths(), ["docs"]);
});

test("EmptyOrRemovedDirectorySubscriptionsStaySilent", async (t) => {
  const legacy = await client(t);
  const filtered = await client(t);
  await list(legacy, "docs");
  filtered.send({ type: "subscribe_directories", paths: [] });
  await barrier(filtered);
  const silent = observe(filtered);
  const emptyChange = observe(legacy);
  await writeFile(path.join(alpha, "docs", "empty.md"), "first");
  await emptyChange.waitFor("docs");
  await barrier(filtered);
  assert.deepEqual(silent.paths(), []);

  filtered.send({ type: "subscribe_directories", paths: ["docs"] });
  filtered.send({ type: "unsubscribe_directories", paths: ["docs"] });
  filtered.send({ type: "unsubscribe_directories", paths: ["docs"] });
  await barrier(filtered);
  const removedChange = observe(legacy);
  await writeFile(path.join(alpha, "docs", "removed.md"), "first");
  await removedChange.waitFor("docs");
  await barrier(filtered);
  assert.deepEqual(silent.paths(), []);
});

test("DirectorySubscriptionsAreClearedOnWorkspaceSwitch", async (t) => {
  const legacy = await client(t, beta);
  const originalWorkspace = await client(t);
  const filtered = await client(t);
  await list(legacy, "docs");
  await list(filtered, "docs");
  filtered.send({ type: "subscribe_directories", paths: ["docs"] });
  await barrier(filtered);
  const selected = observe(filtered);
  const otherWorkspace = observe(legacy);
  await writeFile(path.join(alpha, "docs", "before-switch.md"), "first");
  await selected.waitFor("docs");
  await barrier(legacy);
  assert.deepEqual(otherWorkspace.paths(), []);

  filtered.send({ type: "switch_workspace", root: beta });
  const bound = await filtered.waitFor("workspace_switched");
  assert.equal(bound.workspace.root, beta);
  const afterSwitch = observe(filtered);
  await writeFile(path.join(beta, "docs", "after-switch.md"), "first");
  await otherWorkspace.waitFor("docs");
  await barrier(filtered);
  assert.deepEqual(afterSwitch.paths(), []);

  const restored = observe(originalWorkspace);
  filtered.send({ type: "switch_workspace", root: alpha });
  await filtered.waitFor((message) => message.type === "workspace_switched" && message.workspace.root === alpha);
  await writeFile(path.join(alpha, "docs", "after-return.md"), "first");
  await restored.waitFor("docs");
  await barrier(filtered);
  assert.deepEqual(afterSwitch.paths(), []);

  filtered.send({ type: "subscribe_directories", paths: ["docs"] });
  await barrier(filtered);
  await writeFile(path.join(alpha, "docs", "after-subscribe.md"), "first");
  await afterSwitch.waitFor("docs");
});

test("DirectorySubscriptionDoesNotOpenWatch", async (t) => {
  const filtered = await client(t);
  await list(filtered, "docs");
  filtered.send({ type: "subscribe_directories", paths: ["docs", "unlisted"] });
  await barrier(filtered);
  const selected = observe(filtered);
  await writeFile(path.join(alpha, "unlisted", "no-watch.md"), "first");
  await writeFile(path.join(alpha, "docs", "marker.md"), "first");
  await selected.waitFor("docs");
  await barrier(filtered);
  assert.deepEqual(selected.paths(), ["docs"]);
});

test("RefusedListingRegistersNoWatch", async (t) => {
  const socket = await client(t);
  await list(socket, "docs");
  const outside = path.relative(alpha, path.join(beta, "docs"));
  for (const target of ["missing", outside]) {
    const reply = await request(socket, { type: "list_directory", path: target });
    assert.equal(reply.type, "file_browser_error");
  }
  socket.send({ type: "subscribe_directories", paths: ["docs", "missing", outside] });
  await barrier(socket);
  const changes = observe(socket);
  await mkdir(path.join(alpha, "missing"));
  await writeFile(path.join(alpha, "missing", "no-watch.md"), "first");
  await writeFile(path.join(beta, "docs", "outside.md"), "first");
  await writeFile(path.join(alpha, "docs", "refused-marker.md"), "first");
  await changes.waitFor("docs");
  await barrier(socket);
  assert.deepEqual(changes.paths(), ["docs"]);
});

test("BurstIsCoalesced and SustainedChangeStillReports", async (t) => {
  const socket = await client(t);
  await list(socket, "");
  socket.send({ type: "subscribe_directories", paths: [""] });
  await barrier(socket);
  const seen = observe(socket);
  const burst = Array.from({ length: 8 }, (_, index) => writeFile(path.join(alpha, `burst-${index}.txt`), "x"));
  await Promise.all(burst);
  await seen.waitFor("");
  await delay(550);
  assert.deepEqual(seen.paths(), [""]);

  const sustained = observe(socket);
  const deadline = Date.now() + 10_000;
  let version = 0;
  while (sustained.paths().length < 2 && Date.now() < deadline) {
    await writeFile(path.join(alpha, "busy.txt"), String(++version));
    await delay(40);
  }
  assert.deepEqual(sustained.paths(), ["", ""]);
});
