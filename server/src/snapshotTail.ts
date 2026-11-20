/**
 * The part of a live transcript a snapshot carries.
 *
 * A snapshot used to carry the whole transcript the model's context holds. A long
 * session makes that megabytes — one measured project switch was a 6 MB frame of
 * 1478 items — and on a phone link the frame takes longer to arrive than the
 * client's connection probe waits, so a healthy socket was dropped mid-switch.
 *
 * A snapshot now carries the newest items only. The rest of the live transcript
 * joins the compacted prefix behind `olderItems` and is served by the same
 * `history_before` request, in the same order: what the reader sees after loading
 * everything is exactly what a full snapshot would have shown.
 *
 * Which items a reader was sent depends on when it was sent them — a transcript
 * grows between two snapshots — so the cut is remembered per socket, not per
 * workspace: two readers who joined at different moments hold different tails.
 * The left-out items themselves are kept, not their count: a compaction after the
 * snapshot moves the live transcript's start, and a count would then point at
 * items the reader already holds.
 */
import type { WebSocket } from "ws";
import type { ChatItem } from "@pi-outpost/shared";
import { MAX_HISTORY_CHUNK } from "@pi-outpost/shared";

/** At most this many items in a snapshot. */
export const SNAPSHOT_TAIL_ITEMS = 200;
/** Items always sent whatever their size: the latest turn must be on screen at once. */
export const SNAPSHOT_MIN_ITEMS = 10;
/** Serialized size beyond which no further item is added, past the minimum. */
export const SNAPSHOT_TAIL_BYTES = 512 * 1024;

/** How many leading items a snapshot leaves out: the cut, counted from the start. */
export function tailCut(
  items: readonly ChatItem[],
  limits: { items?: number; minItems?: number; bytes?: number } = {},
): number {
  const maxItems = limits.items ?? SNAPSHOT_TAIL_ITEMS;
  const minItems = limits.minItems ?? SNAPSHOT_MIN_ITEMS;
  const maxBytes = limits.bytes ?? SNAPSHOT_TAIL_BYTES;
  let bytes = 0;
  let index = items.length;
  while (index > 0) {
    const kept = items.length - index;
    if (kept >= maxItems) break;
    const size = JSON.stringify(items[index - 1]).length;
    if (kept >= minItems && bytes + size > maxBytes) break;
    bytes += size;
    index--;
  }
  return index;
}

/** What one reader's snapshot left out: how much compacted prefix, and which live items. */
export interface HeldCut {
  sessionId: string;
  /** Compacted items before the live transcript at the time of the snapshot. */
  prefix: number;
  /** The live items before the tail the reader was sent, oldest first. */
  head: readonly ChatItem[];
}

const cuts = new WeakMap<WebSocket, HeldCut>();

/** Message types that carry a whole live transcript in `items`. */
const SNAPSHOT_TYPES = new Set(["hello", "workspace_switched", "workspace_starting", "session_replaced", "update_config_ack", "session_synced"]);

/**
 * The message as it goes on the wire, trimmed when it is a snapshot, and the cut
 * every recipient now holds remembered.
 */
export function trimSnapshot<T extends { type: string }>(message: T, sockets: Iterable<WebSocket>): T {
  const snapshot = message as T & { items?: ChatItem[]; olderItems?: number; sessionId?: string };
  if (!SNAPSHOT_TYPES.has(message.type) || !Array.isArray(snapshot.items) || typeof snapshot.sessionId !== "string") {
    return message;
  }
  const head = tailCut(snapshot.items);
  for (const socket of sockets) {
    if (head === 0) cuts.delete(socket);
    else cuts.set(socket, { sessionId: snapshot.sessionId, prefix: snapshot.olderItems ?? 0, head: snapshot.items.slice(0, head) });
  }
  if (head === 0) return message;
  return {
    ...snapshot,
    items: snapshot.items.slice(head),
    olderItems: (snapshot.olderItems ?? 0) + head,
  };
}

/** What this reader's snapshot left out, for the session it was sent in; none for a whole one. */
export function heldCut(socket: WebSocket, sessionId: string): HeldCut | undefined {
  const cut = cuts.get(socket);
  return cut && cut.sessionId === sessionId ? cut : undefined;
}

/**
 * The window before what a reader holds, across the compacted prefix and the live
 * items its snapshot left out — one sequence, oldest first, as `historyWindow` serves
 * the prefix alone.
 */
export function combinedWindow(
  prefix: readonly ChatItem[],
  liveHead: readonly ChatItem[],
  have: number,
  count: number,
): { items: ChatItem[]; remaining: number } {
  const all = [...prefix, ...liveHead];
  const wanted = Math.min(Math.max(Math.trunc(count) || 0, 0), MAX_HISTORY_CHUNK);
  const end = Math.max(all.length - Math.max(Math.trunc(have) || 0, 0), 0);
  const start = Math.max(end - wanted, 0);
  return { items: all.slice(start, end), remaining: start };
}
