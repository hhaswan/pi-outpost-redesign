import { useEffect, useState } from "react";
import type { ContentSearchHit, GitFileState } from "@pi-outpost/shared";
import type { ContentSearch, DirState, FileOperationState, OpenFile } from "../useAgent";
import { ContentSearchPanel } from "./ContentSearchPanel";
import { FILES_SIDEBAR_WIDTH } from "../util/panelWidth";
import { FileTree } from "./FileTree";
import { PanelResizeHandle, useResizablePanelWidth } from "./PanelResizeHandle";
import { MIN_HIT_TARGET, TOUCH_CENTER } from "../touch";

interface SidebarProps {
  hidden?: boolean;
  /** Fill the container (the phone's Files sheet) instead of a resizable column. */
  fill?: boolean;
  tree: Record<string, DirState>;
  openFile: OpenFile | null;
  /** Writable zone in the tree; see SessionSnapshot.writableRoot. */
  writableRoot?: string | null;
  /** Absolute browser root on the server; see SessionSnapshot.root. */
  absoluteRoot?: string;
  /** Native path separator on the server; see SessionSnapshot.pathSeparator. */
  pathSeparator?: "/" | "\\";
  /** Git status per path, for tree badges. */
  gitFiles?: Record<string, GitFileState>;
  /** Paths already referenced by the composer, so the tree can show the toggle as active. */
  attachedPaths?: string[];
  onExpand: (path: string) => void;
  onSelectDirectory?: (path: string) => void;
  /** Re-list every directory the tree is holding. */
  onRefresh?: () => void;
  onSelectFile: (path: string) => void;
  onSelectDiff?: (path: string) => void;
  onToggleAttachPath?: (path: string) => void;
  /** Create an empty file at this path (and open it). */
  onCreateFile?: (path: string) => void;
  onCreateDirectory?: (path: string) => void;
  onOpenNative?: (path: string) => void;
  onRevealNative?: (path: string) => void;
  onRenameFile?: (path: string, name: string) => void;
  onDeleteFile?: (path: string) => void;
  onMoveFile?: (path: string, destinationDirectory: string) => void;
  onCopyFile?: (path: string, destinationDirectory: string) => void;
  /** Delete, or move into one directory, several entries in one request. */
  onDeleteFiles?: (paths: string[]) => void;
  onMoveFiles?: (paths: string[], destinationDirectory: string) => void;
  /** Put deleted entries back, by the tokens their deletion answered. */
  onRestoreDeleted?: (tokens: string[]) => void;
  /** Save entries on this machine: a file as itself, anything else as one archive. */
  onDownload?: (paths: string[], singleFile: boolean) => Promise<{ skipped: number }>;
  onUploadFile?: (name: string, contentBase64: string, destinationDirectory: string) => Promise<string>;
  onExternalDragEnter?: () => void;
  fileOperation?: FileOperationState | null;
  /** The server's refusal of the last creation request. */
  createError?: { path: string; message: string } | null;
  /** Path the last creation produced. */
  created?: string | null;
  /** The last content search and its answer; see useAgent's ContentSearch. */
  contentSearch?: ContentSearch | null;
  /** Search file contents; offered only when given. */
  onSearchContent?: (query: string) => void;
  /** Open a content-search hit's file at its line or page. */
  onOpenSearchHit?: (hit: ContentSearchHit, query: string) => void;
}

