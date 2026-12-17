/**
 * The panels the application fetches separately, in one place.
 *
 * Each entry is its own chunk (the `import()` is literal so the bundler can see
 * it) and each is prefetched while the browser is idle after `hello`, so the
 * common case is a chunk already in memory by the time a reader asks for it.
 * `preloadPanels()` is also what the test setup calls, which keeps the existing
 * suites rendering these panels in the same pass as the interaction.
 */
import { createLazyPanel } from "./lazyPanel";
import { loadKatex } from "../util/lazyKatex";

/** pdf.js, drawio, the document previews and the editor all hang off this one. */
export const fileViewerPanel = createLazyPanel(
  () => import("./FileViewer").then((module) => ({ default: module.FileViewer })),
  { label: "The file viewer" },
);

/** xterm is a third of a megabyte nobody who never opens a terminal should pay for. */
export const terminalPanel = createLazyPanel(
  () => import("./TerminalPanel").then((module) => ({ default: module.TerminalPanel })),
  { label: "The terminal" },
);

export const sessionAnalysisPanel = createLazyPanel(
  () => import("./SessionAnalysis").then((module) => ({ default: module.SessionAnalysisPanel })),
  { label: "Session analysis" },
);

export const securitySettingsPanel = createLazyPanel(
  () => import("./SecuritySettings").then((module) => ({ default: module.SecuritySettings })),
  { label: "The security settings" },
);

export const agentsPanel = createLazyPanel(
  () => import("./AgentsPanel").then((module) => ({ default: module.AgentsPanel })),
  { label: "The agents panel" },
);

export const mcpManagerPanel = createLazyPanel(
  () => import("./MCPManager").then((module) => ({ default: module.MCPManager })),
  { label: "The MCP manager" },
);

export const agentResourceManagerPanel = createLazyPanel(
  () => import("./AgentResourceManager").then((module) => ({ default: module.AgentResourceManager })),
  { label: "The resource manager" },
);

export const creditsPanel = createLazyPanel(
  () => import("./Credits").then((module) => ({ default: module.Credits })),
  { label: "The credits" },
);

export const cliSessionsPanel = createLazyPanel(
  () => import("./CliSessions").then((module) => ({ default: module.CliSessions })),
  { label: "The CLI sessions" },
);

export const gitCommitViewPanel = createLazyPanel(
  () => import("./GitCommitView").then((module) => ({ default: module.GitCommitView })),
  { label: "The commit" },
);

export const gitFileHistoryPanel = createLazyPanel(
  () => import("./GitFileHistory").then((module) => ({ default: module.GitFileHistory })),
  { label: "The file history" },
);

const panels = [
  cliSessionsPanel,
  fileViewerPanel,
  terminalPanel,
  sessionAnalysisPanel,
  securitySettingsPanel,
  agentsPanel,
  mcpManagerPanel,
  agentResourceManagerPanel,
  creditsPanel,
  gitCommitViewPanel,
  gitFileHistoryPanel,
];

/** Fetches every lazy panel; failures are ignored, the panel asks again when opened. */
export function preloadPanels(): Promise<unknown> {
  return Promise.all(panels.map((panel) => panel.preload().catch(() => undefined)));
}

/**
 * Prefetches the panels once the browser has nothing better to do.
 *
 * Called after `hello`: the first paint and the first transcript render come
 * first, and the chunks arrive before the reader opens a file or the terminal.
 * Returns a cancel function for the unmount case (a reconnect, a closed tab).
 */
export function prefetchPanelsWhenIdle(): () => void {
  // KaTeX rides along: a reply with math then renders typeset the first time.
  const prefetch = () => {
    void preloadPanels();
    loadKatex().catch(() => {});
  };
  const idle = (globalThis as { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number })
    .requestIdleCallback;
  if (typeof idle === "function") {
    const handle = idle(prefetch, { timeout: 4_000 });
    const cancel = (globalThis as { cancelIdleCallback?: (handle: number) => void }).cancelIdleCallback;
    return () => cancel?.(handle);
  }
  // Safari has no idle callback: a timer after the first paint is the same intent.
  const timer = setTimeout(prefetch, 1_500);
  return () => clearTimeout(timer);
}
