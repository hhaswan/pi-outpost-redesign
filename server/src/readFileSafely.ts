import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

export type BoundedFileRead =
  | { kind: "missing" }
  | { kind: "not-file" }
  | { kind: "too-large"; size: number }
  | { kind: "error"; error: unknown }
  | { kind: "ok"; size: number; bytes: Buffer };

const READ_CHUNK_BYTES = 64 * 1024;

function samePath(first: string, second: string): boolean {
  const left = path.resolve(first);
  const right = path.resolve(second);
  return process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;
}

/** Open a regular file at its canonical path. The caller owns the returned handle. */
export async function openFileSafely(target: string) {
  let transferred = false;
  const input = await fs.open(
    target,
    process.platform === "win32" ? "r" : fsConstants.O_RDONLY | fsConstants.O_NONBLOCK | fsConstants.O_NOFOLLOW,
  ).catch(() => null);
  if (input === null) return { kind: "missing" } as const;
  try {
    const stat = await input.stat();
    if (!stat.isFile()) return { kind: "not-file" } as const;
    // O_NOFOLLOW protects the leaf on POSIX; Node has no equivalent open flag on
    // Windows. Verify the opened file identity and canonical path after opening
    // on every platform, catching a swapped leaf or parent directory as well.
    const [openedStat, pathStat, realPath] = await Promise.all([
      input.stat({ bigint: true }),
      fs.stat(target, { bigint: true }),
      fs.realpath(target),
    ]);
    if (
      openedStat.dev !== pathStat.dev ||
      openedStat.ino === 0n ||
      openedStat.ino !== pathStat.ino ||
      !samePath(realPath, target) ||
      (process.platform === "linux" && !samePath(await fs.readlink(`/proc/self/fd/${input.fd}`), target))
    ) {
      return { kind: "error", error: new Error("File changed or resolved through a symbolic link while opening") } as const;
    }
    transferred = true;
    return { kind: "ok", input, stat } as const;
  } catch (error) {
    return { kind: "error", error } as const;
  } finally {
    if (!transferred) await input.close().catch(() => undefined);
  }
}

/** Read and size-check the same verified file without reopening its path. */
export async function readFileSafely(target: string, maxBytes: number): Promise<BoundedFileRead> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new RangeError("maxBytes must be a non-negative safe integer");
  const opened = await openFileSafely(target);
  if (opened.kind !== "ok") return opened;
  const { input, stat } = opened;
  try {
    if (stat.size > maxBytes) return { kind: "too-large", size: stat.size };
    const chunks: Buffer[] = [];
    let bytesRead = 0;
    while (bytesRead <= maxBytes) {
      const chunk = Buffer.allocUnsafe(Math.min(READ_CHUNK_BYTES, maxBytes + 1 - bytesRead));
      const read = await input.read(chunk, 0, chunk.length, null);
      if (read.bytesRead === 0) break;
      chunks.push(chunk.subarray(0, read.bytesRead));
      bytesRead += read.bytesRead;
    }
    if (bytesRead > maxBytes) return { kind: "too-large", size: bytesRead };
    return { kind: "ok", size: bytesRead, bytes: Buffer.concat(chunks, bytesRead) };
  } catch (error) {
    return { kind: "error", error };
  } finally {
    await input.close().catch(() => undefined);
  }
}
