/**
 * A window of fixed-height rows over a long list, inside whichever ancestor
 * scrolls it.
 *
 * Written here rather than taken from a virtualisation library because the Files
 * panel needs exactly one thing from one: the slice of rows a scrolled viewport
 * covers. The panel's rows are one height, the scroll container is the sidebar's
 * own — not a box this hook owns — and nothing else in the app is virtualised, so
 * a dependency would be larger than what it replaces.
 *
 * Three properties the panel depends on:
 *
 * - The scrolling ancestor is found at run time, so the list keeps its place in
 *   the sidebar's layout (sticky selection bar included) instead of becoming a
 *   nested scroll area.
 * - A viewport that cannot be measured — a test renderer, a panel laid out at
 *   zero height — falls back to a screen's worth of rows rather than to none, so
 *   a list is never silently empty.
 * - `scrollToIndex` moves the container *and* pins the window on that index, so a
 *   row outside the window can be reached (and focused) even where setting
 *   `scrollTop` produces no scroll event.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** The height of one row before anything has been measured (text-sm, py-0.5). */
export const DEFAULT_ROW_HEIGHT = 22;
/** Rows kept rendered beyond each edge: a wheel notch should not show a gap. */
const OVERSCAN = 6;
/** What a viewport is worth when nothing can be measured (jsdom, display:none). */
const FALLBACK_VIEWPORT = 600;

export interface RowWindow {
  /** First rendered row index. */
  start: number;
  /** One past the last rendered row index. */
  end: number;
  /** Bring a row into view and keep it in the window until the next scroll. */
  scrollToIndex: (index: number) => void;
}

function scrollParentOf(element: HTMLElement | null): HTMLElement | null {
  for (let node = element?.parentElement ?? null; node !== null; node = node.parentElement) {
    const overflowY = node.ownerDocument.defaultView?.getComputedStyle(node).overflowY ?? "";
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") return node;
  }
  return null;
}

function clampRange(first: number, visible: number, count: number): { start: number; end: number } {
  const start = Math.max(0, Math.min(count, first - OVERSCAN));
  const end = Math.max(start, Math.min(count, first + visible + OVERSCAN));
  return { start, end };
}

/**
 * @param listRef the element the rows are rendered into.
 * @param count how many rows the list has in total.
 * @param rowHeight one row's height, measured or assumed.
 * @param enabled false while the panel renders no rows at all (it is closed).
 */
export function useRowWindow(
  listRef: RefObject<HTMLElement | null>,
  count: number,
  rowHeight: number,
  enabled = true,
): RowWindow {
  const [range, setRange] = useState<{ start: number; end: number }>(() => clampRange(0, Math.ceil(FALLBACK_VIEWPORT / rowHeight), count));
  /** An index `scrollToIndex` pinned, until the container reports a scroll of its own. */
  const pinnedRef = useRef<number | null>(null);
  const frameRef = useRef<number | null>(null);

  /** Only a different window is a state change: a scroll inside one row is not. */
  const apply = useCallback((next: { start: number; end: number }) => {
    setRange((current) => (current.start === next.start && current.end === next.end ? current : next));
  }, []);

  const measure = useCallback(() => {
    const list = listRef.current;
    if (!enabled || list === null) return;
    const parent = scrollParentOf(list);
    const viewport = (parent?.clientHeight ?? 0) || FALLBACK_VIEWPORT;
    const visible = Math.ceil(viewport / rowHeight);
    const pinned = pinnedRef.current;
    if (pinned !== null) {
      // Keep the pinned row roughly a third into the window: enough context above
      // it to see where it sits, and no jump when the next arrow key moves on.
      apply(clampRange(Math.max(0, pinned - Math.floor(visible / 3)), visible, count));
      return;
    }
    let offsetTop = 0;
    if (parent !== null) {
      const listTop = list.getBoundingClientRect().top;
      const parentTop = parent.getBoundingClientRect().top;
      offsetTop = listTop - parentTop + parent.scrollTop;
    }
    const scrolled = Math.max(0, (parent?.scrollTop ?? 0) - offsetTop);
    apply(clampRange(Math.floor(scrolled / rowHeight), visible, count));
  }, [apply, count, enabled, listRef, rowHeight]);

  useEffect(() => {
    if (!enabled) return;
    measure();
    const list = listRef.current;
    const parent = scrollParentOf(list);
    const view = list?.ownerDocument.defaultView ?? null;
    const onScroll = () => {
      // A scroll of the user's own retires whatever `scrollToIndex` pinned.
      pinnedRef.current = null;
      if (frameRef.current !== null) return;
      const schedule = view?.requestAnimationFrame?.bind(view);
      if (schedule === undefined) {
        measure();
        return;
      }
      frameRef.current = schedule(() => {
        frameRef.current = null;
        measure();
      });
    };
    parent?.addEventListener("scroll", onScroll, { passive: true });
    const observer = view && "ResizeObserver" in view ? new view.ResizeObserver(() => measure()) : null;
    if (parent !== null) observer?.observe(parent);
    return () => {
      parent?.removeEventListener("scroll", onScroll);
      observer?.disconnect();
      if (frameRef.current !== null && view?.cancelAnimationFrame) view.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [enabled, listRef, measure]);

  const scrollToIndex = useCallback(
    (index: number) => {
      if (!enabled || index < 0 || index >= count) return;
      pinnedRef.current = index;
      const list = listRef.current;
      const parent = scrollParentOf(list);
      if (parent !== null && list !== null) {
        const offsetTop = list.getBoundingClientRect().top - parent.getBoundingClientRect().top + parent.scrollTop;
        const top = offsetTop + index * rowHeight;
        const viewport = parent.clientHeight || FALLBACK_VIEWPORT;
        if (top < parent.scrollTop || top + rowHeight > parent.scrollTop + viewport) {
          parent.scrollTop = Math.max(0, top - viewport / 3);
        }
      }
      measure();
    },
    [count, enabled, listRef, measure, rowHeight],
  );

  if (!enabled) return { start: 0, end: 0, scrollToIndex };
  return { start: Math.min(range.start, count), end: Math.min(range.end, count), scrollToIndex };
}
