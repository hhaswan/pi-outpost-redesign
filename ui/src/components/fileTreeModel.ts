/**
 * What the Files tree shows and offers, as pure functions: which rows are visible
 * (a range selection walks them), which paths a selection really acts on, and which
 * actions a row's menu holds, in which order. Kept out of the component so the order
 * and the "absent, not disabled" rule are testable without rendering anything.
 */
import type { DirEntry, GitFileState } from "@pi-outpost/shared";
import type { DirState } from "../useAgent";

export type RowKind = "file" | "directory";

export interface VisibleRow {
  path: string;
  kind: RowKind;
  entry: DirEntry;
}

export function isDirectoryEntry(type: DirEntry["type"]): boolean {
  return type === "directory" || type === "symlink-directory";
}

export function joinPath(dir: string, name: string): string {
  return dir === "" ? name : `${dir}/${name}`;
}

/**
 * What one rendered line of the tree is: an entry, or one of the lines a directory
 * shows instead of entries — the open creation input, "loading…", a listing error,
 * "empty". Flattening them all into one list is what lets the panel render a window
 * of lines instead of every line a 10.000-entry directory would otherwise mount.
 */
export type FlatRowType = "entry" | "creation" | "loading" | "error" | "empty";

export interface FlatRow {
  type: FlatRowType;
  /** Entry rows: the entry's path. Other rows: the directory they belong to. */
  path: string;
  /** The directory this line sits in ("" = the browser root). */
  dir: string;
  /** Indentation steps from the root, as the rows have always been padded. */
  depth: number;
  entry?: DirEntry;
  kind?: RowKind;
  /**
   * `aria-posinset`/`aria-setsize` for entry rows: a window of rendered rows says
   * nothing about how many siblings a row has, so each row has to carry it.
   */
  posinset?: number;
  setsize?: number;
  /** A listing error's message. */
  message?: string;
}

export interface FlattenOptions {
  /** The directory whose creation input is open, if one is ("" = the browser root). */
  creationIn?: string | null;
  /** Where to start: the browser root by default. */
  dir?: string;
}

/**
 * Every line on screen, in display order, with its depth: a folder's lines follow it
 * only while it is open. The order inside a directory is the order the rows were
 * always rendered in — the creation input first, then the directory's own lines.
 */
export function flattenRows(
  tree: Record<string, DirState>,
  openPaths: ReadonlySet<string>,
  options: FlattenOptions = {},
): FlatRow[] {
  const rows: FlatRow[] = [];
  const walk = (dir: string, depth: number) => {
    const hasInput = options.creationIn !== undefined && options.creationIn !== null && options.creationIn === dir;
    if (hasInput) rows.push({ type: "creation", path: dir, dir, depth });
    const listing = tree[dir];
    if (listing === undefined) return;
    if (listing === "loading") {
      rows.push({ type: "loading", path: dir, dir, depth });
      return;
    }
    if ("error" in listing) {
      rows.push({ type: "error", path: dir, dir, depth, message: listing.error });
      return;
    }
    if (listing.length === 0) {
      if (!hasInput) rows.push({ type: "empty", path: dir, dir, depth });
      return;
    }
    listing.forEach((entry, index) => {
      const path = joinPath(dir, entry.name);
      const kind: RowKind = isDirectoryEntry(entry.type) ? "directory" : "file";
      rows.push({ type: "entry", path, dir, depth, entry, kind, posinset: index + 1, setsize: listing.length });
      if (kind === "directory" && openPaths.has(path)) walk(path, depth + 1);
    });
  };
  walk(options.dir ?? "", 0);
  return rows;
}

/** Every row on screen, in display order: a folder's rows follow it only while it is open. */
export function visibleRows(tree: Record<string, DirState>, openPaths: ReadonlySet<string>, dir = ""): VisibleRow[] {
  return flattenRows(tree, openPaths, { dir }).flatMap((row) =>
    row.type === "entry" && row.entry && row.kind ? [{ path: row.path, kind: row.kind, entry: row.entry }] : [],
  );
}

