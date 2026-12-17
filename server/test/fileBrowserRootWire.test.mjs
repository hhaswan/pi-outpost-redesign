import assert from "node:assert/strict";
import { mkdir, realpath, rm } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { connect, makeWorkspace, startServer } from "./harness.mjs";
import { secondProject, seedSession, sessionsDirOf } from "./multiProjectHarness.mjs";

// openlore: scenario=FileBrowserRootFollowsTheActiveSnapshot spec=file
test("hello, session replacement and workspace switch carry the active file browsing boundary", async (t) => {
  const project = await realpath(await makeWorkspace());
  const other = await secondProject();
  const confined = path.join(project, "confined");
  await mkdir(confined);
  const server = await startServer(project, {
    openProjects: [other],
    sandbox: { root: confined, allowWrite: false, allowBash: false },
  });
  const client = connect(server.wsUrl());
  t.after(async () => {
    client.close();
    await server.stop();
    await Promise.all([project, other].map((dir) => rm(dir, { recursive: true, force: true })));
  });
  const hello = await client.waitFor("hello");
  assert.equal(hello.workspace.root, project);
  assert.equal(hello.root, confined);
  assert.equal(hello.pathSeparator, path.sep);

  const saved = seedSession(project, sessionsDirOf(project), [["user", "fixture question"], ["assistant", "fixture answer"]]);
  client.send({ type: "switch_session", path: saved });
  const replaced = await client.waitFor("session_replaced");
  assert.equal(replaced.root, confined);
  assert.equal(replaced.pathSeparator, path.sep);

  client.send({ type: "switch_workspace", root: other });
  const switched = await client.waitFor("workspace_switched");
  assert.equal(switched.workspace.root, other);
  assert.equal(switched.root, other);
  assert.equal(switched.pathSeparator, path.sep);
});
