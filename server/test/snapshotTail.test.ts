/**
 * Which part of a live transcript a snapshot carries, and how the rest is served.
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { WebSocket } from "ws";
import type { ChatItem } from "@pi-outpost/shared";
import { combinedWindow, heldCut, tailCut, trimSnapshot } from "../src/snapshotTail.ts";

const user = (text: string): ChatItem => ({ kind: "user", text }) as ChatItem;
const socket = () => ({}) as WebSocket;

describe("tailCut", () => {
  test("a short transcript is sent whole", () => {
    assert.equal(tailCut([user("a"), user("b")]), 0);
  });

  test("at most the item limit is kept", () => {
    const items = Array.from({ length: 300 }, (_, i) => user(`ask ${i}`));
    assert.equal(tailCut(items, { items: 200 }), 100);
  });

  test("the byte budget stops the tail, past the minimum", () => {
    const big = user("x".repeat(1000));
    const items = Array.from({ length: 50 }, () => big);
    assert.equal(tailCut(items, { bytes: 10_000, minItems: 3 }), 41);
  });

  test("the minimum is kept whatever its size: the latest turn is always on screen", () => {
    const huge = user("x".repeat(100_000));
    assert.equal(tailCut([huge, huge, huge, huge], { bytes: 10, minItems: 2 }), 2);
  });
});

describe("trimSnapshot", () => {
  test("a snapshot is cut to its tail and counts the rest as older", () => {
    const reader = socket();
    const items = Array.from({ length: 250 }, (_, i) => user(`ask ${i}`));
    const sent = trimSnapshot({ type: "workspace_switched", sessionId: "s", items, olderItems: 7 }, [reader]);
    assert.equal(sent.items.length, 200);
    assert.equal(sent.items[0], items[50]);
    assert.equal(sent.olderItems, 57);
    assert.deepEqual(heldCut(reader, "s"), { sessionId: "s", prefix: 7, head: items.slice(0, 50) });
    assert.equal(heldCut(reader, "other session"), undefined, "a cut belongs to the session it was made in");
  });

  test("a message that is not a snapshot passes untouched", () => {
    const message = { type: "history_items", requestId: "r", items: [user("a")], remaining: 0 };
    assert.equal(trimSnapshot(message, [socket()]), message);
  });

  test("a later whole snapshot clears the reader's cut", () => {
    const reader = socket();
    trimSnapshot({ type: "hello", sessionId: "s", items: Array.from({ length: 250 }, () => user("a")) }, [reader]);
    trimSnapshot({ type: "session_replaced", sessionId: "s", items: [user("a")] }, [reader]);
    assert.equal(heldCut(reader, "s"), undefined);
  });
});

describe("combinedWindow", () => {
  test("walking back covers the prefix then the live head, with no gap or repetition", () => {
    const prefix = ["p1", "p2", "p3"].map(user);
    const head = ["h1", "h2", "h3", "h4"].map(user);
    const rebuilt: string[] = [];
    let have = 0;
    for (;;) {
      const { items, remaining } = combinedWindow(prefix, head, have, 2);
      rebuilt.unshift(...items.map((item) => (item as { text: string }).text));
      have += items.length;
      if (remaining === 0) break;
    }
    assert.deepEqual(rebuilt, ["p1", "p2", "p3", "h1", "h2", "h3", "h4"]);
  });
});
