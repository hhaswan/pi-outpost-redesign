import { createHash } from "node:crypto";
import type { FastifyReply } from "fastify";
import { appendVary } from "./serverTransport.ts";
import { cacheControlFor } from "./webAssetCache.ts";

type Encoding = "br" | "gzip" | "identity";
interface EmbeddedAsset {
  b64: string;
  type: string;
  br?: string;
  gz?: string;
}

function encodingWeights(header: string | undefined): Map<string, number> {
  const weights = new Map<string, number>();
  for (const value of header?.split(",") ?? []) {
    const [name, ...parameters] = value.toLowerCase().split(";").map((part) => part.trim());
    const quality = parameters.find((part) => /^q\s*=/.test(part));
    const weight = quality === undefined ? 1 : Number(quality.split("=")[1].trim());
    if (name && Number.isFinite(weight) && weight >= 0 && weight <= 1) weights.set(name, weight);
  }
  return weights;
}

function prepareAsset({ b64, br, gz, type }: EmbeddedAsset) {
  const variants = [
    ["br", br],
    ["gzip", gz],
    ["identity", b64],
  ] as const;
  return {
    type,
    variants: variants.flatMap(([encoding, data]) => {
      if (data === undefined) return [];
      const bytes = Buffer.from(data, "base64");
      const hash = createHash("sha256").update(bytes).digest("base64url");
      return [{ encoding, bytes, etag: `"${encoding}-${hash}"` }];
    }),
  };
}

function accepts(encoding: Encoding, weights: Map<string, number>): number {
  return weights.get(encoding) ?? (encoding === "identity"
    ? (weights.get("*") === 0 ? 0 : 1)
    : (weights.get("*") ?? 0));
}

export function embeddedWebResponder(
  assets: Record<string, EmbeddedAsset>,
  previous?: (reply: FastifyReply, url: string) => FastifyReply | undefined,
) {
  const prepared = new Map(Object.entries(assets).map(([url, asset]) => [url, prepareAsset(asset)]));
  return (reply: FastifyReply, url: string) => {
    const asset = prepared.get(url);
    if (!asset) return previous?.(reply, url) ?? reply.code(404).send("Not found");

    appendVary(reply, "Accept-Encoding");
    const weights = encodingWeights(reply.request.headers["accept-encoding"]);
    let selected: (typeof asset.variants)[number] | undefined;
    let bestWeight = 0;
    for (const variant of asset.variants) {
      const weight = accepts(variant.encoding, weights);
      if (weight > bestWeight) {
        selected = variant;
        bestWeight = weight;
      }
    }
    if (!selected) return reply.code(406).send();

    const { encoding, bytes, etag } = selected;
    reply.header("Cache-Control", cacheControlFor(url)).header("ETag", etag);
    const validators = reply.request.headers["if-none-match"]?.split(",").map((tag) => tag.trim());
    if (validators?.some((tag) => tag === "*" || tag.replace(/^W\//, "") === etag)) {
      return reply.code(304).send();
    }
    reply.type(asset.type);
    if (encoding !== "identity") reply.header("Content-Encoding", encoding);
    return reply.header("Content-Length", bytes.length).send(bytes);
  };
}
