import { describe, it, expect } from "vitest";
import { parseQuotaBar } from "./quotaBar";

describe("parseQuotaBar", () => {
  it("returns null for a plain status line with no bar glyphs", () => {
    expect(parseQuotaBar("Codex ready")).toBeNull();
  });

  it("reads an explicit percent next to a block-glyph bar", () => {
    const bar = parseQuotaBar("Codex 5h · ░░░▓▓░░░░░ 4%");
    expect(bar).not.toBeNull();
    expect(bar!.percent).toBe(4);
    expect(bar!.before).toBe("Codex 5h ·");
    expect(bar!.after).toBe("4%");
  });

  it("falls back to the glyph fill ratio when the line has no percent number", () => {
    // 2 filled ("▓") of 4 glyphs.
    const bar = parseQuotaBar("Quota ▓▓░░");
    expect(bar).not.toBeNull();
    expect(bar!.percent).toBe(50);
  });

  it("ignores ANSI escapes around the bar when reading it", () => {
    const bar = parseQuotaBar("\u001b[2mCodex\u001b[22m ▓▓▓▓ 100%");
    expect(bar).not.toBeNull();
    expect(bar!.percent).toBe(100);
    expect(bar!.before).toBe("Codex");
  });
});
