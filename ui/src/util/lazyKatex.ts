import { useEffect, useSyncExternalStore } from "react";
import type { Pluggable } from "unified";

/**
 * `rehype-katex`, fetched the first time a message may hold math.
 *
 * KaTeX is a third of the first load and most conversations never show a formula,
 * so the transcript renders without it until it is needed. A message that may hold
 * math asks for it; until it arrives the math shows as its TeX source (remark-math
 * has already marked it), and every message re-renders once it lands. It is also
 * prefetched while the browser is idle after `hello`, so in practice it is in memory
 * before the first formula is drawn.
 *
 * The plugin keeps one identity once loaded: unified rebuilds its pipeline when the
 * plugin list changes, which on a streaming reply would be every token.
 */
type RehypeKatex = Pluggable;

let loaded: RehypeKatex | null = null;
let loading: Promise<RehypeKatex> | null = null;
const listeners = new Set<() => void>();

export function loadKatex(): Promise<RehypeKatex> {
  if (loaded) return Promise.resolve(loaded);
  loading ??= import("rehype-katex").then(
    (module) => {
      loaded = module.default as RehypeKatex;
      for (const listener of listeners) listener();
      return loaded;
    },
    (error: unknown) => {
      // A failed fetch is retried by the next message that needs it.
      loading = null;
      throw error;
    },
  );
  return loading;
}

/** `$…$`, `$$…$$`, `\(…\)` and `\[…\]`: what remark-math (after normalisation) reads as math. */
const MATH = /\$|\\\(|\\\[/;

/** Whether `text` may hold math; cheap enough to run on every render of a streaming reply. */
export function mayContainMath(text: string | undefined): boolean {
  return text !== undefined && MATH.test(text);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const current = () => loaded;

/** The KaTeX plugin once loaded, or null; asks for it when `needed`. */
export function useRehypeKatex(needed: boolean): RehypeKatex | null {
  const plugin = useSyncExternalStore(subscribe, current, current);
  useEffect(() => {
    if (needed && !plugin) loadKatex().catch(() => {});
  }, [needed, plugin]);
  return plugin;
}
