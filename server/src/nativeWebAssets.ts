import { readdir } from "node:fs/promises";
import path from "node:path";
import fastifyStatic from "@fastify/static";
import type { FastifyInstance, FastifyReply } from "fastify";
import { cacheControlFor } from "./webAssetCache.ts";

export const PREVIOUS_WEB_ASSETS = "previous-web-assets";

export function isHashedWebAsset(name: string): boolean {
  return /^[\w.-]+-[\w-]{8,}\.[a-z0-9]+$/i.test(name);
}

/** Only files staged beside this bundle from its immediate predecessor. */
export async function registerPreviousNativeWebAssets(app: FastifyInstance, bundleDir: string) {
  const root = path.join(bundleDir, PREVIOUS_WEB_ASSETS);
  const files = await readdir(root, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return [];
  });
  const names = new Set(files.filter((file) => file.isFile() && isHashedWebAsset(file.name)).map((file) => file.name));
  if (names.size) await app.register(fastifyStatic, {
    root,
    serve: false,
    preCompressed: true,
    setHeaders: (reply) => reply.header("Cache-Control", cacheControlFor("/assets/")),
  });
  return (reply: FastifyReply, url: string) => {
    const name = url.startsWith("/assets/") ? url.slice("/assets/".length) : "";
    return names.has(name) ? reply.sendFile(name) : undefined;
  };
}
