import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { brotliCompressSync, brotliDecompressSync } from "node:zlib";
import Fastify from "fastify";
import { embeddedWebResponder } from "../server/src/embeddedWebResponse.ts";
import { registerPreviousNativeWebAssets } from "../server/src/nativeWebAssets.ts";
import { stagePreviousNativeAssets } from "./stage-previous-native-assets.mjs";

// openlore: scenario=PreviousNativeChunksSurviveOneDeployment spec=web-app-installation
test("PreviousNativeChunksSurviveOneDeployment", async (t) => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), "outpost-native-chunks-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const releases = path.join(root, "native-releases");
  const builds = ["first", "second", "third"].map((name) => path.join(releases, name, "dist"));
  const [first, second, third] = builds;
  const old = "panel-A1B2C3D4.js";
  const shared = "vendor-A1B2C3D4.js";
  const newChunk = "panel-E5F6G7H8.js";
  const source = "export const panel = 'previous release';\n";
  const put = (build, name, content) => writeFile(path.join(build, "web", "assets", name), content);
  await Promise.all(builds.map((build) => mkdir(path.join(build, "web", "assets"), { recursive: true })));
  await Promise.all([
    put(first, old, source), put(first, `${old}.br`, brotliCompressSync(source)),
    put(first, shared, "old shared bytes"), put(first, "unversioned.js", "not retained"),
    put(second, newChunk, "second generation"),
    writeFile(path.join(first, "web", "index.html"), "previous HTML"),
  ]);
  const processCommand = (build) => [process.execPath, path.join(build, "pi-outpost.mjs"), "--config", "unused", ""].join("\0");
  assert.equal(await stagePreviousNativeAssets(processCommand(path.join(root, "unrelated")), releases, second), 0);
  assert.equal(await stagePreviousNativeAssets(processCommand(first), releases, second), 2);
  assert.equal(await stagePreviousNativeAssets(processCommand(second), releases, third), 1);
  const entry = (text, type = "application/javascript") => ({ b64: Buffer.from(text).toString("base64"), type });
  const appAt = async (build, embedded) => {
    const app = Fastify();
    const serve = embeddedWebResponder(embedded, await registerPreviousNativeWebAssets(app, build));
    app.get("/*", (request, reply) => serve(reply, request.url));
    t.after(() => app.close());
    return app;
  };
  const secondServer = await appAt(second, {
    "/index.html": entry("current HTML", "text/html"),
    [`/assets/${shared}`]: entry("current shared bytes"),
  });
  const cached = await secondServer.inject({ url: `/assets/${old}`, headers: { "accept-encoding": "br" } });
  assert.equal(cached.statusCode, 200);
  assert.equal(cached.headers["content-encoding"], "br");
  assert.match(cached.headers["content-type"], /javascript/);
  assert.match(cached.headers["cache-control"], /immutable/);
  assert.equal(brotliDecompressSync(cached.rawPayload).toString(), source);
  assert.equal((await secondServer.inject(`/assets/${old}`)).body, source);
  assert.equal((await secondServer.inject(`/assets/${shared}`)).body, "current shared bytes");
  assert.equal((await secondServer.inject("/index.html")).body, "current HTML");
  assert.equal((await secondServer.inject("/assets/unversioned.js")).statusCode, 404);
  assert.equal((await secondServer.inject(`/assets/${old}.br`)).statusCode, 404);

  const thirdServer = await appAt(third, { "/index.html": entry("third HTML", "text/html") });
  assert.equal((await thirdServer.inject(`/assets/${old}`)).statusCode, 404);
  assert.equal((await thirdServer.inject(`/assets/${newChunk}`)).body, "second generation");
});
