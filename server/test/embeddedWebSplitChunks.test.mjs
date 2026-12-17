/**
 * The split bundle, as the executable would serve it.
 *
 * Code splitting turned one `main-*.js` into a main chunk, vendor chunks and a
 * chunk per lazy panel. Two things could go wrong silently and only in the
 * packaged build: a chunk that the embedder never walked into (the browser then
 * gets HTML for a module request, and the application dies on the first lazy
 * open), and a chunk served as `application/octet-stream` (the browser refuses to
 * interpret it, with the same result). Both are checked here against the real
 * `web/dist` when one has been built, by inlining it exactly as the CLI build
 * does and answering a request for every chunk the entry HTML and the chunks
 * themselves reference.
 */
import assert from "node:assert/strict";
import { access, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import Fastify from "fastify";
import { generateEmbeddedWeb } from "../../cli/scripts/embed-web.mjs";
import { embeddedWebResponder } from "../src/embeddedWebResponse.ts";

const WEB_DIST = path.join(import.meta.dirname, "..", "..", "web", "dist");

async function builtWebDist() {
  try {
    await access(path.join(WEB_DIST, "index.html"));
    return true;
  } catch {
    return false;
  }
}

// openlore: scenario=EverySplitChunkIsEmbeddedAndServedAsJavaScript spec=web-app-installation
test("every built chunk is embedded and served as JavaScript", { skip: (await builtWebDist()) ? false : "web/dist is not built" }, async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "pi-embedded-split-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const out = path.join(dir, "embedded-web.ts");
  await generateEmbeddedWeb(WEB_DIST, out);
  const { EMBEDDED_WEB } = await import(pathToFileURL(out).href);

  // Every chunk on disk is in the map: the generator walks the directory, and a
  // chunk it skipped is a module request that answers 404 in the packaged build.
  const onDisk = (await readdir(path.join(WEB_DIST, "assets"))).filter((name) => name.endsWith(".js"));
  assert.ok(onDisk.length > 1, "expected a split bundle, found a single chunk");
  for (const name of onDisk) {
    const url = `/assets/${name}`;
    assert.ok(EMBEDDED_WEB[url], `${url} was not embedded`);
    assert.equal(EMBEDDED_WEB[url].type, "application/javascript; charset=utf-8", `${url} would be served as the wrong type`);
  }

  // And every chunk the entry HTML names, plus every static import inside the
  // chunks, resolves through the responder the executable installs.
  const app = Fastify();
  const serve = embeddedWebResponder(EMBEDDED_WEB);
  app.get("/*", async (request, reply) => serve(reply, "/" + (request.params["*"] || "")));
  t.after(() => app.close());

  const html = await readFile(path.join(WEB_DIST, "index.html"), "utf-8");
  // Text files are checked out with CRLF on Windows; match on either.
  const referenced = new Set([...html.matchAll(/["'(](\/assets\/[^"')]+\.js)["')]/g)].map((match) => match[1]));
  assert.ok(referenced.size > 0, "the entry HTML references no chunk");
  for (const name of onDisk) {
    const source = await readFile(path.join(WEB_DIST, "assets", name), "utf-8");
    // Static imports only. A bundled library can carry its own `require("./x.js")`
    // string for a file that was never emitted here (elk's worker does), and that
    // is not a request the browser makes for this page.
    for (const match of source.matchAll(/(?:^|[;}\s])(?:import|export)\s*(?:[^"';]*?from)?\s*["']\.\/([A-Za-z0-9_.-]+\.js)["']/g)) {
      referenced.add(`/assets/${match[1]}`);
    }
  }

  for (const url of referenced) {
    const response = await app.inject({ method: "GET", url, headers: { "accept-encoding": "br" } });
    assert.equal(response.statusCode, 200, `${url} answered ${response.statusCode}`);
    assert.match(response.headers["content-type"], /application\/javascript/);
    assert.equal(response.headers["content-encoding"], "br");
  }
});
