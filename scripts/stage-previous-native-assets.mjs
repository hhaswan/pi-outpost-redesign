import { copyFile, mkdir, readdir, realpath } from "node:fs/promises";
import path from "node:path";
import { isHashedWebAsset, PREVIOUS_WEB_ASSETS } from "../server/src/nativeWebAssets.ts";

export async function stagePreviousNativeAssets(commandLine, releasesDir, target) {
  const previousBundle = commandLine.split("\0")[1];
  if (!previousBundle || !path.isAbsolute(previousBundle) || path.basename(previousBundle) !== "pi-outpost.mjs") return 0;

  const previous = path.dirname(previousBundle);
  const subpath = path.relative(releasesDir, previous);
  const relative = subpath.split(path.sep);
  if (path.isAbsolute(subpath) || relative.length !== 2 || relative[0] === ".." || relative[1] !== "dist") return 0;
  const source = path.join(previous, "web", "assets");
  const canonical = await realpath(source).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
  if (!canonical || canonical !== path.join(await realpath(releasesDir), ...relative, "web", "assets")) return 0;

  // Read only the files from the previous build, never its own retained set.
  const files = new Set((await readdir(canonical, { withFileTypes: true })).filter((file) => file.isFile()).map((file) => file.name));
  const assets = [...files].filter(isHashedWebAsset);
  if (!assets.length) return 0;
  const destination = path.join(target, PREVIOUS_WEB_ASSETS);
  await mkdir(destination);
  for (const name of assets) {
    for (const file of [name, `${name}.br`, `${name}.gz`]) {
      if (files.has(file)) await copyFile(path.join(canonical, file), path.join(destination, file));
    }
  }
  return assets.length;
}
