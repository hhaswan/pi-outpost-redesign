/**
 * What the inlined web bundle says each asset is.
 *
 * The executable serves the interface from a map built at build time, and each
 * entry carries the content type the browser will be given. An extension the
 * table does not know becomes `application/octet-stream`, which the browser then
 * refuses to interpret — and for the web app manifest that means the interface is
 * installable from a built directory and silently not installable from the
 * executable, with no error anywhere to say so.
 *
 * These assert against the generator's own table, not a list kept here: a
 * hand-maintained copy would keep passing after the real table lost an entry.
 */
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import Fastify from "fastify";
import { MIME, generateEmbeddedWeb } from "../../cli/scripts/embed-web.mjs";
import { embeddedWebResponder } from "../src/embeddedWebResponse.ts";

/** Build a throwaway dist, inline it, and read back the generated map. */
async function inline(files, t) {
  const dir = await mkdtemp(path.join(tmpdir(), "pi-embedded-web-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const dist = path.join(dir, "dist");
  for (const [rel, content] of Object.entries(files)) {
    const target = path.join(dist, rel);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  const out = path.join(dir, "embedded-web.ts");
  await generateEmbeddedWeb(dist, out);
  const { EMBEDDED_WEB } = await import(pathToFileURL(out).href);
  return EMBEDDED_WEB;
}

test("every extension the generator knows survives into the bundle", async (t) => {
  const files = {};
  const expected = {};
  for (const extension of Object.keys(MIME)) {
    const name = `asset${extension}`;
    files[name] = "x";
    expected["/" + name] = MIME[extension];
  }

  const entries = await inline(files, t);

  // Driven off the production table, so an entry deleted there fails here rather
  // than passing against a copy this file kept.
  for (const [url, type] of Object.entries(expected)) {
    assert.equal(entries[url].type, type, `${url} lost its content type`);
  }
});

test("a web app manifest is inlined as a manifest, not as an opaque stream", async (t) => {
  const entries = await inline({ "manifest.webmanifest": "{}", "index.html": "<html></html>" }, t);

  assert.equal(entries["/manifest.webmanifest"].type, "application/manifest+json");
});

test("disk sidecars are not published as separate embedded URLs", async (t) => {
  const script = "export const value = 1;\n".repeat(100);
  const entries = await inline({ "app.js": script, "app.js.br": "disk variant", "app.js.gz": "disk variant" }, t);
  assert.deepEqual(Object.keys(entries), ["/app.js"]);
  assert.equal(brotliDecompressSync(Buffer.from(entries["/app.js"].br, "base64")).toString(), script);
});

test("an extension nothing claims is still served, as an opaque stream", async (t) => {
  // The fallback is deliberate — an unknown asset must still be served — and this
  // pins it so the manifest assertion above means something.
  const entries = await inline({ "notes.unknownext": "x" }, t);

  assert.equal(entries["/notes.unknownext"].type, "application/octet-stream");
});

// openlore: scenario=EmbeddedAssetsNegotiateEncoding spec=web-app-installation
// openlore: scenario=EmbeddedAssetsRevalidateByEncoding spec=web-app-installation
test("the embedded asset serves smaller encoding variants and revalidates the selected variant", async (t) => {
  const script = "console.log('fixture asset');\n".repeat(100);
  const url = "/assets/app-hash.js";
  const assets = await inline({ [url.slice(1)]: script, "index.html": "<html></html>" }, t);
  const app = Fastify();
  t.after(() => app.close());
  app.addHook("onRequest", async (_request, reply) => { reply.header("Vary", "Origin"); });
  const serve = embeddedWebResponder(assets);
  app.get("/*", (request, reply) => serve(reply, request.url));
  const get = (encoding, tag) => app.inject({ url, headers: {
    ...(encoding === undefined ? {} : { "accept-encoding": encoding }),
    ...(tag === undefined ? {} : { "if-none-match": tag }),
  } });

  const br = await get("gzip, br");
  assert.equal(br.statusCode, 200);
  assert.equal(br.headers["content-encoding"], "br");
  assert.equal(br.headers.vary, "Origin, Accept-Encoding");
  assert.ok(br.rawPayload.length < Buffer.byteLength(script));
  assert.equal(brotliDecompressSync(br.rawPayload).toString(), script);
  assert.equal(br.headers["cache-control"], "public, max-age=31536000, immutable");
  const gzip = await get("gzip;q=1, br;q=0.5");
  assert.equal(gzip.headers["content-encoding"], "gzip");
  assert.equal(gunzipSync(gzip.rawPayload).toString(), script);
  const raw = await get("br;q=0, *;q=0.2");
  assert.equal(raw.headers["content-encoding"], undefined);
  assert.equal(raw.body, script);
  assert.equal((await get()).body, script);
  assert.equal((await get("*;q=0")).statusCode, 406);
  assert.equal(new Set([br.headers.etag, gzip.headers.etag, raw.headers.etag]).size, 3);

  const cached = await get("br", `"unrelated", W/${br.headers.etag}`);
  assert.equal(cached.statusCode, 304);
  assert.equal(cached.body, "");
  assert.equal(cached.headers.etag, br.headers.etag);
  assert.equal(cached.headers.vary, "Origin, Accept-Encoding");
  assert.equal((await get("gzip", br.headers.etag)).statusCode, 200);
  const head = await app.inject({ method: "HEAD", url, headers: { "accept-encoding": "br" } });
  assert.equal(head.headers["content-length"], String(br.rawPayload.length));
  assert.equal(head.body, "");
  const html = await app.inject({ url: "/index.html" });
  assert.equal(html.headers["cache-control"], "no-cache");
  assert.equal((await app.inject({ url: "/index.html", headers: { "if-none-match": html.headers.etag } })).statusCode, 304);
});