/** Every path some listing in hand names: a selection keeps only these. */
export function listedPaths(tree: Record<string, DirState>): Set<string> {
  const paths = new Set<string>();
  for (const [dir, listing] of Object.entries(tree)) {
    if (!Array.isArray(listing)) continue;
    for (const entry of listing) paths.add(joinPath(dir, entry.name));
  }
  return paths;
}

/**
 * The paths a selection acts on: each once, and none inside another selected
 * folder — deleting, moving or archiving the folder already takes them with it.
 */
export function outermost(paths: Iterable<string>): string[] {
  const unique = [...new Set(paths)];
  return unique.filter((candidate) => !unique.some((other) => other !== candidate && candidate.startsWith(`${other}/`)));
}

/** True when `path` is `ancestor` or lies inside it. */
export function isInside(path: string, ancestor: string): boolean {
  return path === ancestor || path.startsWith(`${ancestor}/`);
}

/** undefined writableRoot = no sandbox, nothing to dim; null = the whole tree is read-only. */
export function isReadOnly(fullPath: string, writableRoot: string | null | undefined): boolean {
  if (writableRoot === undefined) return false;
  if (writableRoot === null) return true;
  if (writableRoot === "") return false;
  return fullPath !== writableRoot && !fullPath.startsWith(`${writableRoot}/`);
}

export type RowActionId =
  | "open"
  | "show-diff"
  | "open-native"
  | "reveal"
  | "new-file"
  | "new-folder"
  | "reference"
  | "unreference"
  | "download"
  | "copy-path"
  | "copy-relative-path"
  | "rename"
  | "move"
  | "delete";

/**
 * The symbol each action is drawn with in the menu: the ones the tree rows used to
 * carry (↗ ⌂ ✎ × @ +), so what was learned on the row is found again in the menu,
 * and the same family for the actions that are new.
 */
export const ROW_ACTION_SYMBOL: Record<RowActionId, string> = {
  open: "↵",
  "show-diff": "±",
  "open-native": "↗",
  reveal: "⌂",
  "new-file": "+",
  "new-folder": "⊞",
  reference: "@",
  unreference: "@",
  download: "⤓",
  "copy-path": "⧉",
  "copy-relative-path": "⧉",
  rename: "✎",
  move: "→",
  delete: "×",
};

export interface RowAction {
  id: RowActionId;
  label: string;
  /** A destructive item, drawn as one. */
  danger?: boolean;
  /** A keyboard shortcut the row also answers, shown beside the label. */
  shortcut?: string;
}

/** What the menu needs to know about one entry it may act on. */
export interface ActionEntry {
  path: string;
  kind: RowKind;
  /** A symbolic link: shown and readable, but not renamed, moved or deleted from the tree. */
  link: boolean;
  readOnly: boolean;
  /** The writable root itself: its own folder, which is never renamed, moved or deleted. */
  protectedRoot: boolean;
  gitState?: GitFileState;
  attached: boolean;
}

/** Which callbacks the tree was given: an action without one is not offered at all. */
export interface ActionHandlers {
  open: boolean;
  diff: boolean;
  openNative: boolean;
  reveal: boolean;
  createFile: boolean;
  createFolder: boolean;
  reference: boolean;
  download: boolean;
  /** Absent when the server's absolute browser root is not known: an absolute path would be a guess. */
  copyPath: boolean;
  copyRelativePath: boolean;
  rename: boolean;
  move: boolean;
  moveMany: boolean;
  delete: boolean;
  deleteMany: boolean;
}

/** An entry the tree may rename, move or delete. */
export function mutable(entry: ActionEntry): boolean {
  return !entry.readOnly && !entry.link && !entry.protectedRoot;
}

const count = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;

/**
 * The menu for `entries` — one row, or a selection — as ordered groups:
 * open/show · reference/download · rename/move · delete. An item the entries cannot
 * all take, or that no callback answers, is left out; an empty group is dropped.
 */
