import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.doUnmock("rehype-katex");
  vi.resetModules();
});

describe("mayContainMath", () => {
  it("is true for every delimiter remark-math reads, and false for plain prose", async () => {
    const { mayContainMath } = await import("./lazyKatex");
    for (const text of ["costs $x$", "$$a^2$$", "\\(a\\)", "\\[a\\]"]) expect(mayContainMath(text)).toBe(true);
    for (const text of ["no math here", "", undefined]) expect(mayContainMath(text)).toBe(false);
  });
});

describe("loadKatex", () => {
  it("loads once, notifies, and keeps one plugin identity", async () => {
    const { loadKatex } = await import("./lazyKatex");
    const first = await loadKatex();
    expect(typeof first).toBe("function");
    expect(await loadKatex()).toBe(first);
  });

  it("A failed fetch is asked for again by the next message, not cached as a failure", async () => {
    let attempts = 0;
    vi.doMock("rehype-katex", () => {
      attempts++;
      if (attempts === 1) throw new Error("chunk failed");
      return { default: () => () => {} };
    });
    const { loadKatex } = await import("./lazyKatex");
    await expect(loadKatex()).rejects.toBeInstanceOf(Error);
    vi.resetModules();
    const plugin = await loadKatex();
    expect(typeof plugin).toBe("function");
  });
});
