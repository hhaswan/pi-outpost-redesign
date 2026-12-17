import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import path from "node:path";
import test from "node:test";
import { brotliCompressSync, brotliDecompressSync, gzipSync, gunzipSync } from "node:zlib";
import { makeWorkspace, startServer } from "./harness.mjs";

// openlore: scenario=DiskAssetsNegotiateEncoding spec=web-app-installation
test("DiskAssetsNegotiateEncoding", async (t) => {
  const root = await makeWorkspace();
  t.after(() => rm(root, { force: true, recursive: true }));
  const dist = path.join(root, "dist");
  const assets = path.join(dist, "assets");
  const name = "main-ABCD1234.js";
  const script = "export const text = 'disk fixture';\n".repeat(100);
  await mkdir(assets, { recursive: true });
  await Promise.all([
    writeFile(path.join(dist, "index.html"), "<html></html>"),
    writeFile(path.join(assets, name), script),
    writeFile(path.join(assets, `${name}.br`), brotliCompressSync(script)),
    writeFile(path.join(assets, `${name}.gz`), gzipSync(script)),
  ]);
  const server = await startServer(root, {}, { env: { PI_OUTPOST_WEB_DIST: dist } });
  t.after(() => server.stop());
  const send = (headers = {}, method = "GET", url = `/assets/${name}`) => new Promise((resolve, reject) => {
    const req = request(new URL(url, server.base), { headers, method }, async (response) => {
      try {
        const chunks = [];
        for await (const chunk of response) chunks.push(chunk);
        resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) });
      } catch (error) { reject(error); }
    });
    req.on("error", reject);
    req.end();
  });

  const identity = await send();
  assert.equal(identity.body.toString(), script);
  assert.equal(identity.headers["cache-control"], "public, max-age=0");
  assert.ok(identity.headers.etag);
  assert.match(identity.headers.vary, /\baccept-encoding\b/i);

  for (const [encoding, decode] of [["br", brotliDecompressSync], ["gzip", gunzipSync]]) {
    const headers = { "accept-encoding": encoding };
    const response = await send(headers);
    assert.equal(response.status, 200);
    assert.equal(response.headers["content-encoding"], encoding);
    assert.match(response.headers["content-type"], /javascript/);
    assert.equal(response.headers["cache-control"], identity.headers["cache-control"]);
    assert.notEqual(response.headers.etag, identity.headers.etag);
    assert.ok(response.body.length < identity.body.length);
    assert.equal(decode(response.body).toString(), script);
    assert.match(response.headers.vary, /\baccept-encoding\b/i);
    const cached = await send({ ...headers, "if-none-match": response.headers.etag });
    assert.equal(cached.status, 304);
    assert.equal(cached.body.length, 0);
    assert.match(cached.headers.vary, /\baccept-encoding\b/i);
    const head = await send(headers, "HEAD");
    assert.equal(head.headers["content-length"], String(response.body.length));
    assert.equal(head.body.length, 0);
  }
  assert.equal((await send({ "accept-encoding": "br;q=0,gzip;q=0" })).body.toString(), script);
  assert.equal((await send({ "accept-encoding": "br" }, "GET", "/index.html")).body.toString(), "<html></html>");
  assert.equal((await send({}, "GET", `/assets/${name}.br`)).status, 404);
});