/** Collapsible file-browser sidebar: lazy tree; selecting a file opens the FileViewer overlay. */
export function Sidebar({
  hidden,
  fill = false,
  tree,
  openFile,
  writableRoot,
  absoluteRoot,
  pathSeparator,
  gitFiles,
  attachedPaths,
  onExpand,
  onSelectDirectory,
  onRefresh,
  onSelectFile,
  onSelectDiff,
  onToggleAttachPath,
  onCreateFile,
  onCreateDirectory,
  onOpenNative,
  onRevealNative,
  onRenameFile,
  onDeleteFile,
  onMoveFile,
  onCopyFile,
  onDeleteFiles,
  onMoveFiles,
  onRestoreDeleted,
  onDownload,
  onUploadFile,
  onExternalDragEnter,
  fileOperation,
  createError,
  created,
  contentSearch = null,
  onSearchContent,
  onOpenSearchHit,
}: SidebarProps) {
  const resize = useResizablePanelWidth(FILES_SIDEBAR_WIDTH);
  const [searching, setSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState(contentSearch?.query ?? "");
  const handlesExternalFiles = (transfer: DataTransfer) => onUploadFile !== undefined && Array.from(transfer.types).includes("Files");

  // First open arms the browser root. Keeping it listed afterwards — across
  // reconnects and session snapshots, which clear the tree — is useAgent's job
  // (see its "keep the file-browser root listed" effect); this only has to fire
  // the initial request.
  useEffect(() => {
    if (tree[""] === undefined) onExpand("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <aside
      aria-label="Files"
      onDragEnterCapture={(event) => {
        if (handlesExternalFiles(event.dataTransfer)) onExternalDragEnter?.();
      }}
      onDragEnter={(event) => {
        if (handlesExternalFiles(event.dataTransfer)) event.stopPropagation();
      }}
      onDragLeave={(event) => {
        if (handlesExternalFiles(event.dataTransfer)) event.stopPropagation();
      }}
      onDragOver={(event) => {
        if (!handlesExternalFiles(event.dataTransfer)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "none";
      }}
      onDropCapture={(event) => {
        if (handlesExternalFiles(event.dataTransfer)) onExternalDragEnter?.();
      }}
      onDrop={(event) => {
        if (!handlesExternalFiles(event.dataTransfer)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      style={{ width: fill ? undefined : resize.width, display: hidden ? "none" : undefined }}
      className={fill ? "relative flex h-full w-full flex-col" : "relative flex shrink-0 flex-col border-r border-zinc-200 dark:border-zinc-800"}
    >
      <div className="flex items-center border-b border-zinc-200 px-3 py-2 text-xs font-semibold uppercase text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
        Files
        {onSearchContent && (
          <button
            type="button"
            onClick={() => setSearching((open) => !open)}
            aria-pressed={searching}
            title="Search in files"
            aria-label="Search in files"
            className={`ml-auto rounded-full ${fill ? "inline-flex h-11 w-11 items-center justify-center" : `p-0.5 ${MIN_HIT_TARGET} ${TOUCH_CENTER}`} normal-case hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-400 hover:opacity-80 transition-opacity ${
              searching ? "text-zinc-700 dark:text-zinc-300" : ""
            }`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden className="h-3.5 w-3.5">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </button>
        )}
      </div>
      {searching && onSearchContent && (
        <div className="flex-1 overflow-auto p-2">
          <ContentSearchPanel
            query={searchQuery}
            onQueryChange={setSearchQuery}
            search={contentSearch}
            onSearch={onSearchContent}
            onOpenHit={(hit, query) => onOpenSearchHit?.(hit, query)}
            onClose={() => setSearching(false)}
          />
        </div>
      )}
      <div className="flex-1 overflow-auto p-2" style={searching && onSearchContent ? { display: "none" } : undefined}>
        <FileTree
          // Closed — or covered by the content search, which is laid over it the same
          // way — the panel renders no rows: hidden rows cost as much to mount and lay
          // out as rows somebody is looking at, and a workspace like /tmp has thousands
          // of them. The tree keeps its state, so coming back restores it.
          hidden={hidden === true || (searching && onSearchContent !== undefined)}
          tree={tree}
          openFilePath={openFile?.path}
          writableRoot={writableRoot}
          absoluteRoot={absoluteRoot}
          pathSeparator={pathSeparator}
          gitFiles={gitFiles}
          attachedPaths={attachedPaths}
          onExpand={onExpand}
          onSelectDirectory={onSelectDirectory}
          onRefresh={onRefresh}
          onSelectFile={onSelectFile}
          onSelectDiff={onSelectDiff}
          onToggleAttachPath={onToggleAttachPath}
          onCreateFile={onCreateFile}
          onCreateDirectory={onCreateDirectory}
          onOpenNative={onOpenNative}
          onRevealNative={onRevealNative}
          onRenameFile={onRenameFile}
          onDeleteFile={onDeleteFile}
          onMoveFile={onMoveFile}
          onCopyFile={onCopyFile}
          onDeleteFiles={onDeleteFiles}
          onMoveFiles={onMoveFiles}
          onRestoreDeleted={onRestoreDeleted}
          onDownload={onDownload}
          onUploadFile={onUploadFile}
          fileOperation={fileOperation}
          createError={createError}
          created={created}
        />
      </div>
      {!fill && (
        <PanelResizeHandle
          label="Resize Files sidebar"
          width={resize.width}
          config={FILES_SIDEBAR_WIDTH}
          separatorProps={resize.separatorProps}
        />
      )}
    </aside>
  );
}