export function rowActions(entries: readonly ActionEntry[], handlers: ActionHandlers): RowAction[][] {
  if (entries.length === 0) return [];
  const single = entries.length === 1 ? entries[0] : null;
  const allMutable = entries.every(mutable);
  const groups: RowAction[][] = [];

  if (single) {
    const show: RowAction[] = [];
    if (single.kind === "file") {
      if (handlers.open) show.push({ id: "open", label: "Open" });
      if (single.gitState && (handlers.diff || handlers.open)) show.push({ id: "show-diff", label: "Show diff" });
      if (handlers.openNative) show.push({ id: "open-native", label: "Open with associated app" });
    } else if (!single.readOnly && !single.link) {
      if (handlers.createFile) show.push({ id: "new-file", label: "New file…" });
      if (handlers.createFolder) show.push({ id: "new-folder", label: "New folder…" });
    }
    if (handlers.reveal) show.push({ id: "reveal", label: "Show in file manager" });
    groups.push(show);
  }

  const share: RowAction[] = [];
  if (handlers.reference) {
    if (single) {
      share.push(single.attached ? { id: "unreference", label: "Remove from prompt" } : { id: "reference", label: "Reference in prompt" });
    } else if (entries.some((entry) => !entry.attached)) {
      share.push({ id: "reference", label: `Reference ${count(entries.length)} in prompt` });
    }
  }
  if (handlers.download) {
    const label = single ? (single.kind === "directory" ? "Download as .zip" : "Download") : `Download ${count(entries.length)} as .zip`;
    share.push({ id: "download", label });
  }
  if (handlers.copyPath) {
    share.push({ id: "copy-path", label: single ? "Copy path" : `Copy ${entries.length} paths` });
  }
  if (handlers.copyRelativePath) {
    share.push({ id: "copy-relative-path", label: single ? "Copy relative path" : `Copy ${entries.length} relative paths` });
  }
  groups.push(share);

  const change: RowAction[] = [];
  if (allMutable) {
    if (single && handlers.rename) change.push({ id: "rename", label: "Rename…", shortcut: "F2" });
    if (single ? handlers.move : handlers.moveMany) change.push({ id: "move", label: single ? "Move to…" : `Move ${count(entries.length)} to…` });
  }
  groups.push(change);

  if (allMutable && (single ? handlers.delete : handlers.deleteMany)) {
    groups.push([{ id: "delete", label: single ? "Delete…" : `Delete ${count(entries.length)}…`, danger: true, shortcut: "Del" }]);
  }
  return groups.filter((group) => group.length > 0);
}

/**
 * An absolute path on the server: its browser root, joined with a `/`-separated
 * path relative to it, in the server's own separator. `relPath === ""` names the
 * root itself.
 */
export function absolutePath(root: string, separator: "/" | "\\", relPath: string): string {
  const trimmedRoot = separator === "\\" ? root.replace(/\\+$/, "") : root.replace(/\/+$/, "");
  if (relPath === "") return trimmedRoot;
  const native = separator === "/" ? relPath : relPath.split("/").join(separator);
  return `${trimmedRoot}${separator}${native}`;
}

/** The confirmation a deletion asks, naming what goes — a folder's content included. */
export function deleteConfirmation(entries: readonly Pick<ActionEntry, "path" | "kind">[]): string {
  if (entries.length === 1) {
    const [entry] = entries;
    const name = entry.path.split("/").pop() ?? entry.path;
    return entry.kind === "directory"
      ? `Delete the folder "${name}" and everything in it?`
      : `Delete "${name}"?`;
  }
  const folders = entries.filter((entry) => entry.kind === "directory").length;
  return `Delete ${count(entries.length)}?${folders > 0 ? ` ${folders === 1 ? "The folder is" : "Folders are"} deleted with everything in ${folders === 1 ? "it" : "them"}.` : ""}`;
}
