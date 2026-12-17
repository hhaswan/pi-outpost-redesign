import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ChatItem, TurnUsage } from "@pi-outpost/shared";
import App from "./App";
import { openMore } from "./components/headerTesting";
import { COMPACT_TEXT, EDIT_TEXT, FORK_TEXT, NAVIGATE_TEXT, SWITCH_BUSY_TEXT, SWITCH_TEXT } from "./components/ConfirmDialog";
import { UploadError } from "./uploads";
import { typeInEditor } from "./components/codeEditorTesting";
import { preloadPanels } from "./components/lazyPanels";

// The file viewer, terminal, analysis and managers are fetched as their own chunks
// in the app, which prefetches them while idle after `hello`. Loaded here too, they
// render in the same pass as the interaction that opens them, as they do for a
// reader whose browser already has the chunk.
await preloadPanels();

// Mock useAgent to return a controlled state without WebSocket dependency
const mockUseAgent = vi.fn();
vi.mock("./useAgent", () => ({
  useAgent: (...args: unknown[]) => mockUseAgent(...args),
}));

vi.mock("./components/PdfViewer", () => ({
  default: ({ path, onLoaded }: { path: string; onLoaded?: (path: string) => void }) => (
    <button type="button" onClick={() => onLoaded?.(path)}>
      Confirm PDF render
    </button>
  ),
}));

// Mock useTheme to avoid matchMedia / message listeners
vi.mock("./theme/useTheme", () => ({
  useTheme: () => ({ theme: "dark" as const, toggle: vi.fn(), setTheme: vi.fn() }),
}));

/** The agent state App reads, with only the fields a test cares about overridden. */
function agentState(overrides: Record<string, unknown> = {}) {
  return {
    connected: true,
    workspace: null,
    workspaces: [],
    workspaceLocked: false,
    switching: false,
    switchTarget: null,
    authRequired: false,
    branding: { title: "Test App" },
    sessionId: "sess_1",
    sessionName: null,
    model: "anthropic/claude-opus-5",
    thinkingLevel: "off",
    modelSupportsReasoning: false,
    models: [{ provider: "anthropic", id: "claude-opus-5" }],
    commands: [],
    sessions: null,
    sessionSearch: null,
    tree: null,
    isStreaming: false,
    items: [] as ChatItem[],
    olderHistory: null,
    workPlan: null,
    outcome: null,
    queue: [],
    queuedEditRefused: null,
    errors: [],
    contextUsage: null,
    isCompacting: false,
    dialogQueue: [],
    notifications: [],
    statuses: {},
    widgets: {},
    editorPrefill: null,
    fileTree: {},
    directoryRequests: {},
    openFile: null,
    previewRevision: 0,
    credentials: null,
    fileSearch: null,
    extensionPaths: [],
    configuredExtensionPaths: [],
    userExtensionPaths: [],
    extensionLock: false,
    sandbox: null,
    userSkillPaths: [],
    serverBrowse: null,
    settingsApply: null,
    versions: null,
    gitAvailable: false,
    gitStatus: null,
    gitNotice: null,
    gitDiff: null,
    gitLog: null,
    gitShow: null,
    gitFileHistory: null,
    gitFileDiff: null,
    ...overrides,
  };
}

/** Every callback App destructures from useAgent, each a spy. */
function agentApi(state: ReturnType<typeof agentState>) {
  return {
    state,
    authToken: null,
    submitToken: vi.fn(),
    submitPairingCode: vi.fn(),
    session: null,
    signInNotice: { urlTokenIgnored: false, pairingError: null },
    signOut: vi.fn(),
    rotateToken: vi.fn(),
    createPairingCode: vi.fn(),
    prompt: vi.fn(),
    manageSubagents: vi.fn(),
    abort: vi.fn(),
    cancelPendingPrompt: vi.fn(),
    setModel: vi.fn(),
    setThinking: vi.fn(),
    newSession: vi.fn(),
    switchSession: vi.fn(),
    deleteSession: vi.fn(),
    listSessions: vi.fn(),
    renameSession: vi.fn(),
    searchSessions: vi.fn(),
    clearSessionSearch: vi.fn(),
    listTree: vi.fn(),
    navigateTree: vi.fn(),
    forkSession: vi.fn(),
    editPrompt: vi.fn(),
    editQueuedPrompt: vi.fn(),
    removeQueuedPrompt: vi.fn(),
    sendQueueNow: vi.fn(),
    prefillComposer: vi.fn(),
    compact: vi.fn(),
    loadOlderItems: vi.fn(),
    fetchOlderItems: vi.fn(),
    respondToDialog: vi.fn(),
    dismissNotification: vi.fn(),
    listDirectory: vi.fn(),
    setFilesPanelOpen: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
    uploadFile: vi.fn(async (name: string) => `uploads/${name}`),
    closeFilePreview: vi.fn(),
    searchFiles: vi.fn(),
    clearFileSearch: vi.fn(),
    fetchGitDiff: vi.fn(),
    clearGitDiff: vi.fn(),
    fetchGitLog: vi.fn(),
    fetchGitShow: vi.fn(),
    clearGitShow: vi.fn(),
    fetchGitFileHistory: vi.fn(),
    closeGitFileHistory: vi.fn(),
    fetchGitFileDiff: vi.fn(),
    clearGitFileDiff: vi.fn(),
    setCredential: vi.fn(),
    declareProvider: vi.fn(),
    updateConfig: vi.fn(),
    browseServerDirectory: vi.fn(),
    switchWorkspace: vi.fn(),
    openProject: vi.fn(),
    openRecent: vi.fn(),
    startChat: vi.fn(),
    closeProject: vi.fn(),
    openSideSession: vi.fn(),
    setOutcomeActive: vi.fn(),
    refreshOutcome: vi.fn(),
    closeServerBrowser: vi.fn(),
    openTerminal: vi.fn(),
    sendTerminalInput: vi.fn(),
    getTerminalCwd: vi.fn(),
    resizeTerminal: vi.fn(),
    closeTerminal: vi.fn(),
    subscribeTerminal: vi.fn(() => () => {}),
  };
}

beforeEach(() => {
  mockUseAgent.mockReset();
});

// openlore: spec=multi-project-workspaces
describe("new tab start screen", () => {
  const project = { root: "/srv/alpha", id: "/srv/alpha", name: "alpha", activity: "idle" as const };
  it("hides the connected project's conversation and the composer until a choice is made", () => {
    const api = agentApi(agentState({ startScreen: true, recentSessions: [], workspace: project, workspaces: [project], items: [{ kind: "user", text: "Old default conversation" }] as ChatItem[] }));
    mockUseAgent.mockReturnValue(api);
    render(<App />);
    expect(screen.getByTestId("start-screen")).toBeTruthy();
    expect(screen.queryByText("Old default conversation")).toBeNull();
    expect(document.querySelector("footer")?.hidden).toBe(true);
    fireEvent.click(screen.getByTestId("start-project-chip"));
    expect(api.startChat).toHaveBeenCalledWith("/srv/alpha");
    fireEvent.click(screen.getByTestId("start-open-project"));
    expect(screen.getByText("Choose a project directory")).toBeTruthy();
  });

  it("renders nothing to choose before the server has said hello", () => {
    mockUseAgent.mockReturnValue(agentApi(agentState({ startScreen: true, recentSessions: null })));
    render(<App />);
    expect(screen.queryByTestId("start-screen")).toBeNull();
    expect(document.querySelector("footer")?.hidden).toBe(true);
  });
});

describe("Workspace Outcome", () => {
  const workPlan = {
    version: 1 as const,
    id: "p",
    title: "Outcome plan",
    updatedAt: "2026-09-01T00:00:00Z",
    tasks: [{ id: "task", title: "Review task", status: "needs_review" as const, dependsOn: [], resources: [], evidence: [] }],
  };
  const outcome = {
    status: "loaded" as const,
    requestId: "r",
    workspaceRoot: null,
    sessionId: "sess_1",
    outcome: {
      workspaceRoot: "/work",
      sessionId: "sess_1",
      sections: [
        { id: "work-plan", title: "Work Plan", order: 10, availability: "available" as const, entries: [
          { id: "task", source: "Work Plan", title: "Review task", status: "needs_review" as const, target: { kind: "work-plan-task" as const, taskId: "task" } },
        ] },
        { id: "verification", title: "Verification", order: 20, availability: "empty" as const, summary: "Verification not recorded.", entries: [] },
        { id: "changed-files", title: "Changed files", order: 30, availability: "available" as const, entries: [
          { id: "file", source: "Git working tree", title: "src/app.ts", status: "modified" as const, target: { kind: "workspace-diff" as const, path: "src/app.ts" } },
        ] },
      ],
    },
  };

  it("opens the always-available drawer and switches from it to the requested Work Plan task", () => {
    const api = agentApi(agentState({ workPlan, outcome }));
    mockUseAgent.mockReturnValue(api);
    render(<App />);
    fireEvent.click(within(openMore()).getByRole("button", { name: "Outcome" }));
    expect(screen.getByRole("complementary", { name: "Workspace Outcome" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Review task/ }));
    expect(screen.queryByRole("complementary", { name: "Workspace Outcome" })).toBeNull();
    expect(screen.getByRole("treeitem", { name: /Review task/ })).toHaveAttribute("aria-selected", "true");
  });

  it("routes changed files through the existing diff-opening path", () => {
    const api = agentApi(agentState({ workPlan, outcome }));
    mockUseAgent.mockReturnValue(api);
    render(<App />);
    fireEvent.click(within(openMore()).getByRole("button", { name: "Outcome" }));
    fireEvent.click(screen.getByRole("button", { name: /src\/app.ts/ }));
    expect(api.readFile).toHaveBeenCalledWith("src/app.ts");
  });
});

describe("Work Plan across viewport classes", () => {
  const workPlan = {
    version: 1 as const,
    id: "p",
    title: "Viewport plan",
    updatedAt: "2026-09-01T00:00:00Z",
    tasks: [{ id: "task", title: "Viewport task", status: "todo" as const, dependsOn: [], resources: [], evidence: [] }],
  };
  function stubWidth(initial: number) {
    let width = initial;
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
      get matches() {
        if (query === "(max-width: 767px)") return width <= 767;
        if (query === "(max-width: 1023px)") return width <= 1023;
        return false;
      },
      media: query,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    })));
    return (next: number) => { width = next; act(() => { for (const listener of [...listeners]) listener(); }); };
  }
  afterEach(() => vi.unstubAllGlobals());

  it("starts open on a desktop and closed on a phone", () => {
    stubWidth(1280);
    mockUseAgent.mockReturnValue(agentApi(agentState({ workPlan })));
    const desktop = render(<App />);
    expect(screen.getByRole("complementary", { name: "Work Plan" })).toBeInTheDocument();
    desktop.unmount();

    stubWidth(390);
    render(<App />);
    expect(screen.queryByRole("complementary", { name: "Work Plan" })).toBeNull();
    // On a phone the plan lives in the bottom navigation, not in a floating chip.
    expect(screen.queryByRole("button", { name: "Open Work Plan" })).toBeNull();
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(within(nav).getByRole("button", { name: /Plan/ })).toHaveTextContent("0/1");
  });

  it("keeps the selected task when the drawer is closed and reopened", () => {
    stubWidth(1280);
    mockUseAgent.mockReturnValue(agentApi(agentState({ workPlan })));
    render(<App />);
    fireEvent.click(screen.getByRole("treeitem", { name: /Viewport task/ }));
    expect(screen.getByRole("treeitem", { name: /Viewport task/ })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("button", { name: "Close Work Plan" }));
    expect(screen.queryByRole("complementary", { name: "Work Plan" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open Work Plan" }));
    expect(screen.getByRole("treeitem", { name: /Viewport task/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Task details" })).toHaveTextContent("Viewport task");
  });

  it("closes the phone overlay when the window narrows, and restores the desktop state when it widens", () => {
    const resize = stubWidth(390);
    mockUseAgent.mockReturnValue(agentApi(agentState({ workPlan })));
    render(<App />);
    fireEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Plan/ }));
    expect(screen.getByRole("complementary", { name: "Work Plan" })).toBeInTheDocument();

    resize(1280);
    // The desktop keeps its own open state, which was never closed.
    expect(screen.getByRole("complementary", { name: "Work Plan" })).toBeInTheDocument();

    resize(390);
    expect(screen.queryByRole("complementary", { name: "Work Plan" })).toBeNull();
  });
});

describe("Phone shell", () => {
  const workPlan = {
    version: 1 as const,
    id: "p",
    title: "Shell plan",
    updatedAt: "2026-09-01T00:00:00Z",
    tasks: [
      { id: "a", title: "First", status: "done" as const, dependsOn: [], resources: [], evidence: [] },
      { id: "b", title: "Second", status: "todo" as const, dependsOn: [], resources: [], evidence: [] },
    ],
  };
  function stubWidth(initial: number) {
    let width = initial;
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
      get matches() {
        if (query === "(max-width: 767px)") return width <= 767;
        if (query === "(max-width: 1023px)") return width <= 1023;
        return false;
      },
      media: query,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
      // The terminal's xterm still uses the legacy pair
      addListener: () => {},
      removeListener: () => {},
    })));
    return (next: number) => { width = next; act(() => { for (const listener of [...listeners]) listener(); }); };
  }
  afterEach(() => vi.unstubAllGlobals());
  const nav = () => screen.getByRole("navigation", { name: "Primary" });
  const navButton = (name: RegExp) => within(nav()).getByRole("button", { name });

  it("keeps the desktop header row and shows no bottom navigation at 1280", () => {
    stubWidth(1280);
    mockUseAgent.mockReturnValue(agentApi(agentState({ workPlan, terminal: { enabled: true } })));
    render(<App />);
    expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
    expect(screen.queryByTestId("compact-header")).toBeNull();
    expect(screen.getByRole("button", { name: "◨ files" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "sessions" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More controls" })).toBeInTheDocument();
    const more = openMore();
    expect(within(more).getByRole("button", { name: "Terminal sessions" })).toBeInTheDocument();
    expect(within(more).getByRole("button", { name: /terminal$/ })).toBeInTheDocument();
  });

  it("renders a one-row header with the session title and the secondary controls in the overflow sheet", () => {
    stubWidth(390);
    mockUseAgent.mockReturnValue(agentApi(agentState({ sessionName: "Fix the login bug", items: [{ kind: "user", text: "hi" }] })));
    render(<App />);
    const header = screen.getByTestId("compact-header");
    expect(header).toHaveTextContent("Fix the login bug");
    // The wide bar's controls are not in the row itself
    expect(within(header).queryByRole("button", { name: "sessions" })).toBeNull();
    expect(within(header).queryByRole("button", { name: /files/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Terminal sessions" })).toBeNull();

    fireEvent.click(within(header).getByRole("button", { name: "More controls" }));
    const sheet = screen.getByRole("dialog", { name: "Controls" });
    for (const name of [/^Filter/, "Export the conversation as HTML", /^Theme/, /^Outcome/, "+ new", /tree/i, "Terminal sessions"]) {
      expect(within(sheet).getAllByRole("button", { name }).length).toBeGreaterThan(0);
    }
  });

  it("closes the overflow sheet when one of its controls opens something over the conversation", () => {
    stubWidth(390);
    const api = agentApi(agentState());
    mockUseAgent.mockReturnValue(api);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "More controls" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Controls" })).getByRole("button", { name: "+ new" }));
    expect(api.newSession).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Controls" })).toBeNull();
  });

  it("offers Chat, Files, Sessions, Plan with progress, and Terminal only when enabled", () => {
    stubWidth(390);
    mockUseAgent.mockReturnValue(agentApi(agentState({ workPlan })));
    const first = render(<App />);
    expect(within(nav()).getAllByRole("button").map((button) => button.textContent)).toEqual(["Chat", "Files", "Sessions", "1/2Plan"]);
    expect(navButton(/Chat/)).toHaveAttribute("aria-current", "page");
    first.unmount();

    mockUseAgent.mockReturnValue(agentApi(agentState({ terminal: { enabled: true } })));
    render(<App />);
    expect(navButton(/Terminal/)).toBeInTheDocument();
    // No plan in this session: Plan is there but cannot be chosen
    expect(navButton(/Plan/)).toBeDisabled();
  });

  it("opens Files as a sheet, pushes the file viewer over it, and back returns to the tree", () => {
    stubWidth(390);
    const api = agentApi(agentState({ fileTree: { "": [{ name: "notes.md", type: "file" }] } }));
    mockUseAgent.mockReturnValue(api);
    const view = render(<App />);
    fireEvent.click(navButton(/Files/));
    expect(navButton(/Files/)).toHaveAttribute("aria-current", "page");
    const files = screen.getByTestId("phone-files-sheet");
    expect(within(files).getByRole("complementary", { name: "Files" })).toBeInTheDocument();

    // The file opens: the viewer is pushed as a second sheet, with back to the tree
    const opened = agentApi(agentState({
      fileTree: { "": [{ name: "notes.md", type: "file" }] },
      openFile: { status: "loaded", path: "notes.md", content: "x", size: 1, mtimeMs: 1 },
    }));
    mockUseAgent.mockReturnValue(opened);
    view.rerender(<App />);
    const viewer = screen.getByTestId("phone-viewer-sheet");
    expect(within(viewer).getByRole("heading", { name: "notes.md" })).toBeInTheDocument();
    fireEvent.click(within(viewer).getByRole("button", { name: "Back to files" }));
    expect(opened.closeFilePreview).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("phone-files-sheet")).toBeInTheDocument();

    fireEvent.click(within(screen.getByTestId("phone-files-sheet")).getByRole("button", { name: "Close" }));
    expect(screen.queryByTestId("phone-files-sheet")).toBeNull();
    expect(navButton(/Chat/)).toHaveAttribute("aria-current", "page");
  });

  it("lists sessions in a sheet and closes it when a session is chosen", () => {
    stubWidth(390);
    const sessions = [
      { id: "sess_1", path: "/s/1.jsonl", name: "Current", modified: "2026-09-01T00:00:00Z", messageCount: 2 },
      { id: "sess_2", path: "/s/2.jsonl", name: "Older one", modified: "2026-08-01T00:00:00Z", messageCount: 4 },
    ];
    const api = agentApi(agentState({ sessions }));
    mockUseAgent.mockReturnValue(api);
    render(<App />);
    fireEvent.click(navButton(/Sessions/));
    expect(api.listSessions).toHaveBeenCalledTimes(1);
    const sheet = screen.getByTestId("phone-sessions-sheet");
    fireEvent.click(within(sheet).getByRole("button", { name: /Older one/ }));
    expect(api.switchSession).toHaveBeenCalledWith("/s/2.jsonl");
    expect(screen.queryByTestId("phone-sessions-sheet")).toBeNull();
  });

  it("opens the terminal full screen and choosing it again returns to the chat", () => {
    stubWidth(390);
    mockUseAgent.mockReturnValue(agentApi(agentState({ terminal: { enabled: true } })));
    render(<App />);
    fireEvent.click(navButton(/Terminal/));
    const terminal = screen.getByTestId("terminal-sheet");
    expect(terminal).toHaveClass("fixed", "inset-0");
    expect(terminal.getAttribute("style") ?? "").not.toMatch(/vh/);
    fireEvent.click(within(terminal).getByRole("button", { name: "Close Terminal" }));
    expect(terminal).toHaveClass("hidden");
    expect(navButton(/Chat/)).toHaveAttribute("aria-current", "page");
  });

  it("opens the Work Plan in a sheet with one touch-sized close, and Escape closes it", () => {
    stubWidth(390);
    mockUseAgent.mockReturnValue(agentApi(agentState({ workPlan })));
    render(<App />);
    fireEvent.click(navButton(/Plan/));
    const sheet = screen.getByTestId("phone-plan-sheet");
    expect(within(sheet).getByRole("dialog")).toHaveAttribute("aria-modal", "true");
    expect(within(sheet).getByRole("complementary", { name: "Work Plan" })).toBeInTheDocument();
    // The sheet's bar closes it; the drawer's own small close is not drawn as well.
    const closes = within(sheet).getAllByRole("button", { name: "Close Work Plan" });
    expect(closes).toHaveLength(1);
    expect(closes[0]).toHaveClass("h-11", "w-11");
    expect(navButton(/Plan/)).toHaveAttribute("aria-current", "page");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("phone-plan-sheet")).toBeNull();
    expect(navButton(/Chat/)).toHaveAttribute("aria-current", "page");
  });

  it("traps focus in the terminal sheet, leaves Escape to the shell, and returns focus on close", async () => {
    stubWidth(390);
    mockUseAgent.mockReturnValue(agentApi(agentState({ terminal: { enabled: true } })));
    render(<App />);
    const opener = navButton(/Terminal/);
    opener.focus();
    fireEvent.click(opener);
    const terminal = screen.getByTestId("terminal-sheet");
    await waitFor(() => expect(terminal.contains(document.activeElement)).toBe(true));
    // Escape belongs to whatever runs in the shell: the sheet stays open and mounted.
    fireEvent.keyDown(document.activeElement ?? terminal, { key: "Escape" });
    expect(terminal).not.toHaveClass("hidden");
    // Tab from the sheet itself enters its first control; Shift+Tab from there wraps
    // to its last one, never out of the sheet.
    terminal.focus();
    fireEvent.keyDown(terminal, { key: "Tab" });
    const first = document.activeElement as HTMLElement;
    expect(first).not.toBe(terminal);
    expect(terminal.contains(first)).toBe(true);
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(document.activeElement).not.toBe(first);
    expect(terminal.contains(document.activeElement)).toBe(true);
    const close = within(terminal).getByRole("button", { name: "Close Terminal" });
    fireEvent.click(close);
    expect(terminal).toHaveClass("hidden");
    expect(screen.getByTestId("terminal-sheet")).toBe(terminal);
    expect(document.activeElement).toBe(opener);
  });

  it("overlays the file sidebar as a drawer on a tablet, closed by its backdrop or Escape", () => {
    const resize = stubWidth(900);
    mockUseAgent.mockReturnValue(agentApi(agentState({})));
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "◨ files" }));
    const drawer = screen.getByTestId("tablet-sidebar-drawer");
    expect(drawer).toHaveClass("absolute", "inset-0");
    expect(drawer.lastElementChild).toContainElement(screen.getByRole("complementary", { name: "Files" }));
    // The backdrop closes it.
    fireEvent.click(drawer.firstElementChild as HTMLElement);
    expect(drawer).toHaveClass("hidden");
    fireEvent.click(screen.getByRole("button", { name: "◨ files" }));
    expect(drawer).toHaveClass("absolute");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(drawer).toHaveClass("hidden");
    // A desktop pushes the chat as before: no drawer, no backdrop.
    resize(1280);
    expect(screen.queryByTestId("tablet-sidebar-drawer")).toBeNull();
  });

  it("switches surfaces one at a time and leaves no phone sheet behind at a desktop width", () => {
    const resize = stubWidth(390);
    mockUseAgent.mockReturnValue(agentApi(agentState({ workPlan })));
    render(<App />);
    fireEvent.click(navButton(/Plan/));
    expect(screen.getByRole("complementary", { name: "Work Plan" })).toBeInTheDocument();
    fireEvent.click(navButton(/Sessions/));
    expect(screen.getByTestId("phone-sessions-sheet")).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "Work Plan" })).toBeNull();

    resize(1280);
    expect(screen.queryByTestId("phone-sessions-sheet")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
    resize(390);
    expect(screen.queryByTestId("phone-sessions-sheet")).toBeNull();
    expect(navButton(/Chat/)).toHaveAttribute("aria-current", "page");
  });
});

// ---------------------------------------------------------------------------
// TokenGate path — authRequired: true
// ---------------------------------------------------------------------------
// openlore: spec=independent-tab-conversations
describe("NewChatAsksFirst", () => {
  const project = { root: "/srv/alpha", id: "/srv/alpha", name: "alpha", activity: "idle" as const };
  const conversation = [{ kind: "user", text: "keep me" }] as ChatItem[];
  const plusNew = () => screen.getByRole("button", { name: "+ new" });
  const confirm = () => screen.queryByRole("alertdialog", { name: "New chat" });
  function stubWidth(width: number) {
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
      matches: (query === "(max-width: 767px)" && width <= 767) || (query === "(max-width: 1023px)" && width <= 1023),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    })));
  }
  afterEach(() => vi.unstubAllGlobals());

  it("asks before leaving a conversation, and Cancel, Escape or the backdrop change nothing", () => {
    stubWidth(1280);
    const api = agentApi(agentState({ workspace: project, workspaces: [project], items: conversation }));
    mockUseAgent.mockReturnValue(api);
    render(<App />);
    fireEvent.click(plusNew());
    expect(confirm()).toHaveTextContent("Start a new chat? The current conversation stays in Sessions.");
    expect(within(confirm()!).getByRole("button", { name: "Cancel" })).toHaveFocus();
    fireEvent.click(within(confirm()!).getByRole("button", { name: "Cancel" }));
    expect(confirm()).toBeNull();
    fireEvent.click(plusNew());
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(confirm()).toBeNull();
    fireEvent.click(plusNew());
    // The second click of a double click lands on the backdrop: the question stays.
    fireEvent.click(screen.getByTestId("confirm-dialog"));
    expect(confirm()).not.toBeNull();
    // A moment later the backdrop cancels.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.advanceTimersByTime(600);
    fireEvent.click(screen.getByTestId("confirm-dialog"));
    vi.useRealTimers();
    expect(confirm()).toBeNull();
    expect(api.newSession).not.toHaveBeenCalled();
    expect(screen.getByText("keep me")).toBeInTheDocument();
  });

  it("starts one new chat on confirm, however fast the presses", () => {
    stubWidth(1280);
    const api = agentApi(agentState({ workspace: project, workspaces: [project], items: conversation }));
    mockUseAgent.mockReturnValue(api);
    render(<App />);
    fireEvent.click(plusNew());
    const start = within(confirm()!).getByRole("button", { name: "Start new chat" });
    fireEvent.click(start);
    fireEvent.click(start);
    expect(confirm()).toBeNull();
    fireEvent.click(plusNew());
    fireEvent.click(within(confirm()!).getByRole("button", { name: "Start new chat" }));
    expect(api.newSession).toHaveBeenCalledTimes(1);
  });

  it("skips the question when the conversation is empty", () => {
    stubWidth(1280);
    const api = agentApi(agentState({ workspace: project, workspaces: [project] }));
    mockUseAgent.mockReturnValue(api);
    render(<App />);
    fireEvent.click(plusNew());
    fireEvent.click(plusNew());
    expect(confirm()).toBeNull();
    expect(api.newSession).toHaveBeenCalledTimes(1);
  });

  it("says the agent keeps working when it is busy, on the phone sheet too", () => {
    stubWidth(390);
    const working = { ...project, activity: "working" as const };
    const api = agentApi(agentState({ workspace: working, workspaces: [working], items: conversation, isStreaming: true }));
    mockUseAgent.mockReturnValue(api);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "More controls" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Controls" })).getByRole("button", { name: "+ new" }));
    expect(screen.queryByRole("dialog", { name: "Controls" })).toBeNull();
    expect(confirm()).toHaveTextContent("The agent is still working. It keeps running in its own session; this tab starts a new chat.");
    fireEvent.click(within(confirm()!).getByRole("button", { name: "Start new chat" }));
    expect(api.newSession).toHaveBeenCalledTimes(1);
  });

  it("closes the question when the tab moves to another conversation before answering", () => {
    stubWidth(1280);
    const api = agentApi(agentState({ workspace: project, workspaces: [project], items: conversation }));
    mockUseAgent.mockReturnValue(api);
    const view = render(<App />);
    fireEvent.click(plusNew());
    expect(confirm()).not.toBeNull();
    const beta = { root: "/srv/beta", id: "/srv/beta", name: "beta", activity: "idle" as const };
    mockUseAgent.mockReturnValue(agentApi(agentState({ workspace: beta, workspaces: [project, beta], items: conversation, sessionId: "sess_2" })));
    view.rerender(<App />);
    expect(confirm()).toBeNull();
    expect(api.newSession).not.toHaveBeenCalled();
  });
});

// openlore: spec=independent-tab-conversations
describe("ConversationChangesAskFirst", () => {
  const project = { root: "/srv/alpha", id: "/srv/alpha", name: "alpha", activity: "idle" as const };
  const conversation = [
    { kind: "user", text: "first ask", entryId: "e1" },
    { kind: "assistant", blocks: [{ type: "text", text: "first answer" }] },
  ] as ChatItem[];
  const sessions = [
    { path: "/s/current.jsonl", id: "sess_1", firstMessage: "first ask", modified: "2026-08-01T10:00:00.000Z", messageCount: 2 },
    { path: "/s/other.jsonl", id: "sess_9", name: "Other talk", firstMessage: "other", modified: "2026-08-01T09:00:00.000Z", messageCount: 4 },
  ];
  const dialog = (name: string) => screen.queryByRole("alertdialog", { name });
  function stubWidth(width: number) {
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
      matches: (query === "(max-width: 767px)" && width <= 767) || (query === "(max-width: 1023px)" && width <= 1023),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    })));
  }
  afterEach(() => vi.unstubAllGlobals());
  const mountWith = (overrides: Record<string, unknown> = {}) => {
    const api = agentApi(agentState({ workspace: project, workspaces: [project], items: conversation, sessions, tree: [{ entryId: "e1", text: "first ask", onPath: true, children: [] }], ...overrides }));
    mockUseAgent.mockReturnValue(api);
    render(<App />);
    return api;
  };

  // openlore: scenario=SwitchingConversationAsksFirst spec=independent-tab-conversations
  it("SwitchingConversationAsksFirst: asks before opening another conversation, says the agent keeps working, and opens it once", () => {
    stubWidth(1280);
    const api = mountWith();
    fireEvent.click(screen.getByRole("button", { name: "sessions" }));
    fireEvent.click(screen.getByText("Other talk"));
    expect(dialog("Open conversation")).toHaveTextContent(SWITCH_TEXT);
    expect(dialog("Open conversation")).not.toHaveTextContent(SWITCH_BUSY_TEXT);
    fireEvent.click(within(dialog("Open conversation")!).getByRole("button", { name: "Cancel" }));
    expect(api.switchSession).not.toHaveBeenCalled();
    // The conversation already shown is reopened without a question.
    fireEvent.click(screen.getByRole("button", { name: "sessions" }));
    fireEvent.click(screen.getByText("first ask", { selector: "span" }));
    expect(dialog("Open conversation")).toBeNull();
    expect(api.switchSession).toHaveBeenCalledWith("/s/current.jsonl");
  });

  it("SwitchingConversationAsksFirst: busy line, double-clicked confirm opens once, from the phone sheet too", () => {
    stubWidth(390);
    const working = { ...project, activity: "working" as const };
    const api = mountWith({ workspace: working, workspaces: [working], isStreaming: true });
    fireEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Sessions/ }));
    fireEvent.click(within(screen.getByTestId("phone-sessions-sheet")).getByText("Other talk"));
    expect(dialog("Open conversation")).toHaveTextContent(`${SWITCH_TEXT} ${SWITCH_BUSY_TEXT}`);
    const open = within(dialog("Open conversation")!).getByRole("button", { name: "Open" });
    expect(open.className).toContain("min-h-11");
    fireEvent.click(open);
    fireEvent.click(open);
    expect(api.switchSession).toHaveBeenCalledTimes(1);
    expect(api.switchSession).toHaveBeenCalledWith("/s/other.jsonl");
  });

  // openlore: scenario=ForkAndTreeNavigationAskFirst spec=independent-tab-conversations
  it("ForkAndTreeNavigationAskFirst: fork and go back each ask, Escape and the backdrop cancel", () => {
    stubWidth(1280);
    const api = mountWith();
    fireEvent.click(within(openMore()).getByRole("button", { name: "tree" }));
    fireEvent.click(screen.getByRole("button", { name: /fork/ }));
    expect(screen.queryByRole("dialog", { name: "Controls" })).toBeNull();
    expect(dialog("Fork conversation")).toHaveTextContent(FORK_TEXT);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(dialog("Fork conversation")).toBeNull();
    expect(api.forkSession).not.toHaveBeenCalled();
    fireEvent.click(within(openMore()).getByRole("button", { name: "tree" }));
    fireEvent.click(screen.getByRole("button", { name: /fork/ }));
    fireEvent.click(within(dialog("Fork conversation")!).getByRole("button", { name: "Fork" }));
    expect(api.forkSession).toHaveBeenCalledExactlyOnceWith("e1");

    fireEvent.click(within(openMore()).getByRole("button", { name: "tree" }));
    fireEvent.click(screen.getByText("first ask", { selector: "button span" }));
    expect(dialog("Go back")).toHaveTextContent(NAVIGATE_TEXT);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.advanceTimersByTime(600);
    fireEvent.click(screen.getByTestId("confirm-dialog"));
    vi.useRealTimers();
    expect(dialog("Go back")).toBeNull();
    expect(api.navigateTree).not.toHaveBeenCalled();
  });

  // openlore: scenario=EditingAPromptAsksFirst spec=independent-tab-conversations
  it("EditingAPromptAsksFirst: Cancel keeps the draft open; Resend sends once", () => {
    stubWidth(1280);
    const api = mountWith();
    fireEvent.click(screen.getByRole("button", { name: "Edit this prompt" }));
    const draft = screen.getByRole("textbox", { name: "Edit prompt" });
    fireEvent.change(draft, { target: { value: "first ask, better" } });
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    expect(dialog("Resend prompt")).toHaveTextContent(EDIT_TEXT);
    fireEvent.click(within(dialog("Resend prompt")!).getByRole("button", { name: "Cancel" }));
    expect(api.editPrompt).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Edit prompt" })).toHaveValue("first ask, better");
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    fireEvent.click(within(dialog("Resend prompt")!).getByRole("button", { name: "Resend" }));
    expect(api.editPrompt).toHaveBeenCalledExactlyOnceWith("e1", "first ask, better", undefined);
    // Another action right after is not taken for a double click of the first.
    fireEvent.click(within(openMore()).getByRole("button", { name: "tree" }));
    fireEvent.click(screen.getByRole("button", { name: /fork/ }));
    fireEvent.click(within(dialog("Fork conversation")!).getByRole("button", { name: "Fork" }));
    expect(api.forkSession).toHaveBeenCalledExactlyOnceWith("e1");
  });

  it("offers no edit while the agent works", () => {
    stubWidth(1280);
    mountWith({ isStreaming: true });
    expect(screen.queryByRole("button", { name: "Edit this prompt" })).toBeNull();
  });

  // openlore: scenario=CompactingAsksFirst spec=independent-tab-conversations
  it("CompactingAsksFirst: the context control asks before compacting", () => {
    stubWidth(1280);
    const api = mountWith({ contextUsage: { tokens: 45_000, contextWindow: 200_000, percent: 22.5 } });
    fireEvent.click(screen.getByTitle(/click to compact/));
    expect(dialog("Compact conversation")).toHaveTextContent(COMPACT_TEXT);
    fireEvent.click(within(dialog("Compact conversation")!).getByRole("button", { name: "Cancel" }));
    expect(api.compact).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTitle(/click to compact/));
    fireEvent.click(within(dialog("Compact conversation")!).getByRole("button", { name: "Compact" }));
    expect(api.compact).toHaveBeenCalledTimes(1);
  });
});

describe("App — authRequired", () => {
  beforeEach(() => {
    mockUseAgent.mockReturnValue(agentApi(agentState({ connected: false, authRequired: true, sessionId: "" })));
  });

  it("renders the sign-in screen when auth is required", () => {
    render(<App />);
    expect(screen.getByLabelText("Access token")).toBeInTheDocument();
    expect(screen.getByLabelText("Pairing code")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Onboarding path — credentials without a usable model
// ---------------------------------------------------------------------------
describe("App — onboarding", () => {
  beforeEach(() => {
    mockUseAgent.mockReturnValue(
      agentApi(
        agentState({
          branding: { title: "Pi" },
          model: "",
          models: [],
          credentials: { usableModel: false, hasProvider: true, hasKey: false, providers: [] },
        }),
      ),
    );
  });

  it("renders the onboarding screen when no usable model", () => {
    render(<App />);
    // Should not render the main chat
    expect(screen.queryByPlaceholderText(/message/i)).toBeNull();
  });
});

function workspace(root: string) {
  return { root, name: root.split("/").at(-1)!, activity: "idle" as const, needsAttention: false };
}

// openlore: scenario=TheUnsentDraftIsRestored spec=multi-project-workspaces
describe("TheUnsentDraftIsRestored", () => {
  it("restores a project's draft after a round trip through another project", () => {
    const alpha = workspace("/srv/alpha");
    const beta = workspace("/srv/beta");
    let api = agentApi(agentState({ workspace: alpha, workspaces: [alpha, beta] }));
    mockUseAgent.mockImplementation(() => api);
    const view = render(<App />);

    fireEvent.change(screen.getByPlaceholderText(/message/i), { target: { value: "alpha draft" } });
    api = agentApi(agentState({ workspace: beta, workspaces: [alpha, beta] }));
    view.rerender(<App />);
    fireEvent.change(screen.getByPlaceholderText(/message/i), { target: { value: "beta draft" } });
    api = agentApi(agentState({ workspace: alpha, workspaces: [alpha, beta] }));
    view.rerender(<App />);

    expect(screen.getByPlaceholderText(/message/i)).toHaveValue("alpha draft");
  });
});

// openlore: scenario=DraftsDoNotFollowTheClient spec=multi-project-workspaces
describe("DraftsDoNotFollowTheClient", () => {
  it("shows an empty composer when a project with no draft is selected", () => {
    const alpha = workspace("/srv/alpha");
    const beta = workspace("/srv/beta");
    let api = agentApi(agentState({ workspace: alpha, workspaces: [alpha, beta] }));
    mockUseAgent.mockImplementation(() => api);
    const view = render(<App />);
    fireEvent.change(screen.getByPlaceholderText(/message/i), { target: { value: "alpha only" } });

    api = agentApi(agentState({ workspace: beta, workspaces: [alpha, beta] }));
    view.rerender(<App />);

    expect(screen.getByPlaceholderText(/message/i)).toHaveValue("");
  });
});

// ---------------------------------------------------------------------------
// Session analysis — the conversation side of the panel: anchors and jumps.
// The panel's own content is covered in components/SessionAnalysis.test.tsx;
// what matters here is that the two agree about where an item lives.
// ---------------------------------------------------------------------------
describe("App — session analysis", () => {
  const usage = (cost?: number): TurnUsage => ({
    input: 1000,
    output: 200,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: 1200,
    ...(cost === undefined ? {} : { cost }),
  });

  const items: ChatItem[] = [
    { kind: "user", text: "read the config" },
    // A turn that only called tools: nothing to show, but it is a turn and it
    // carries usage, so the analysis can point at it.
    { kind: "assistant", blocks: [], usage: usage(0.01) },
    { kind: "tool", toolCallId: "call-1", toolName: "read", args: { path: "a.ts" }, output: "contents" },
    { kind: "assistant", blocks: [{ type: "text", text: "done" }], usage: usage(0.02) },
  ];

  function renderApp(hideTools = false) {
    localStorage.setItem("pi-outpost:hide-tools", hideTools ? "1" : "0");
    mockUseAgent.mockReturnValue(agentApi(agentState({ items })));
    return render(<App />);
  }

  function anchor(index: number) {
    return document.querySelector<HTMLElement>(`[data-item-index="${index}"]`);
  }

  function openAnalysis() {
    fireEvent.click(screen.getByTitle(/turns? ·/));
  }

  beforeEach(() => {
    // jsdom has no layout, so scrollIntoView is not implemented.
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("anchors every item the analysis can point at, including tool-only turns", () => {
    renderApp();
    expect(anchor(0)).not.toBeNull(); // user message
    expect(anchor(1)).not.toBeNull(); // tool-only assistant turn: nothing rendered, still anchored
    expect(anchor(2)).not.toBeNull(); // tool card
    expect(anchor(3)).not.toBeNull(); // assistant message
  });

  it("opens and closes the analysis from the usage figure", () => {
    renderApp();
    expect(screen.queryByRole("complementary", { name: "Session analysis" })).toBeNull();

    openAnalysis();
    expect(screen.getByRole("complementary", { name: "Session analysis" })).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Close session analysis"));
    expect(screen.queryByRole("complementary", { name: "Session analysis" })).toBeNull();
  });

  it("scrolls to the turn behind a chart point and marks it", () => {
    renderApp();
    openAnalysis();
    fireEvent.click(screen.getAllByRole("button", { name: /^Turn 2:/ })[0]);

    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(anchor(3)?.className).toContain("ring-2");
    expect(anchor(0)?.className).not.toContain("ring-2");
  });

  it("scrolls to a turn that shows nothing without marking a neighbour instead", () => {
    // A tool-only turn has no card of its own; its anchor carries no mark, and
    // marking the message next to it would point at the wrong turn.
    renderApp();
    openAnalysis();
    fireEvent.click(screen.getAllByRole("button", { name: /^Turn 1:/ })[0]);

    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(anchor(3)?.className).not.toContain("ring-2");
    expect(anchor(0)?.className).not.toContain("ring-2");
  });

  it("reveals a hidden tool call before scrolling to it", () => {
    renderApp(true);
    expect(anchor(2)).toBeNull(); // tool cards filtered out of the conversation

    openAnalysis();
    fireEvent.click(screen.getByRole("button", { name: /Jump to the read call/ }));

    expect(anchor(2)).not.toBeNull();
    expect(anchor(2)?.className).toContain("ring-2");
  });

  it("ProcessAnalysisNavigation: opens the collapsed group and scrolls and highlights the exact tool, not its neighbor", () => {
    mockUseAgent.mockReturnValue(agentApi(agentState({ items: [
      { kind: "user", text: "inspect files" },
      { kind: "assistant", blocks: [{ type: "thinking", text: "plan" }], usage: usage() },
      { kind: "tool", toolCallId: "neighbor", toolName: "read", args: { path: "neighbor.ts" }, output: "neighbor output" },
      { kind: "tool", toolCallId: "target", toolName: "grep", args: { pattern: "target" }, output: "target output" },
      { kind: "assistant", blocks: [{ type: "text", text: "finished" }], usage: usage() },
    ] as ChatItem[] })));
    render(<App />);
    const group = screen.getByRole("button", { name: /Process · 2 tools · 1 thinking/ });
    expect(group).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("grep")).not.toBeInTheDocument();
    openAnalysis();
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    scroll.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Jump to the grep call/ }));
    expect(group).toHaveAttribute("aria-expanded", "true");
    const target = anchor(3)!;
    expect(within(target).getByText("grep")).toBeInTheDocument();
    expect(scroll).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
    expect(scroll.mock.contexts).toContain(target);
    for (const index of [0, 1, 2, 4]) {
      expect(scroll.mock.contexts).not.toContain(anchor(index));
      expect(anchor(index)).not.toHaveClass("ring-2");
    }
    expect(target).toHaveClass("ring-2");
    // A visible tool must be the visible arrival, not a hidden placeholder or
    // a ring around the entire group that also marks the neighboring call.
    expect(target).not.toHaveClass("sr-only");
    expect(target).toContainElement(within(target).getByText("grep"));
    expect(within(target).queryByText("read")).toBeNull();
  });

  it("CompactProcessGroup: appends consecutive events in arrival order and resets disclosure on session change", () => {
    const first: ChatItem[] = [
      { kind: "user", text: "start" },
      { kind: "assistant", blocks: [{ type: "thinking", text: "first thought" }] },
    ];
    const state = (items: ChatItem[], sessionId = "sess_1") => mockUseAgent.mockReturnValue(agentApi(agentState({ items, sessionId })));
    state(first);
    const { rerender } = render(<App />);
    const group = () => screen.getByRole("button", { name: /Process/ });
    expect(group()).toHaveAttribute("aria-expanded", "false");
    const second: ChatItem[] = [...first,
      { kind: "tool", toolCallId: "first-tool", toolName: "read", args: {}, output: "first result" },
    ];
    state(second);
    rerender(<App />);
    expect(screen.getAllByRole("button", { name: /Process/ })).toHaveLength(1);
    expect(group()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("read")).not.toBeInTheDocument();
    fireEvent.click(group());
    const third: ChatItem[] = [...second,
      { kind: "assistant", blocks: [{ type: "thinking", text: "second thought" }] },
      { kind: "tool", toolCallId: "second-tool", toolName: "grep", args: {}, output: "second result" },
      { kind: "assistant", blocks: [{ type: "text", text: "answer outside group" }] },
      { kind: "assistant", blocks: [{ type: "thinking", text: "failed thought" }], errorMessage: "failure outside group" },
    ];
    state(third);
    rerender(<App />);
    expect(screen.getAllByRole("button", { name: /Process/ })).toHaveLength(1);
    expect(group()).toHaveAttribute("aria-expanded", "true");
    const groupNode = group().parentElement!;
    const details = within(groupNode);
    const thinking = details.getAllByRole("button", { name: /^[▸▾]\s*thinking$/ });
    fireEvent.click(thinking[0]);
    fireEvent.click(thinking[1]);
    const ordered = [details.getByText("first thought"), details.getByText("read"), details.getByText("second thought"), details.getByText("grep")];
    for (let index = 1; index < ordered.length; index++) {
      expect(ordered[index - 1].compareDocumentPosition(ordered[index]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(groupNode).not.toContainElement(screen.getByText("answer outside group"));
    expect(groupNode).not.toContainElement(screen.getByText("failure outside group"));
    state(third, "sess_2");
    rerender(<App />);
    expect(group()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("read")).not.toBeInTheDocument();
    expect(screen.queryByText("grep")).not.toBeInTheDocument();
    fireEvent.click(group());
    expect(within(group().parentElement!).getByText("read")).toBeInTheDocument();
    expect(within(group().parentElement!).getByText("grep")).toBeInTheDocument();
    expect(screen.queryByText("first thought")).not.toBeInTheDocument();
    expect(screen.queryByText("second thought")).not.toBeInTheDocument();
  });

  it("reports the session's cost in the bar, its token total behind the click", () => {
    renderApp();
    expect(screen.getByTitle(/2 turns ·/).textContent).toBe("$0.03");

    openAnalysis();
    const heading = screen.getByText("tokens", { selector: "h3" });
    expect(within(heading.closest("section") as HTMLElement).getByLabelText("total: 2k")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Wiring: App holds the state the panes share, so these are the handovers
// between them rather than any single component's behaviour.
// ---------------------------------------------------------------------------
/** The sidebar toggle, told apart from the composer's "Attach files" by its glyph. */
const sidebarToggle = () => screen.getByRole("button", { name: /[◨◧]\s*files/ });

describe("App — panes and handovers", () => {
  beforeEach(() => localStorage.removeItem("pi-outpost.files-sidebar-width.v1"));

  function mount(overrides: Record<string, unknown> = {}) {
    const api = agentApi(agentState(overrides));
    mockUseAgent.mockReturnValue(api);
    const view = render(<App />);
    return { api, ...view };
  }

  it("opens and closes the file sidebar", () => {
    mount();
    expect(screen.queryByText("Files")).not.toBeInTheDocument();
    fireEvent.click(sidebarToggle());
    expect(screen.getByText("Files")).toBeInTheDocument();
    fireEvent.click(sidebarToggle());
    expect(screen.getByText("Files")).not.toBeVisible();
    fireEvent.click(sidebarToggle());
    expect(screen.getByText("Files")).toBeVisible();
  });

  it("keeps the main column flexible while the Files sidebar is resized", () => {
    mount();
    fireEvent.click(sidebarToggle());
    const sidebar = screen.getByRole("complementary", { name: "Files" });
    const separator = screen.getByRole("separator", { name: "Resize Files sidebar" });
    // The sidebar sits in layout-neutral (`display: contents`) wrappers: its layout
    // sibling is the next element after them.
    let wrapper: HTMLElement = sidebar;
    while (!wrapper.nextElementSibling && wrapper.parentElement?.classList.contains("contents")) wrapper = wrapper.parentElement;
    const mainColumn = wrapper.nextElementSibling as HTMLElement;

    fireEvent.pointerDown(separator, { pointerId: 1, clientX: 288, button: 0, isPrimary: true });
    fireEvent.pointerMove(separator, { pointerId: 1, clientX: 416 });

    expect(sidebar).toHaveStyle({ width: "416px" });
    expect(mainColumn.className).toMatch(/\bmin-w-0\b/);
    expect(mainColumn.className).toMatch(/\bflex-1\b/);
  });

  it("shows the file viewer over the conversation when a file is open", () => {
    mount({ openFile: { status: "loaded", path: "src/main.ts", content: "const a = 1;", size: 12, mtimeMs: 1 } });
    expect(screen.getByRole("button", { name: "Close file viewer" })).toBeInTheDocument();
  });

  // openlore: scenario=TheChipFollowsADirectoryToo spec=git
  it("moves the branch chip when the user walks into another project's directory", () => {
    // The gap a component test could not see: GitMenu was right, and App fed it the
    // open FILE, so clicking a project's folder moved nothing.
    mount({
      gitAvailable: true,
      fileTree: {
        "": [
          { name: "projA", type: "directory" },
          { name: "projB", type: "directory" },
        ],
      },
      gitStatus: {
        repos: [
          { repo: "projA", branch: "main", ahead: 0, behind: 0 },
          { repo: "projB", branch: "release", ahead: 0, behind: 0 },
        ],
        files: {},
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /[◨◧]\s*files/ }));

    const chip = () => within(openMore()).getByRole("button", { name: /⎇/ });
    expect(chip()).toHaveTextContent("—");

    fireEvent.click(screen.getByRole("button", { name: /^[▸▾]\s*projB\s*\d*$/ }));
    expect(chip()).toHaveTextContent("release");

    fireEvent.click(screen.getByRole("button", { name: /^[▸▾]\s*projA\s*\d*$/ }));
    expect(chip()).toHaveTextContent("main");
  });

  it("offers no history for a file under no repository, though the workspace has git", () => {
    // A directory of projects: two repositories, and a loose file beside them. The
    // workspace has git; this file has no history, and the affordance would 404.
    mount({
      gitAvailable: true,
      gitStatus: {
        repos: [
          { repo: "projA", branch: "main", ahead: 0, behind: 0 },
          { repo: "projB", branch: "release", ahead: 0, behind: 0 },
        ],
        files: {},
      },
      openFile: { status: "loaded", path: "notes.md", content: "x", size: 1, mtimeMs: 1 },
    });
    expect(screen.queryByRole("button", { name: /history/ })).not.toBeInTheDocument();
  });

  it("offers history for a file inside one of several repositories", () => {
    const { api } = mount({
      gitAvailable: true,
      gitStatus: {
        repos: [
          { repo: "projA", branch: "main", ahead: 0, behind: 0 },
          { repo: "projB", branch: "release", ahead: 0, behind: 0 },
        ],
        files: {},
      },
      openFile: { status: "loaded", path: "projB/src/main.ts", content: "x", size: 1, mtimeMs: 1 },
    });
    fireEvent.click(screen.getByRole("button", { name: /history/ }));
    expect(api.fetchGitFileHistory).toHaveBeenCalledWith("projB/src/main.ts");
  });

  it("asks for a file's history from the viewer", () => {
    const { api } = mount({
      gitAvailable: true,
      gitStatus: { repos: [{ repo: "", branch: "main", ahead: 0, behind: 0 }], files: {} },
      openFile: { status: "loaded", path: "src/main.ts", content: "x", size: 1, mtimeMs: 1 },
    });
    fireEvent.click(screen.getByRole("button", { name: /history/ }));
    expect(api.fetchGitFileHistory).toHaveBeenCalledWith("src/main.ts");
  });

  it("shows the history pane once the answer arrives", () => {
    mount({
      gitAvailable: true,
      gitStatus: { repos: [{ repo: "", branch: "main", ahead: 0, behind: 0 }], files: {} },
      openFile: { status: "loaded", path: "src/main.ts", content: "x", size: 1, mtimeMs: 1 },
      gitFileHistory: { path: "src/main.ts", status: "loaded", entries: [], requestId: "r1" },
    });
    expect(screen.getByRole("button", { name: "Close file history" })).toBeInTheDocument();
    expect(screen.getByText("No commits touch this file yet.")).toBeInTheDocument();
  });

  it("surfaces errors from the agent", () => {
    mount({ errors: ["git: not a repository"] });
    expect(screen.getByText("git: not a repository", { exact: true })).toBeInTheDocument();
  });

  it("shows an extension notification", () => {
    mount({ notifications: [{ id: "n1", message: "OmniRoute ready", type: "info" }] });
    expect(screen.getByText("OmniRoute ready")).toBeInTheDocument();
  });

  it("queues an extension dialog for an answer", () => {
    mount({ dialogQueue: [{ type: "extension_ui_request", id: "d1", method: "confirm", title: "Proceed?", message: "Really?" }] });
    expect(screen.getByText("Proceed?")).toBeInTheDocument();
  });

});

// ---------------------------------------------------------------------------
// Conversation filters: what the list shows. Driven through the header menu the
// user actually operates, not through the state behind it.
// ---------------------------------------------------------------------------
describe("App — conversation filters", () => {
  // The menu stays open across a selection — both kinds can be set in one visit —
  // so opening it again would close it.
  const openFilters = () => {
    if (!screen.queryByRole("menu")) fireEvent.click(within(openMore()).getByRole("button", { name: /^Filter/ }));
  };
  const toggleFilter = (name: RegExp) => {
    openFilters();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name }));
  };

  function mount(overrides: Record<string, unknown> = {}) {
    mockUseAgent.mockReturnValue(agentApi(agentState(overrides)));
    return render(<App />);
  }

  const anchor = (index: number) => document.querySelector(`[data-item-index="${index}"]`);

  afterEach(() => localStorage.clear());

  it("hides tool cards and leaves the messages around them alone", () => {
    mount({
      items: [
        { kind: "user", text: "read the config" },
        { kind: "tool", toolCallId: "call-1", toolName: "read", args: { path: "a.ts" }, output: "contents" },
        { kind: "assistant", blocks: [{ type: "text", text: "done" }] },
      ] as ChatItem[],
    });
    expect(screen.getByRole("button", { name: /Process · 1 tools/ })).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: /Process · 1 tools/ }));
    expect(screen.getByText("read")).toBeInTheDocument();

    toggleFilter(/Tool calls/);
    expect(screen.queryByText("read")).not.toBeInTheDocument();
    expect(screen.getByText("read the config")).toBeInTheDocument();
    expect(screen.getByText("done")).toBeInTheDocument();
  });

  it("gives every tool card back, including the ones that arrived while hidden", () => {
    const { rerender } = mount({
      items: [{ kind: "tool", toolCallId: "call-1", toolName: "read", args: {}, output: "a" }] as ChatItem[],
    });
    toggleFilter(/Tool calls/);
    expect(screen.queryByText("read")).not.toBeInTheDocument();

    // A second call lands while the filter is on.
    mockUseAgent.mockReturnValue(
      agentApi(
        agentState({
          items: [
            { kind: "tool", toolCallId: "call-1", toolName: "read", args: {}, output: "a" },
            { kind: "tool", toolCallId: "call-2", toolName: "grep", args: {}, output: "b" },
          ] as ChatItem[],
        }),
      ),
    );
    rerender(<App />);
    expect(screen.queryByText("grep")).not.toBeInTheDocument();

    toggleFilter(/Tool calls/);
    expect(screen.getByRole("button", { name: /Process · 2 tools/ })).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: /Process · 2 tools/ }));
    expect(screen.getByText("read")).toBeInTheDocument();
    expect(screen.getByText("grep")).toBeInTheDocument();
  });

  it("still shows that the agent is working while tool cards are hidden", () => {
    mount({ isStreaming: true, items: [
      { kind: "user", text: "go" },
      { kind: "tool", toolCallId: "running-read", toolName: "read", args: { path: "config.ts" }, running: true, output: "" },
    ] as ChatItem[] });
    expect(screen.getByRole("button", { name: /Process · 1 tools · running/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Process/ }));
    expect(screen.getByText("read")).toBeInTheDocument();
    toggleFilter(/Tool calls/);
    expect(screen.queryByText("read")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Process/ })).not.toBeInTheDocument();
    expect(screen.getByText("working…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop the agent" })).toBeInTheDocument();
  });

  it("says it is working for as long as the turn can be stopped", () => {
    // The pair the user reads as "something is happening": whenever the stop button
    // is offered, the indicator is there. `assistant_start` appends an empty bubble
    // before the model has written anything, which used to end the indicator while
    // the turn — and the stop button — went on.
    const stopButton = () => screen.queryByRole("button", { name: "Stop the agent" });
    const { rerender } = mount({
      isStreaming: true,
      items: [
        { kind: "user", text: "go" },
        { kind: "assistant", blocks: [], streaming: true },
      ] as ChatItem[],
    });
    expect(stopButton()).toBeInTheDocument();
    expect(screen.getByText("working…")).toBeInTheDocument();

    // And it goes when the turn does, rather than hanging over a finished answer.
    mockUseAgent.mockReturnValue(
      agentApi(
        agentState({
          isStreaming: false,
          items: [
            { kind: "user", text: "go" },
            { kind: "assistant", blocks: [{ type: "text", text: "done" }] },
          ] as ChatItem[],
        }),
      ),
    );
    rerender(<App />);
    expect(stopButton()).not.toBeInTheDocument();
    expect(screen.queryByText("working…")).not.toBeInTheDocument();
  });

  it("hides reasoning and keeps the answer that came with it", () => {
    mount({
      items: [
        {
          kind: "assistant",
          blocks: [
            { type: "thinking", text: "weighing the options" },
            { type: "text", text: "the answer" },
          ],
        },
      ] as ChatItem[],
    });
    expect(screen.getByRole("button", { name: /thinking/ })).toBeInTheDocument();

    toggleFilter(/Reasoning/);
    expect(screen.queryByRole("button", { name: /thinking/ })).not.toBeInTheDocument();
    expect(screen.getByText("the answer")).toBeInTheDocument();
  });

  it("leaves no empty card where a reasoning-only turn was, but keeps its place", () => {
    mount({
      items: [
        { kind: "user", text: "go" },
        { kind: "assistant", blocks: [{ type: "thinking", text: "hmm" }] },
        { kind: "assistant", blocks: [{ type: "text", text: "the answer" }] },
      ] as ChatItem[],
    });
    toggleFilter(/Reasoning/);

    expect(screen.queryByRole("button", { name: /thinking/ })).not.toBeInTheDocument();
    expect(screen.queryByText("hmm")).not.toBeInTheDocument();
    // The turn is still a position the analysis and the jump can point at.
    expect(anchor(1)).not.toBeNull();
    expect(anchor(1)?.className).toContain("sr-only");
  });

  it("shows a reasoning-only turn again as soon as it grows an answer", () => {
    // The streaming case: emptiness is decided per render, never latched, or a
    // turn that started with reasoning would stay invisible after its text lands.
    const { rerender } = mount({
      items: [{ kind: "assistant", blocks: [{ type: "thinking", text: "hmm" }] }] as ChatItem[],
    });
    toggleFilter(/Reasoning/);
    expect(screen.queryByText("still thinking")).not.toBeInTheDocument();

    mockUseAgent.mockReturnValue(
      agentApi(
        agentState({
          items: [
            {
              kind: "assistant",
              blocks: [
                { type: "thinking", text: "hmm" },
                { type: "text", text: "the answer" },
              ],
            },
          ] as ChatItem[],
        }),
      ),
    );
    rerender(<App />);
    expect(screen.getByText("the answer")).toBeInTheDocument();
  });

  it("FiltersAreIndependent: clearing only reasoning keeps tool cards and answer text", () => {
    mount({ items: [
      { kind: "assistant", blocks: [{ type: "thinking", text: "private plan" }] },
      { kind: "tool", toolCallId: "read-1", toolName: "read", args: { path: "config.ts" }, output: "config" },
      { kind: "assistant", blocks: [{ type: "thinking", text: "private conclusion" }, { type: "text", text: "public answer" }] },
    ] as ChatItem[] });
    fireEvent.click(screen.getByRole("button", { name: /Process/ }));
    for (const button of screen.getAllByRole("button", { name: /^[▸▾]\s*thinking$/ })) fireEvent.click(button);
    expect(screen.getByText("private plan")).toBeInTheDocument();
    expect(screen.getByText("private conclusion")).toBeInTheDocument();
    toggleFilter(/Reasoning/);
    expect(screen.getByRole("menuitemcheckbox", { name: /Reasoning/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("menuitemcheckbox", { name: /Tool calls/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("read")).toBeInTheDocument();
    expect(screen.getByText("public answer")).toBeInTheDocument();
    expect(screen.queryByText("private plan")).not.toBeInTheDocument();
    expect(screen.queryByText("private conclusion")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /thinking/ })).not.toBeInTheDocument();
  });

  it.each([
    { tools: false, reasoning: true },
    { tools: true, reasoning: false },
    { tools: false, reasoning: false },
    { tools: true, reasoning: true },
  ])("PersistedAcrossReload: restores tools=$tools and reasoning=$reasoning independently", ({ tools, reasoning }) => {
    const items: ChatItem[] = [
      { kind: "tool", toolCallId: "persisted", toolName: "read", args: {}, output: "contents" },
      { kind: "assistant", blocks: [{ type: "thinking", text: "persisted reasoning" }, { type: "text", text: "persisted answer" }] },
    ];
    const first = mount({ items });
    if (!tools) toggleFilter(/Tool calls/);
    if (!reasoning) toggleFilter(/Reasoning/);
    first.unmount();
    mount({ items });
    openFilters();
    expect(screen.getByRole("menuitemcheckbox", { name: /Tool calls/ })).toHaveAttribute("aria-checked", String(tools));
    expect(screen.getByRole("menuitemcheckbox", { name: /Reasoning/ })).toHaveAttribute("aria-checked", String(reasoning));
    expect(screen.getByText("persisted answer")).toBeInTheDocument();
    if (tools) {
      fireEvent.click(screen.getByRole("button", { name: /Process/ }));
      expect(screen.getByText("read")).toBeInTheDocument();
    } else {
      expect(screen.queryByRole("button", { name: /Process/ })).not.toBeInTheDocument();
      expect(screen.queryByText("read")).not.toBeInTheDocument();
    }
    if (reasoning) {
      fireEvent.click(screen.getByRole("button", { name: /thinking/ }));
      expect(screen.getByText("persisted reasoning")).toBeInTheDocument();
    } else {
      expect(screen.queryByRole("button", { name: /thinking/ })).not.toBeInTheDocument();
      expect(screen.queryByText("persisted reasoning")).not.toBeInTheDocument();
    }
  });

  it("NoEmptyMessageIsLeftBehind: navigates to the exact hidden reasoning anchor, not its neighbors", () => {
    mount({ items: [
      { kind: "user", text: "before reasoning" },
      { kind: "assistant", blocks: [{ type: "thinking", text: "hidden reasoning" }], usage: { input: 10, output: 2, cacheRead: 0, cacheWrite: 0, totalTokens: 12 } },
      { kind: "assistant", blocks: [{ type: "text", text: "after reasoning" }] },
    ] as ChatItem[] });
    toggleFilter(/Reasoning/);
    const target = anchor(1)!;
    expect(target).toHaveClass("sr-only");
    expect(target).toBeEmptyDOMElement();
    const scroll = vi.fn();
    target.scrollIntoView = scroll;
    fireEvent.click(screen.getByTitle(/turns? ·/));
    fireEvent.click(screen.getAllByRole("button", { name: /^Turn 1:/ })[0]);
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ behavior: "smooth", block: "center" });
    expect(anchor(1)).toBe(target);
    expect(anchor(0)).not.toHaveClass("ring-2");
    expect(anchor(2)).not.toHaveClass("ring-2");
    expect(screen.queryByText("hidden reasoning")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Process/ })).not.toBeInTheDocument();
  });

  it("remembers each filter across mounts, independently", () => {
    const first = mount();
    toggleFilter(/Reasoning/);
    first.unmount();

    mount();
    openFilters();
    expect(screen.getByRole("menuitemcheckbox", { name: /Reasoning/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("menuitemcheckbox", { name: /Tool calls/ })).toHaveAttribute("aria-checked", "true");
  });
});

describe("App — attachments", () => {
  function mount(overrides: Record<string, unknown> = {}) {
    const api = agentApi(agentState(overrides));
    mockUseAgent.mockReturnValue(api);
    const view = render(<App />);
    return { api, ...view };
  }

  /** Reference a tree entry from its actions menu, the way the Files panel offers it. */
  function referenceFromTree(name: string) {
    fireEvent.click(screen.getByRole("button", { name: `Actions for ${name}` }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Reference in prompt" }));
  }

  it("references a file from the tree, and drops it from its referenced marker", () => {
    mount({ fileTree: { "": [{ name: "readme.md", type: "file" }] } });
    fireEvent.click(sidebarToggle());

    referenceFromTree("readme.md");
    expect(screen.getByRole("button", { name: "Remove readme.md from the prompt" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Remove readme.md from the prompt" }));
    expect(screen.queryByRole("button", { name: "Remove readme.md from the prompt" })).not.toBeInTheDocument();
  });

  it.each(["docs/report.docx", "sheets/budget.xlsx", "deck.pptx", "archive.zip", "report.pdf", "plot.png", "readme.md"])(
    "OpenFilesWithoutAttaching: previewing %s leaves the prompt unchanged",
    async (path) => {
      const file = path.endsWith(".md")
        ? { status: "loaded", path, content: "Preview contents", size: 16, mtimeMs: 1 }
        : { status: "error", path, message: "Binary file — preview not supported" };
      const { api } = mount({ openFile: file });
      if (path.endsWith(".png")) fireEvent.load(screen.getByRole("img", { name: path }));
      if (path.endsWith(".pdf")) fireEvent.click(await screen.findByRole("button", { name: "Confirm PDF render" }));
      const footer = within(screen.getByRole("contentinfo"));
      expect(footer.queryByTitle(/sent as a reference/)).not.toBeInTheDocument();
      expect(footer.queryByText(path)).not.toBeInTheDocument();
      const box = footer.getByRole("textbox");
      fireEvent.change(box, { target: { value: "continue" } });
      fireEvent.keyDown(box, { key: "Enter" });
      expect(api.prompt).toHaveBeenCalledWith("continue", undefined);
    },
  );

  it("SlashAgentsOpensTheAgentsPanel: /agents opens the web panel instead of a terminal-only menu", () => {
    const { api } = mount();
    const box = within(screen.getByRole("contentinfo")).getByRole("textbox");
    fireEvent.change(box, { target: { value: "/agents" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(api.prompt).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: /Agents/ })).toBeInTheDocument();
  });

  it("PreserveExplicitAttachmentsWhileBrowsing: selection, refresh and close never replace a manual reference", async () => {
    const state = { fileTree: { "": [{ name: "pinned.md", type: "file" }] } };
    const first = mount(state);
    fireEvent.click(sidebarToggle());
    referenceFromTree("pinned.md");
    for (const path of ["other.md", "plot.png", "report.pdf"]) {
      mockUseAgent.mockReturnValue(agentApi(agentState({ ...state, openFile: path.endsWith(".md") ? { status: "loaded", path, content: "other", size: 5, mtimeMs: 1 } : { status: "error", path, message: "Binary file — preview not supported" }, previewRevision: 2 })));
      first.rerender(<App />);
      expect(within(screen.getByRole("contentinfo")).getByText("pinned.md")).toBeInTheDocument();
      expect(within(screen.getByRole("contentinfo")).queryByText(path)).not.toBeInTheDocument();
    }
    const lastApi = agentApi(agentState(state));
    mockUseAgent.mockReturnValue(lastApi);
    first.rerender(<App />);
    expect(within(screen.getByRole("contentinfo")).getByText("pinned.md")).toBeInTheDocument();
    const box = within(screen.getByRole("contentinfo")).getByRole("textbox");
    fireEvent.change(box, { target: { value: "use this" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(lastApi.prompt).toHaveBeenCalledWith(expect.stringContaining("@pinned.md"), undefined);
  });

  it("sends the prompt and clears what was attached to it", () => {
    const { api } = mount({ fileTree: { "": [{ name: "readme.md", type: "file" }] } });
    fireEvent.click(sidebarToggle());
    referenceFromTree("readme.md");

    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "what is this?" } });
    fireEvent.keyDown(box, { key: "Enter" });

    expect(api.prompt).toHaveBeenCalledWith(expect.stringContaining("@readme.md"), undefined);
    expect(screen.queryByRole("button", { name: "Remove readme.md from the prompt" })).not.toBeInTheDocument();
  });

  it("closes the viewer on send, since the user wants the conversation back", () => {
    const { api } = mount({ openFile: { status: "loaded", path: "src/main.ts", content: "x", size: 1, mtimeMs: 1 } });
    // The composer: the viewer's read-only source is a (read-only) textbox too.
    const box = screen.getAllByRole("textbox").at(-1)!;
    fireEvent.change(box, { target: { value: "carry on" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(api.closeFilePreview).toHaveBeenCalled();
  });

  it("keeps the viewer open on send when it holds unsaved edits", () => {
    const { api } = mount({
      openFile: { status: "loaded", path: "src/main.ts", content: "x", size: 1, mtimeMs: 1 },
      sandbox: { root: "/w", allowWrite: true, allowBash: false },
    });
    fireEvent.click(screen.getByRole("button", { name: "✎ edit" }));
    typeInEditor("edited");

    const composer = screen.getAllByRole("textbox").at(-1)!;
    fireEvent.change(composer, { target: { value: "carry on" } });
    fireEvent.keyDown(composer, { key: "Enter" });
    expect(api.closeFilePreview).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Drag and drop, and the callbacks the panes hand back. These are the parts of
// App that no single component owns.
// ---------------------------------------------------------------------------
describe("App — dropping files", () => {
  function mount(overrides: Record<string, unknown> = {}) {
    const api = agentApi(agentState(overrides));
    mockUseAgent.mockReturnValue(api);
    const view = render(<App />);
    return { api, ...view };
  }

  /** A drag carrying the given payload kinds, as the browser reports them. */
  const dataTransfer = (types: string[], files: File[] = []) => ({ types, files });
  const dropZone = () => document.querySelector(".relative.flex.h-full")!;

  it("invites a drop only once files are actually being dragged", () => {
    mount();
    fireEvent.dragEnter(dropZone(), { dataTransfer: dataTransfer(["text/plain"]) });
    expect(screen.queryByText(/Drop files to attach/)).not.toBeInTheDocument();

    fireEvent.dragEnter(dropZone(), { dataTransfer: dataTransfer(["Files"]) });
    expect(screen.getByText(/Drop files to attach/)).toBeInTheDocument();
  });

  it("keeps the invitation up while the pointer crosses child elements", () => {
    // dragenter/dragleave fire for every child crossed, so this counts rather than toggles
    mount();
    fireEvent.dragEnter(dropZone(), { dataTransfer: dataTransfer(["Files"]) });
    fireEvent.dragEnter(dropZone(), { dataTransfer: dataTransfer(["Files"]) });
    fireEvent.dragLeave(dropZone());
    expect(screen.getByText(/Drop files to attach/)).toBeInTheDocument();

    fireEvent.dragLeave(dropZone());
    expect(screen.queryByText(/Drop files to attach/)).not.toBeInTheDocument();
  });

  it("does not fall below zero when a stray dragleave arrives first", () => {
    mount();
    fireEvent.dragLeave(dropZone());
    fireEvent.dragEnter(dropZone(), { dataTransfer: dataTransfer(["Files"]) });
    expect(screen.getByText(/Drop files to attach/)).toBeInTheDocument();
  });

  it("takes the invitation down once the files land", async () => {
    mount();
    fireEvent.dragEnter(dropZone(), { dataTransfer: dataTransfer(["Files"]) });
    const dropped = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.drop(dropZone(), { dataTransfer: dataTransfer(["Files"], [dropped]) });
    await waitFor(() => expect(screen.queryByText(/Drop files to attach/)).not.toBeInTheDocument());
  });

  it("attaches a dropped text file to the next prompt", async () => {
    mount();
    const dropped = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.drop(dropZone(), { dataTransfer: dataTransfer(["Files"], [dropped]) });
    await waitFor(() => expect(screen.getByText("notes.txt")).toBeInTheDocument());
  });

  it("says why a file it cannot take was refused", async () => {
    mount();
    const huge = new File([new Uint8Array(600 * 1024)], "big.txt", { type: "text/plain" });
    fireEvent.drop(dropZone(), { dataTransfer: dataTransfer(["Files"], [huge]) });
    await waitFor(() => expect(screen.getByText(/big\.txt/)).toBeInTheDocument());
  });

  /** The composer's hidden file input — what the attach button clicks. */
  const attachInput = () => document.querySelector('input[type="file"]') as HTMLInputElement;

  it("copies a dropped PDF into the workspace and references the path it wrote", async () => {
    const { api } = mount();
    const dropped = new File(["%PDF-1.7"], "report.pdf", { type: "application/pdf" });

    fireEvent.drop(dropZone(), { dataTransfer: dataTransfer(["Files"], [dropped]) });

    await waitFor(() => expect(screen.getByText("uploads/report.pdf")).toBeInTheDocument());
    expect(api.uploadFile).toHaveBeenCalledWith("report.pdf", expect.any(String));
  });

  it("produces the same attachment from the attach button as from a drop", async () => {
    const { api, unmount } = mount();
    const file = new File(["%PDF-1.7"], "report.pdf", { type: "application/pdf" });

    fireEvent.drop(dropZone(), { dataTransfer: dataTransfer(["Files"], [file]) });
    await waitFor(() => expect(screen.getByText("uploads/report.pdf")).toBeInTheDocument());
    const droppedTitle = screen.getByText("uploads/report.pdf").closest("span")?.getAttribute("title");
    const droppedUploadArgs = api.uploadFile.mock.calls[0];
    unmount();

    const second = mount();
    fireEvent.change(attachInput(), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByText("uploads/report.pdf")).toBeInTheDocument());

    expect(screen.getByText("uploads/report.pdf").closest("span")?.getAttribute("title")).toBe(droppedTitle);
    expect(second.api.uploadFile.mock.calls[0]).toEqual(droppedUploadArgs);
  });

  it("shows a pending chip and blocks sending until the upload settles", async () => {
    // The deferred is built before the mock is installed: the upload only starts
    // once the file has been read, so capturing `resolve` from inside the mock
    // would race the assertion below.
    let release: (path: string) => void = () => {};
    const held = new Promise<string>((resolve) => {
      release = resolve;
    });
    const { api } = mount();
    api.uploadFile.mockReturnValue(held);
    const dropped = new File(["%PDF-1.7"], "report.pdf", { type: "application/pdf" });

    fireEvent.drop(dropZone(), { dataTransfer: dataTransfer(["Files"], [dropped]) });

    await waitFor(() => expect(document.querySelector('[data-pending-upload="report.pdf"]')).toBeInTheDocument());
    expect(screen.getByLabelText("Send message")).toBeDisabled();

    await act(async () => {
      release("uploads/report.pdf");
    });
    await waitFor(() => expect(document.querySelector('[data-pending-upload="report.pdf"]')).not.toBeInTheDocument());
    expect(screen.getByText("uploads/report.pdf")).toBeInTheDocument();
    expect(screen.getByLabelText("Send message")).toBeEnabled();
  });

  it("keeps both refusals when two drops overlap", async () => {
    // attachFiles spans a round trip now, so two drops can be in flight at once.
    // A plain replace would let the second one's result erase the first's error
    // before anyone read it.
    let release: (path: string) => void = () => {};
    const held = new Promise<string>((resolve) => {
      release = resolve;
    });
    const { api } = mount();
    api.uploadFile.mockReturnValueOnce(held);

    // This drop stays in flight, holding the wave open across the two below
    const slow = new File(["%PDF-1.7"], "slow.pdf", { type: "application/pdf" });
    fireEvent.drop(dropZone(), { dataTransfer: dataTransfer(["Files"], [slow]) });
    await waitFor(() => expect(document.querySelector('[data-pending-upload="slow.pdf"]')).toBeInTheDocument());

    const refusedFirst = new File([new Uint8Array(900 * 1024)], "first.zip", { type: "application/zip" });
    fireEvent.drop(dropZone(), { dataTransfer: dataTransfer(["Files"], [refusedFirst]) });
    await waitFor(() => expect(screen.getByText(/first\.zip/)).toBeInTheDocument());

    const refusedSecond = new File([new Uint8Array(900 * 1024)], "second.zip", { type: "application/zip" });
    fireEvent.drop(dropZone(), { dataTransfer: dataTransfer(["Files"], [refusedSecond]) });
    await waitFor(() => expect(screen.getByText(/second\.zip/)).toBeInTheDocument());

    expect(screen.getByText(/first\.zip/)).toBeInTheDocument();
    await act(async () => {
      release("uploads/slow.pdf");
    });
  });

  it("attaches a pasted image without copying it into the workspace", async () => {
    const { api } = mount();
    const pasted = new File(["fake-png"], "shot.png", { type: "image/png" });

    fireEvent.drop(dropZone(), { dataTransfer: dataTransfer(["Files"], [pasted]) });

    await waitFor(() => expect(screen.getByAltText("shot.png")).toBeInTheDocument());
    expect(api.uploadFile).not.toHaveBeenCalled();
    expect(document.querySelector('[data-pending-upload]')).not.toBeInTheDocument();
  });

  it("leaves no attachment and clears the pending chip when an upload fails", async () => {
    const { api } = mount();
    api.uploadFile.mockRejectedValue(new UploadError("the workspace is read-only", "denied"));
    const dropped = new File(["%PDF-1.7"], "report.pdf", { type: "application/pdf" });

    fireEvent.drop(dropZone(), { dataTransfer: dataTransfer(["Files"], [dropped]) });

    await waitFor(() => expect(screen.getByText(/read-only/)).toBeInTheDocument());
    expect(document.querySelector('[data-pending-upload="report.pdf"]')).not.toBeInTheDocument();
    expect(screen.queryByText("uploads/report.pdf")).not.toBeInTheDocument();
    // Still disabled only because the draft is empty — not because a failed upload
    // is being waited on forever
    expect(screen.getByLabelText("Send message")).toHaveAttribute("title", "send");
  });
});

describe("App — model bar and tree", () => {
  function mount(overrides: Record<string, unknown> = {}) {
    const api = agentApi(agentState(overrides));
    mockUseAgent.mockReturnValue(api);
    render(<App />);
    return api;
  }

  it("changes the model from the bar", () => {
    const api = mount({ models: [{ provider: "anthropic", id: "opus", name: "Opus", reasoning: true }] });
    fireEvent.click(screen.getByRole("button", { name: /^Model:/ }));
    fireEvent.click(screen.getByRole("option", { name: "anthropic/opus" }));
    expect(api.setModel).toHaveBeenCalledWith("anthropic", "opus");
  });

  it("asks for the tree when the menu opens, and navigates from it", () => {
    const api = mount({ tree: [{ entryId: "e1", text: "first turn", onPath: true, children: [] }] });
    fireEvent.click(within(openMore()).getByRole("button", { name: "tree" }));
    expect(api.listTree).toHaveBeenCalled();

    fireEvent.click(screen.getByText("first turn"));
    expect(api.navigateTree).toHaveBeenCalledWith("e1");
  });

  it("forks a session from the tree", () => {
    const api = mount({ tree: [{ entryId: "e1", text: "first turn", onPath: true, children: [] }] });
    fireEvent.click(within(openMore()).getByRole("button", { name: "tree" }));
    fireEvent.click(screen.getByRole("button", { name: /fork/ }));
    expect(api.forkSession).toHaveBeenCalledWith("e1");
  });

  it("opens a file from the tree straight onto its diff", () => {
    const api = mount({
      fileTree: { "": [{ name: "readme.md", type: "file" }] },
      gitStatus: { repos: [{ repo: "", branch: "main", ahead: 0, behind: 0 }], files: { "readme.md": "modified" } },
      gitAvailable: true,
    });
    fireEvent.click(screen.getByRole("button", { name: /[◨◧]\s*files/ }));
    fireEvent.click(screen.getByRole("button", { name: "Show diff of readme.md" }));
    expect(api.readFile).toHaveBeenCalledWith("readme.md");
  });

  // openlore: scenario=AQueuedPromptWaitsAsAPendingBubble spec=queued-prompts
  it("shows queued prompts as waiting bubbles below the turn, outside the conversation", () => {
    mount({
      isStreaming: true,
      items: [{ kind: "user", text: "start", entryId: "e1" }],
      queue: [
        { id: "q1", text: "stop that", kind: "steer", editable: true },
        { id: "q2", text: "then this", kind: "followUp", editable: true },
      ],
    });
    const bubbles = document.querySelectorAll("[data-queued-prompt]");
    expect([...bubbles].map((bubble) => bubble.getAttribute("data-queued-prompt"))).toEqual(["q1", "q2"]);
    expect(bubbles[0]).toHaveTextContent("stop that");
    expect(bubbles[1]).toHaveTextContent("then this");
    expect(screen.getAllByText("queued — not read yet")).toHaveLength(2);
  });

  // openlore: scenario=EditAQueuedPrompt spec=queued-prompts
  // openlore: scenario=RemoveAQueuedPrompt spec=queued-prompts
  it("edits and removes a queued prompt by its queue id while the agent runs", () => {
    const api = mount({ isStreaming: true, queue: [{ id: "q1", text: "stop tht", kind: "steer", editable: true }] });
    fireEvent.click(screen.getByRole("button", { name: "Edit this queued message" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Edit prompt" }), { target: { value: "stop that" } });
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    expect(api.editQueuedPrompt).toHaveBeenCalledWith("q1", "stop that");
    fireEvent.click(screen.getByRole("button", { name: "Remove this queued message" }));
    expect(api.removeQueuedPrompt).toHaveBeenCalledWith("q1");
  });

  // openlore: scenario=AnEditOfADeliveredPromptIsRefused spec=queued-prompts
  it("keeps an open edit when the agent reads the prompt under it, in the composer", () => {
    const queued = { id: "q1", text: "stop tht", kind: "steer", editable: true };
    mockUseAgent.mockReturnValue(agentApi(agentState({ isStreaming: true, queue: [queued] })));
    const { rerender } = render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Edit this queued message" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Edit prompt" }), { target: { value: "stop that" } });

    // Delivered while the editor was open: the bubble goes, the edit does not.
    const api = agentApi(agentState({ isStreaming: true, queue: [], items: [{ kind: "user", text: "stop tht" }] }));
    mockUseAgent.mockReturnValue(api);
    rerender(<App />);
    expect(screen.queryByRole("textbox", { name: "Edit prompt" })).not.toBeInTheDocument();
    expect(api.prefillComposer).toHaveBeenCalledWith("stop that", expect.stringMatching(/read that message before your edit/));
  });

  it("drops an unchanged open edit with its prompt, and never carries one to another project", () => {
    const queued = { id: "q1", text: "as typed", kind: "steer", editable: true };
    mockUseAgent.mockReturnValue(agentApi(agentState({ isStreaming: true, queue: [queued] })));
    const { rerender } = render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Edit this queued message" }));
    const unchanged = agentApi(agentState({ isStreaming: true, queue: [] }));
    mockUseAgent.mockReturnValue(unchanged);
    rerender(<App />);
    expect(unchanged.prefillComposer).not.toHaveBeenCalled();

    mockUseAgent.mockReturnValue(agentApi(agentState({ isStreaming: true, queue: [queued] })));
    rerender(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Edit this queued message" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Edit prompt" }), { target: { value: "edited here" } });
    const elsewhere = agentApi(agentState({ workspace: { root: "/srv/other", name: "other" }, queue: [] }));
    mockUseAgent.mockReturnValue(elsewhere);
    rerender(<App />);
    expect(elsewhere.prefillComposer).not.toHaveBeenCalled();
  });

  // openlore: scenario=TheQueueIsSentAfterAStop spec=queued-prompts
  it("offers to send the queue left by a stop, with no message to type", () => {
    const api = mount({ isStreaming: false, queue: [{ id: "q1", text: "pending", kind: "steer", editable: true }] });
    fireEvent.click(screen.getByRole("button", { name: "send now" }));
    expect(api.sendQueueNow).toHaveBeenCalledTimes(1);
  });

  // openlore: scenario=AQueueThatCannotBeRewrittenIsReadOnly spec=queued-prompts
  it("offers no action on a queue the server cannot rewrite", () => {
    mount({ isStreaming: true, queue: [{ id: "q1", text: "from an extension", kind: "followUp", editable: false }] });
    expect(screen.queryByRole("button", { name: /now$/ })).not.toBeInTheDocument();
    // Still said to be waiting: the "queued" line stays, only its link goes.
    expect(screen.getByText("queued", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("from an extension")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit this queued message" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove this queued message" })).not.toBeInTheDocument();
  });

  // openlore: scenario=AnEditOfADeliveredPromptIsRefused spec=queued-prompts
  it("puts a refused edit in the composer, after a draft rather than over it", () => {
    const empty = agentApi(agentState({ queuedEditRefused: { text: "my edit", nonce: 1 } }));
    mockUseAgent.mockReturnValue(empty);
    render(<App />).unmount();
    expect(empty.prefillComposer).toHaveBeenCalledWith("my edit");

    mockUseAgent.mockReturnValue(agentApi(agentState()));
    const { rerender } = render(<App />);
    fireEvent.change(screen.getByPlaceholderText(/message/i), { target: { value: "half a thought" } });
    const api = agentApi(agentState({ queuedEditRefused: { text: "my edit", nonce: 2 } }));
    mockUseAgent.mockReturnValue(api);
    rerender(<App />);
    expect(api.prefillComposer).toHaveBeenCalledTimes(1);
    expect(api.prefillComposer).toHaveBeenCalledWith("half a thought\n\nmy edit");
  });

  it("shows an extension's widget above the editor", () => {
    mount({ widgets: { w1: { lines: ["build: passing"], placement: "aboveEditor" } } });
    expect(screen.getByText("build: passing")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close side answer" })).not.toBeInTheDocument();
  });

  // openlore: scenario=TheCloseControlClosesThePanel spec=btw-side-question
  it("closes the side answer through /btw, which the server handles for every client", () => {
    const api = mount({ widgets: { btw: { lines: ["Side answer · not part of the conversation", "› where?", "Reading."], placement: "aboveEditor" } } });
    fireEvent.click(screen.getByRole("button", { name: "Close side answer" }));
    expect(api.prompt).toHaveBeenCalledWith("/btw");
  });
});

// openlore: scenario=OpeningADirectoryFromThePicker spec=multi-project-workspaces
describe("choosing a project directory", () => {
  const alpha = workspace("/srv/alpha");

  function openThePicker() {
    const api = agentApi(
      agentState({
        workspace: alpha,
        workspaces: [alpha],
        serverBrowse: { status: "loaded", path: "/srv/beta", parent: "/srv", entries: [], requestId: "r1" },
      }),
    );
    mockUseAgent.mockImplementation(() => api);
    render(<App />);
    // Through the selector, which names the project whether one is open or several
    // — there is no separate single-project control to click any more.
    fireEvent.click(screen.getByTitle(/^Project:/));
    fireEvent.click(screen.getByRole("menuitem", { name: /Open a project/ }));
    return api;
  }

  it("shows the picker and starts the server walk at the top", () => {
    const api = openThePicker();

    // The empty path is what asks the server where it would start.
    expect(api.browseServerDirectory).toHaveBeenCalledWith("");
    expect(screen.getByTestId("server-path-picker")).toBeInTheDocument();
  });

  it("opens the directory it was left on, and releases the browser with it", () => {
    const api = openThePicker();

    fireEvent.click(screen.getByRole("button", { name: "Use this directory" }));

    expect(api.openProject).toHaveBeenCalledWith("/srv/beta");
    // The listing is server state: leaving it behind would show a stale walk the
    // next time the picker opens.
    expect(api.closeServerBrowser).toHaveBeenCalled();
    expect(screen.queryByTestId("server-path-picker")).not.toBeInTheDocument();
  });

  it("opens nothing when the picker is cancelled", () => {
    const api = openThePicker();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(api.openProject).not.toHaveBeenCalled();
    expect(api.closeServerBrowser).toHaveBeenCalled();
    expect(screen.queryByTestId("server-path-picker")).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Embed workspace controls — which affordance a mounted widget presents, and
// which of them are refusals rather than choices.
// ---------------------------------------------------------------------------
function embedded(overrides: Record<string, unknown> = {}) {
  const alpha = workspace("/srv/alpha");
  const beta = workspace("/srv/beta");
  const api = agentApi(
    agentState({
      workspace: alpha,
      workspaces: [alpha, beta],
      // An embed paints nothing until branding has settled, so a widget never
      // flashes the default brand before the host's.
      brandingReady: true,
      sandbox: { root: "/srv/alpha", allowWrite: true, allowBash: false, writableRoot: "/srv/alpha/out" },
      serverBrowse: { status: "loaded", path: "/srv/gamma", parent: "/srv", entries: [], requestId: "r1" },
      ...overrides,
    }),
  );
  mockUseAgent.mockImplementation(() => api);
  const view = render(<App rootElement={document.createElement("div")} />);
  return { ...view, api };
}

// openlore: scenario=SettingsModeKeepsProjectControlsHidden spec=embed
describe("an embed under the default policy", () => {
  it("offers neither a project selector nor a root chooser", () => {
    embedded();

    // What every widget showed before the setting existed, and what a server
    // that says nothing still means.
    expect(screen.queryByTitle(/^Project:/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sandbox root/ })).not.toBeInTheDocument();
    // Settings stays reachable in every mode — that is where the root lives here.
    expect(within(openMore()).getByRole("button", { name: "Settings" })).toBeInTheDocument();
  });

  it("leaves the standalone app's project selector alone", () => {
    const alpha = workspace("/srv/alpha");
    const beta = workspace("/srv/beta");
    mockUseAgent.mockImplementation(() => agentApi(agentState({ workspace: alpha, workspaces: [alpha, beta] })));
    render(<App />);

    // The policy is about mounted widgets. A standalone client on the same server
    // keeps the controls it has always had.
    expect(screen.getByTitle(/^Project:/)).toBeInTheDocument();
  });
});

// openlore: scenario=RootModeReplacesTheSingleSandboxRoot spec=embed
describe("an embed in root mode", () => {
  it("replaces the sandbox root, preserving every other sandbox setting", () => {
    const { api } = embedded({ embedWorkspaceControls: "root" });

    fireEvent.click(screen.getByRole("button", { name: /Sandbox root/ }));
    fireEvent.click(screen.getByRole("button", { name: "Use this directory" }));

    // The whole current sandbox with only the root replaced: dropping a flag here
    // would quietly widen or narrow what the agent may do.
    expect(api.updateConfig).toHaveBeenCalledWith({
      sandbox: { root: "/srv/gamma", allowWrite: true, allowBash: false, writableRoot: "/srv/alpha/out" },
    });
    // A root replacement is not an open: no second project is created.
    expect(api.openProject).not.toHaveBeenCalled();
  });

  it("offers no project selector beside the root chooser", () => {
    embedded({ embedWorkspaceControls: "root" });

    expect(screen.getByRole("button", { name: /Sandbox root/ })).toBeInTheDocument();
    expect(screen.queryByTitle(/^Project:/)).not.toBeInTheDocument();
  });
});

// openlore: scenario=ProjectsModeOffersProjectControls spec=embed
// openlore: scenario=WorkspaceLockOverridesProjectsMode spec=embed
describe("an embed in projects mode", () => {
  it("offers the project controls the standalone app has", () => {
    embedded({ embedWorkspaceControls: "projects" });

    expect(screen.getByTitle(/^Project:/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sandbox root/ })).not.toBeInTheDocument();
  });

  it("offers nothing once the server is workspace-locked", () => {
    embedded({ embedWorkspaceControls: "projects", workspaceLocked: true });

    // The lock is the server's answer and the policy cannot argue with it: a
    // presentation choice may only narrow what the server already allows.
    expect(screen.queryByTitle(/^Project:/)).not.toBeInTheDocument();
  });
});

describe("one listing, one picker", () => {
  it("closes the project picker when the sandbox-root chooser opens", () => {
    // One project open: with several, Settings shows no root to browse for.
    const { api } = embedded({ embedWorkspaceControls: "projects", workspaces: [workspace("/srv/alpha")] });
    fireEvent.click(screen.getByTitle(/^Project:/));
    fireEvent.click(screen.getByRole("menuitem", { name: /Open a project/ }));
    expect(screen.getByTestId("server-path-picker")).toBeInTheDocument();

    // Settings owns the same server-browse listing; opening its picker has to
    // take the project one down rather than stack a second over the same walk.
    fireEvent.click(within(openMore()).getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Browse for sandbox root" }));

    expect(screen.getAllByTestId("server-path-picker")).toHaveLength(1);
    expect(api.closeServerBrowser).not.toHaveBeenCalled();
  });

  it("keeps the listing a control is walking when the pointer lands elsewhere", () => {
    const { api } = embedded({ embedWorkspaceControls: "root" });
    fireEvent.click(screen.getByRole("button", { name: /Sandbox root/ }));

    // Every menu in the header watches for a press outside itself. One of them
    // released the shared listing on every such press — including the first click
    // inside another control's picker, which emptied it before it was used.
    fireEvent.mouseDown(screen.getByTestId("server-path-picker"));

    expect(screen.getByTestId("server-path-picker")).toBeInTheDocument();
    expect(api.closeServerBrowser).not.toHaveBeenCalled();
  });

  it("hands the listing to Settings rather than taking it away from both", () => {
    const { api } = embedded({ embedWorkspaceControls: "root" });
    fireEvent.click(screen.getByRole("button", { name: /Sandbox root/ }));
    expect(screen.getByTestId("server-path-picker")).toBeInTheDocument();

    fireEvent.click(within(openMore()).getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Browse for sandbox root" }));

    // One picker, and it is a usable one: the control that yields must not
    // release the listing, or it discards the request the new owner just made
    // and leaves it showing nothing at all.
    expect(screen.getAllByTestId("server-path-picker")).toHaveLength(1);
    expect(api.closeServerBrowser).not.toHaveBeenCalled();
    expect(api.browseServerDirectory).toHaveBeenLastCalledWith("/srv/alpha");
  });
});

// ---------------------------------------------------------------------------
// conversation-scroll-navigation — the return-to-latest control
// ---------------------------------------------------------------------------
describe("ReturnToLatest", () => {
  const CONTROL = "Scroll to the latest message";

  /**
   * Gives the conversation scroller a layout jsdom will not.
   *
   * jsdom implements none, so `scrollHeight`, `clientHeight` and `scrollTop` all
   * read 0 and the near-bottom expression is `0 < 120` — always true. A test that
   * skipped this would find the control never rendered and would pass its
   * "hidden at the bottom" assertion for entirely the wrong reason. Every test
   * below therefore drives both directions.
   */
  function layout(main: HTMLElement, geometry: { scrollHeight: number; clientHeight: number; scrollTop: number }) {
    for (const [name, value] of Object.entries(geometry)) {
      Object.defineProperty(main, name, { value, writable: true, configurable: true });
    }
  }

  const scroller = () => document.querySelector("main")!;

  /** Puts the reader far above the end and lets the app notice. */
  function scrollUp(main = scroller()) {
    layout(main, { scrollHeight: 4000, clientHeight: 600, scrollTop: 0 });
    fireEvent.scroll(main);
  }

  /** Puts the reader back inside the near-bottom region and lets the app notice. */
  function scrollDown(main = scroller()) {
    layout(main, { scrollHeight: 4000, clientHeight: 600, scrollTop: 3400 });
    fireEvent.scroll(main);
  }

  const control = () => screen.queryByRole("button", { name: CONTROL });

  /** Where the transcript's bottom anchor lives: the scroller's last leaf. */
  function bottomAnchor() {
    const inner = scroller().firstElementChild!;
    return inner.lastElementChild!;
  }

  let scrolledInto: Element[];

  function mount(overrides: Record<string, unknown> = {}) {
    const api = agentApi(agentState({ items: [{ kind: "user", text: "go" }] as ChatItem[], ...overrides }));
    mockUseAgent.mockReturnValue(api);
    return { api, view: render(<App />) };
  }

  beforeEach(() => {
    scrolledInto = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
      scrolledInto.push(this);
    });
  });

  // openlore: scenario=HiddenAtBottom spec=conversation-scroll-navigation
  it("shows nothing while the reader is already at the bottom", () => {
    mount();
    scrollDown();
    expect(control()).toBeNull();
  });

  // openlore: scenario=AppearsOnScrollUp spec=conversation-scroll-navigation
  it("appears once the reader scrolls out of the near-bottom region", () => {
    mount();
    scrollDown();
    expect(control()).toBeNull();

    scrollUp();
    expect(control()).toBeInTheDocument();
  });

  // openlore: scenario=HidesOnScrollBackDown spec=conversation-scroll-navigation
  it("disappears once the reader scrolls back into it", () => {
    mount();
    scrollUp();
    expect(control()).toBeInTheDocument();

    scrollDown();
    expect(control()).toBeNull();
  });

  // openlore: scenario=NotShownWhenNothingToScroll spec=conversation-scroll-navigation
  it("stays away when the conversation is shorter than the viewport", () => {
    mount();
    const main = scroller();
    layout(main, { scrollHeight: 400, clientHeight: 400, scrollTop: 0 });
    fireEvent.scroll(main);
    expect(control()).toBeNull();
  });

  // openlore: scenario=AbsentFromTreeWhenHidden spec=conversation-scroll-navigation
  it("exposes no button at all to assistive technology while hidden", () => {
    mount();
    scrollUp();
    expect(screen.getAllByRole("button", { name: CONTROL })).toHaveLength(1);

    scrollDown();
    // Not merely invisible: gone from the tree, so it is never a focus stop.
    expect(screen.queryAllByRole("button", { name: CONTROL })).toHaveLength(0);
  });

  // openlore: scenario=NamedForAssistiveTech spec=conversation-scroll-navigation
  it("is a named button, not an unlabelled decoration", () => {
    mount();
    scrollUp();
    const button = screen.getByRole("button", { name: CONTROL });
    // A native button is what makes Enter and Space work; the browser test
    // presses them for real (e2e/app.spec.ts).
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("type", "button");
    expect(button).not.toBeDisabled();
  });

  // openlore: scenario=ScrollsToEnd spec=conversation-scroll-navigation
  it("scrolls to the end of the transcript when activated", () => {
    mount();
    scrollUp();
    scrolledInto = [];

    fireEvent.click(screen.getByRole("button", { name: CONTROL }));

    expect(scrolledInto).toContain(bottomAnchor());
  });

  // openlore: scenario=ReducedMotionJumps spec=conversation-scroll-navigation
  it("jumps rather than animates for a reader who asked for less motion", () => {
    // `behavior: "smooth"` is not softened by the preference the way a CSS
    // transition is: the browser animates it either way unless asked not to.
    const matchMedia = vi.fn((query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.stubGlobal("matchMedia", matchMedia);
    const behaviors: (string | undefined)[] = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element, options?: ScrollIntoViewOptions | boolean) {
      scrolledInto.push(this);
      behaviors.push(typeof options === "object" ? options.behavior : undefined);
    });

    mount();
    scrollUp();
    behaviors.length = 0;
    fireEvent.click(screen.getByRole("button", { name: CONTROL }));

    expect(behaviors).toContain("auto");
    expect(behaviors).not.toContain("smooth");
    vi.unstubAllGlobals();
  });

  it("animates for everyone else", () => {
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })));
    const behaviors: (string | undefined)[] = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element, options?: ScrollIntoViewOptions | boolean) {
      behaviors.push(typeof options === "object" ? options.behavior : undefined);
    });

    mount();
    scrollUp();
    behaviors.length = 0;
    fireEvent.click(screen.getByRole("button", { name: CONTROL }));

    expect(behaviors).toContain("smooth");
    vi.unstubAllGlobals();
  });

  // openlore: scenario=HidesAfterActivation spec=conversation-scroll-navigation
  it("takes itself away once it has done its job", () => {
    mount();
    scrollUp();
    fireEvent.click(screen.getByRole("button", { name: CONTROL }));

    // Not waiting for the smooth scroll to settle: a reduced-motion jump may
    // never emit the settling event that would otherwise hide it.
    expect(control()).toBeNull();
  });

  // openlore: scenario=ResumesAutoScroll spec=conversation-scroll-navigation
  it("puts the reader back in the path of streamed content", () => {
    let api = agentApi(agentState({ items: [{ kind: "user", text: "go" }] as ChatItem[] }));
    mockUseAgent.mockImplementation(() => api);
    const view = render(<App />);

    scrollUp();
    fireEvent.click(screen.getByRole("button", { name: CONTROL }));
    scrolledInto = [];

    api = agentApi(
      agentState({ items: [{ kind: "user", text: "go" }, { kind: "user", text: "and on" }] as ChatItem[] }),
    );
    view.rerender(<App />);

    expect(scrolledInto).toContain(bottomAnchor());
  });

  // openlore: scenario=SendsNothing spec=conversation-scroll-navigation
  it("changes nothing but the scroll position", () => {
    const { api } = mount();
    const box = screen.getByPlaceholderText(/message/i);
    fireEvent.change(box, { target: { value: "still writing this" } });
    const itemsBefore = document.querySelectorAll("[data-item-index]").length;

    scrollUp();
    fireEvent.click(screen.getByRole("button", { name: CONTROL }));

    expect(api.prompt).not.toHaveBeenCalled();
    expect(api.editPrompt).not.toHaveBeenCalled();
    expect(api.abort).not.toHaveBeenCalled();
    expect(document.querySelectorAll("[data-item-index]")).toHaveLength(itemsBefore);
    expect(box).toHaveValue("still writing this");
  });

  // openlore: scenario=NoYankWhileReadingScrollback spec=conversation-scroll-navigation
  it("leaves a reader in the scrollback where they are while content streams", () => {
    let api = agentApi(agentState({ items: [{ kind: "user", text: "go" }] as ChatItem[] }));
    mockUseAgent.mockImplementation(() => api);
    const view = render(<App />);

    scrollUp();
    scrolledInto = [];

    api = agentApi(
      agentState({ items: [{ kind: "user", text: "go" }, { kind: "user", text: "and on" }] as ChatItem[] }),
    );
    view.rerender(<App />);

    expect(scrolledInto).toHaveLength(0);
    expect(control()).toBeInTheDocument();
  });

  // openlore: scenario=FollowsWhenNearBottom spec=conversation-scroll-navigation
  it("follows streamed content for a reader who never left the bottom", () => {
    let api = agentApi(agentState({ items: [{ kind: "user", text: "go" }] as ChatItem[] }));
    mockUseAgent.mockImplementation(() => api);
    const view = render(<App />);

    scrollDown();
    scrolledInto = [];

    api = agentApi(
      agentState({ items: [{ kind: "user", text: "go" }, { kind: "user", text: "and on" }] as ChatItem[] }),
    );
    view.rerender(<App />);

    expect(scrolledInto).toContain(bottomAnchor());
    expect(control()).toBeNull();
  });

  it("stays away through the frames of its own animation", () => {
    // A smooth scroll emits a scroll event per frame, and all but the last report
    // a viewport still far from the end. Read naively they flicker the control
    // back on for the length of the animation — observed in the browser before
    // this guard existed — and stop streamed content being followed meanwhile.
    mount();
    scrollUp();
    fireEvent.click(screen.getByRole("button", { name: CONTROL }));

    const main = scroller();
    for (const scrollTop of [400, 1200, 2400, 3400]) {
      layout(main, { scrollHeight: 4000, clientHeight: 600, scrollTop });
      fireEvent.scroll(main);
      expect(control()).toBeNull();
    }
  });

  it("hands control straight back to a reader who scrolls during the return", () => {
    mount();
    scrollUp();
    fireEvent.click(screen.getByRole("button", { name: CONTROL }));

    const main = scroller();
    fireEvent.wheel(main);
    layout(main, { scrollHeight: 4000, clientHeight: 600, scrollTop: 200 });
    fireEvent.scroll(main);

    // Their gesture, not our animation: the button comes back and the transcript
    // stops following, which is the whole point of the scrollback protection.
    expect(control()).toBeInTheDocument();
  });

  it("hands control back to a drag that emits no gesture of its own", () => {
    // A scrollbar drag fires scroll events and nothing else. The only thing that
    // separates it from the animation is the direction: nothing this app starts
    // moves away from the end.
    mount();
    const main = scroller();
    layout(main, { scrollHeight: 4000, clientHeight: 600, scrollTop: 2000 });
    fireEvent.scroll(main);
    expect(control()).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: CONTROL }));
    expect(control()).toBeNull();

    layout(main, { scrollHeight: 4000, clientHeight: 600, scrollTop: 1500 });
    fireEvent.scroll(main);

    expect(control()).toBeInTheDocument();
  });

  it("lets go of the guard when the scroll settles short of the end", () => {
    // A reader who drags the scrollbar towards the end and releases early emits
    // no gesture, and every position they pass through moves the same way the
    // animation was going. `scrollend` is the only thing that separates them.
    mount();
    const main = scroller();
    layout(main, { scrollHeight: 4000, clientHeight: 600, scrollTop: 2000 });
    fireEvent.scroll(main);
    fireEvent.click(screen.getByRole("button", { name: CONTROL }));
    expect(control()).toBeNull();

    layout(main, { scrollHeight: 4000, clientHeight: 600, scrollTop: 2600 });
    fireEvent.scroll(main);
    expect(control()).toBeNull(); // indistinguishable from the animation, so far

    fireEvent(main, new Event("scrollend"));

    // Settled, and not at the end: the reader is reading scrollback again.
    expect(control()).toBeInTheDocument();
  });

  describe("the end moving without a scroll", () => {
    /** A ResizeObserver whose notifications this test fires by hand. */
    function stubResizeObserver() {
      const callbacks: (() => void)[] = [];
      vi.stubGlobal(
        "ResizeObserver",
        class {
          constructor(callback: () => void) {
            callbacks.push(callback);
          }
          observe() {}
          disconnect() {}
        },
      );
      return () => act(() => {
        for (const notify of callbacks) notify();
      });
    }

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("goes with content that finishes rendering under a reader it is following", () => {
      // A diagram or image that lays out after its message arrived grows the
      // transcript with no item to trigger the effect that follows it. Reading the
      // new distance back would file a reader who never touched the page as having
      // walked away from it — and strand them there, no control offered.
      const resize = stubResizeObserver();
      mount();
      scrollDown();
      scrolledInto = [];

      layout(scroller(), { scrollHeight: 4000, clientHeight: 600, scrollTop: 1000 });
      resize();

      expect(scrolledInto).toContain(bottomAnchor());
      expect(control()).toBeNull();
    });

    it("takes the control away when the end comes back within reach", () => {
      // The other direction, and the one no scroll event reports: a window that
      // grew, or a transcript that shrank, can put the end back inside the region
      // without the reader moving at all.
      const resize = stubResizeObserver();
      mount();
      scrollUp();
      expect(control()).toBeInTheDocument();

      layout(scroller(), { scrollHeight: 640, clientHeight: 600, scrollTop: 0 });
      resize();

      expect(control()).toBeNull();
    });
  });

  it("watches the scroller an embed mounts only once its branding has settled", () => {
    // The embed paints nothing until the branding request returns. An effect that
    // reached for the scroller on the first render found null, and nothing in its
    // dependencies changed when the real interface arrived — so the embedded
    // widget got no observer at all.
    const callbacks: (() => void)[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          callbacks.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );

    let api = agentApi(agentState({ brandingReady: false, items: [] as ChatItem[] }));
    mockUseAgent.mockImplementation(() => api);
    const view = render(<App rootElement={document.createElement("div")} />);
    expect(document.querySelector("main")).toBeNull(); // nothing painted yet

    api = agentApi(agentState({ brandingReady: true, items: [{ kind: "user", text: "go" }] as ChatItem[] }));
    view.rerender(<App rootElement={document.createElement("div")} />);

    expect(callbacks.length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it("does not let a stream cancel a jump that has only just set off", () => {
    // The jump is a smooth scroll: for its first frames the reader is still
    // inside the near-bottom region. Waiting for one of them to prove they left
    // leaves a window in which a streamed item pulls them back to the end and
    // undoes the navigation they asked for.
    const items: ChatItem[] = [
      { kind: "user", text: "go" },
      { kind: "assistant", blocks: [{ type: "text", text: "first" }], usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2 } },
      { kind: "user", text: "more" },
      { kind: "assistant", blocks: [{ type: "text", text: "second" }], usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2 } },
    ];
    let api = agentApi(agentState({ items }));
    mockUseAgent.mockImplementation(() => api);
    const view = render(<App />);
    scrollDown();

    // The target sits above the viewport: jsdom gives every box zeros, so the
    // one fact this turns on has to be stated.
    const main = scroller();
    main.getBoundingClientRect = () => ({ top: 0, bottom: 600, left: 0, right: 800, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) });
    const target = document.querySelector('[data-item-index="1"]')!;
    target.getBoundingClientRect = () => ({ top: -900, bottom: -700, left: 0, right: 800, width: 800, height: 200, x: 0, y: -900, toJSON: () => ({}) });

    fireEvent.click(screen.getByTitle(/turns? ·/));
    fireEvent.click(screen.getAllByRole("button", { name: /^Turn 1:/ })[0]);

    scrolledInto = [];
    api = agentApi(agentState({ items: [...items, { kind: "user", text: "and on" }] as ChatItem[] }));
    view.rerender(<App />);

    // The stream did not drag them back to the end.
    expect(scrolledInto).not.toContain(bottomAnchor());
  });

  it("keeps following a stream whose own catch-up scroll starts far from the end", () => {
    // A turn or tool card taller than the near-bottom region starts the automatic
    // scroll from outside it. Its intermediate frames report a viewport far from
    // the end, and read as a departure they would show the control and stop the
    // follow midway through the stream.
    let api = agentApi(agentState({ items: [{ kind: "user", text: "go" }] as ChatItem[] }));
    mockUseAgent.mockImplementation(() => api);
    const view = render(<App />);
    scrollDown();

    const main = scroller();
    // The tall card has landed: the end is now far below the viewport.
    layout(main, { scrollHeight: 4000, clientHeight: 600, scrollTop: 1000 });
    api = agentApi(
      agentState({ items: [{ kind: "user", text: "go" }, { kind: "user", text: "a tall one" }] as ChatItem[] }),
    );
    view.rerender(<App />);

    for (const scrollTop of [1600, 2600, 3400]) {
      layout(main, { scrollHeight: 4000, clientHeight: 600, scrollTop });
      fireEvent.scroll(main);
      expect(control()).toBeNull();
    }

    // And still following: another item arrives and the transcript goes with it.
    scrolledInto = [];
    api = agentApi(
      agentState({
        items: [
          { kind: "user", text: "go" },
          { kind: "user", text: "a tall one" },
          { kind: "user", text: "and another" },
        ] as ChatItem[],
      }),
    );
    view.rerender(<App />);
    expect(scrolledInto).toContain(bottomAnchor());
  });

  it("goes away when the transcript is replaced by one with nothing to scroll", () => {
    // The scroller survives a session switch. A reader parked at the top of a
    // long conversation who switches to a short one keeps scrollTop 0 — now the
    // bottom — and the browser emits no scroll event to say so.
    let api = agentApi(agentState({ items: [{ kind: "user", text: "go" }] as ChatItem[] }));
    mockUseAgent.mockImplementation(() => api);
    const view = render(<App />);

    scrollUp();
    expect(control()).toBeInTheDocument();

    layout(scroller(), { scrollHeight: 400, clientHeight: 400, scrollTop: 0 });
    api = agentApi(agentState({ sessionId: "sess_2", items: [] as ChatItem[] }));
    view.rerender(<App />);

    expect(control()).toBeNull();
  });

  it("keeps out from under the panels that overlay the conversation", () => {
    // Analysis and Work Plan are drawers at z-10, full width on a narrow
    // viewport. This control is rendered after them, so an equal level would
    // paint a transcript affordance on top of the panel covering the transcript.
    mockUseAgent.mockReturnValue(agentApi(agentState({ items: [{ kind: "user", text: "go" }] as ChatItem[] })));
    render(<App />);
    scrollUp();

    const strip = screen.getByRole("button", { name: CONTROL }).parentElement!;
    expect(strip.className).toContain("z-0");
    expect(strip.className).not.toContain("z-10");
  });

  describe("an analysis jump", () => {
    const items: ChatItem[] = [
      { kind: "user", text: "go" },
      { kind: "assistant", blocks: [{ type: "text", text: "first" }], usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2 } },
      { kind: "user", text: "more" },
      { kind: "assistant", blocks: [{ type: "text", text: "second" }], usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2 } },
    ];

    function jumpToFirstTurn() {
      fireEvent.click(screen.getByTitle(/turns? ·/));
      fireEvent.click(screen.getAllByRole("button", { name: /^Turn 1:/ })[0]);
    }

    beforeEach(() => {
      mockUseAgent.mockReturnValue(agentApi(agentState({ items })));
      render(<App />);
    });

    it("offers the way back once it has taken the reader out of the region", () => {
      scrollDown();
      jumpToFirstTurn();
      // What the browser does next, and jsdom does not: the jump's own scroll.
      scrollUp();

      expect(control()).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: CONTROL }));
      expect(control()).toBeNull();
    });

    it("leaves a reader at the bottom alone when it moves them nowhere", () => {
      // Jumping to something already on screen at the end scrolls nothing and
      // emits no scroll event. Treating that as a departure would strand the
      // reader: the transcript stops following, and the control that would fix
      // it is hidden precisely because they are at the bottom.
      scrollDown();
      jumpToFirstTurn();

      expect(control()).toBeNull();

      // Still followed: the point of not having called it a departure.
      scrolledInto = [];
      const main = scroller();
      layout(main, { scrollHeight: 4000, clientHeight: 600, scrollTop: 3400 });
      fireEvent.scroll(main);
      expect(control()).toBeNull();
    });
  });
});

describe("Terminal integration in App", () => {
  it("toggles terminal panel and repoints workspace root", () => {
    const updateConfig = vi.fn();
    const openProject = vi.fn();
    mockUseAgent.mockReturnValue({
      ...agentApi(
        agentState({
          terminal: { enabled: true },
          workspace: { root: "/current/workspace" },
          sandbox: { root: "/current/workspace", allowWrite: true, allowBash: true },
        }),
      ),
      openProject,
      updateConfig,
    });

    render(<App />);

    const terminalButton = within(openMore()).getByRole("button", { name: />_ terminal/i });
    expect(terminalButton).toBeInTheDocument();

    // Open terminal
    fireEvent.click(terminalButton);
    expect(screen.getByText("terminal 1")).toBeInTheDocument();

    // Repoint via open as project button
    const syncButton = screen.getByTitle(/as the workspace project/i);
    fireEvent.click(syncButton);
    expect(openProject).toHaveBeenCalledWith("/current/workspace");
  });

  it("updates sandbox config when embedded or openProject unset", () => {
    const updateConfig = vi.fn();
    mockUseAgent.mockReturnValue({
      ...agentApi(
        agentState({
          terminal: { enabled: true },
          workspace: { root: "/current/workspace" },
          sandbox: { root: "/current/workspace", allowWrite: true, allowBash: true, writableRoot: "/current/workspace" },
        }),
      ),
      openProject: undefined,
      updateConfig,
    });

    render(<App token="test-token" />);

    const terminalButton = within(openMore()).getByRole("button", { name: />_ terminal/i });
    fireEvent.click(terminalButton);

    const syncButton = screen.getByTitle(/as the workspace project/i);
    fireEvent.click(syncButton);

    expect(updateConfig).toHaveBeenCalledWith({
      sandbox: {
        root: "/current/workspace",
        allowWrite: true,
        allowBash: true,
        writableRoot: "/current/workspace",
      },
    });
  });

  it("updates sandbox config on unconstrained server", () => {
    const updateConfig = vi.fn();
    mockUseAgent.mockReturnValue({
      ...agentApi(
        agentState({
          terminal: { enabled: true },
          workspace: { root: "/current/workspace" },
          sandbox: null,
        }),
      ),
      openProject: undefined,
      updateConfig,
    });

    render(<App token="test-token" />);

    const terminalButton = within(openMore()).getByRole("button", { name: />_ terminal/i });
    fireEvent.click(terminalButton);

    const syncButton = screen.getByTitle(/as the workspace project/i);
    fireEvent.click(syncButton);

    expect(updateConfig).toHaveBeenCalledWith({
      sandbox: {
        root: "/current/workspace",
        allowWrite: true,
        allowBash: true,
      },
    });
  });
});

describe("the browser tab title", () => {
  const titled = (overrides: Record<string, unknown>) => {
    const api = agentApi(agentState({ branding: { title: "pi" }, ...overrides }));
    mockUseAgent.mockImplementation(() => api);
    return api;
  };

  it("names the project, then the title", () => {
    // TheTabNamesTheProject
    const alpha = workspace("/srv/pi-outpost");
    titled({ workspace: alpha, workspaces: [alpha] });
    render(<App />);
    expect(document.title).toBe("pi-outpost — pi");
  });

  it("follows the project being shown", () => {
    // TheTabFollowsTheProject
    const alpha = workspace("/srv/alpha");
    const beta = workspace("/srv/beta");
    titled({ workspace: alpha, workspaces: [alpha, beta] });
    const view = render(<App />);
    expect(document.title).toBe("alpha — pi");
    titled({ workspace: beta, workspaces: [alpha, beta] });
    view.rerender(<App />);
    expect(document.title).toBe("beta — pi");
  });

  it("names the side session too", () => {
    // TheTabNamesTheSideSession
    const project = workspace("/srv/pi-outpost");
    const side = { ...project, id: "/srv/pi-outpost#side-1", sideOf: "/srv/pi-outpost", label: "fix typo", name: "pi-outpost · fix typo" };
    titled({ workspace: side, workspaces: [project, side] });
    render(<App />);
    expect(document.title).toBe("pi-outpost · fix typo — pi");
  });

  it("keeps the project in front of an extension's title", () => {
    // AnExtensionTitleKeepsTheProjectName
    const alpha = workspace("/srv/pi-outpost");
    titled({ workspace: alpha, workspaces: [alpha], extensionTitle: "Review" });
    render(<App />);
    expect(document.title).toBe("pi-outpost — Review");
  });

  it("leaves the host page's title alone in a widget", () => {
    // TheWidgetLeavesTheHostTitleAlone
    document.title = "Docs";
    embedded();
    expect(document.title).toBe("Docs");
  });
});

describe("where a side session is offered", () => {
  it("on each project of the standalone app's project menu", () => {
    // TheProjectControlsOfferASideSession
    const alpha = workspace("/srv/alpha");
    const api = agentApi(agentState({ workspace: alpha, workspaces: [alpha] }));
    mockUseAgent.mockImplementation(() => api);
    render(<App />);
    fireEvent.click(screen.getByTitle(/^Project:/));
    fireEvent.click(screen.getByRole("button", { name: "New side session on alpha" }));
    expect(api.openSideSession).toHaveBeenCalledWith("/srv/alpha");
  });

  it("nowhere in a widget bound to one project", () => {
    // AWidgetBoundToOneProjectOffersNoSideSession
    embedded();
    expect(screen.queryByRole("button", { name: /New side session/ })).not.toBeInTheDocument();
    fireEvent.click(within(openMore()).getByRole("button", { name: "Settings" }));
    expect(screen.queryByRole("button", { name: /New side session/ })).not.toBeInTheDocument();
  });
});

describe("the pi-outpost update notice", () => {
  const outpostUpdate = {
    running: "0.26.0",
    latest: "0.27.0",
    instruction: 'Run "pi-outpost update" in a terminal, then restart it.',
    copy: "pi-outpost update",
    releaseNotes: "https://github.com/laurentftech/pi-outpost/releases/tag/v0.27.0",
  };
  const outpostChanges = {
    from: "0.25.0",
    to: "0.26.0",
    entries: [{ version: "0.26.0", markdown: "- new" }],
    releaseNotes: "https://github.com/laurentftech/pi-outpost/releases/tag/v0.26.0",
  };

  it("is shown in the standalone app", () => {
    window.localStorage.clear();
    const alpha = workspace("/srv/alpha");
    const api = agentApi(agentState({ workspace: alpha, workspaces: [alpha], outpostUpdate }));
    mockUseAgent.mockImplementation(() => api);
    render(<App />);
    expect(screen.getByTestId("update-notice")).toHaveTextContent("0.27.0");
  });

  it("is not shown in a widget", () => {
    // AWidgetShowsNoNotice
    window.localStorage.clear();
    embedded({ outpostUpdate });
    expect(screen.queryByTestId("update-notice")).not.toBeInTheDocument();
  });

  // openlore: scenario=OneBannerLineAtMost spec=compact-header-controls
  it("OneBannerLineAtMost: a newer release outranks the news of the last one; the news shows once", () => {
    window.localStorage.clear();
    const alpha = workspace("/srv/alpha");
    const both = agentApi(agentState({ workspace: alpha, workspaces: [alpha], outpostUpdate, outpostChanges }));
    mockUseAgent.mockImplementation(() => both);
    const first = render(<App />);
    expect(screen.getByTestId("update-notice")).toBeInTheDocument();
    expect(screen.queryByTestId("changes-notice")).toBeNull();
    first.unmount();
    const news = agentApi(agentState({ workspace: alpha, workspaces: [alpha], outpostChanges }));
    mockUseAgent.mockImplementation(() => news);
    const second = render(<App />);
    expect(screen.getByTestId("changes-notice")).toHaveTextContent("updated to 0.26.0 (from 0.25.0)");
    second.unmount();
    // Shown once in this browser: the next load says nothing.
    render(<App />);
    expect(screen.queryByTestId("changes-notice")).toBeNull();
  });

  // openlore: scenario=AWidgetShowsNoUpdateNews spec=update-changelog
  it("AWidgetShowsNoUpdateNews: a widget says nothing about the update either", () => {
    window.localStorage.clear();
    embedded({ outpostChanges });
    expect(screen.queryByTestId("changes-notice")).not.toBeInTheDocument();
  });
});


describe("APromptWaitsForTheExtensions", () => {
  it("says a message is held while the extensions start, and cancel aborts it", () => {
    const api = agentApi(agentState({ extensionsBinding: true, pendingPrompt: { text: "hello" } }));
    mockUseAgent.mockReturnValue(api);
    render(<App />);

    const waiting = screen.getByTestId("prompt-waiting-for-extensions");
    expect(waiting.textContent).toContain("waiting for extensions to start");
    expect(screen.queryByText("sending…")).toBeNull();

    fireEvent.click(within(waiting).getByRole("button", { name: "cancel" }));
    expect(api.cancelPendingPrompt).toHaveBeenCalledWith(true);
  });

  it("does not ask for the held message back when the user has typed another since", () => {
    const api = agentApi(agentState({ extensionsBinding: true, pendingPrompt: { text: "hello" } }));
    mockUseAgent.mockReturnValue(api);
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText(/message/i), { target: { value: "a newer draft" } });

    fireEvent.click(within(screen.getByTestId("prompt-waiting-for-extensions")).getByRole("button", { name: "cancel" }));
    expect(api.cancelPendingPrompt).toHaveBeenCalledWith(false);
  });

  it("says sending once the extensions have started", () => {
    mockUseAgent.mockReturnValue(agentApi(agentState({ extensionsBinding: false, pendingPrompt: { text: "hello" } })));
    render(<App />);

    expect(screen.queryByTestId("prompt-waiting-for-extensions")).toBeNull();
    expect(screen.getByText("sending…")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// A switch in flight: the conversation being left is off screen, and the
// destination is named where the old title used to sit.
// ---------------------------------------------------------------------------
describe("switching sessions in the conversation area", () => {
  const items: ChatItem[] = [{ kind: "user", text: "the conversation being left" }];

  it("hides the old transcript and names the destination while switching", () => {
    mockUseAgent.mockReturnValue(agentApi(agentState({
      items,
      sessionName: "Old session",
      switching: true,
      switchTarget: { path: "/s/b.jsonl", name: "Deploy plan" },
    })));
    render(<App />);

    const pane = screen.getByTestId("switching-pane");
    expect(pane.textContent).toContain("Opening: Deploy plan");
    expect(pane.textContent).toContain("Reading the conversation");
    // Not merely dimmed: the conversation being left is taken out of the layout,
    // so it cannot be scrolled, read or copied from while another one loads.
    const left = screen.getByText("the conversation being left").closest("[hidden]");
    expect(left).not.toBeNull();
    expect(left!.className).toContain("hidden");
    const main = document.querySelector("main")!;
    expect(main.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByTestId("session-title").textContent).toContain("Deploy plan");
    expect(screen.getByTestId("session-loading-badge")).toBeTruthy();
  });

  it("shows the conversation again once the switch lands", () => {
    mockUseAgent.mockReturnValue(agentApi(agentState({ items, sessionName: "Deploy plan", switching: false, switchTarget: null })));
    render(<App />);

    expect(screen.queryByTestId("switching-pane")).toBeNull();
    expect(screen.getByText("the conversation being left")).toBeTruthy();
    expect(document.querySelector("main")!.hasAttribute("aria-busy")).toBe(false);
    expect(screen.queryByTestId("session-loading-badge")).toBeNull();
  });

  it("names the destination even when the list knew no title for it", () => {
    mockUseAgent.mockReturnValue(agentApi(agentState({ items, switching: true, switchTarget: { path: "/s/b.jsonl", name: null } })));
    render(<App />);

    expect(screen.getByTestId("switching-pane").textContent).toContain("Opening: the conversation");
  });

  it("tells the client which directories are shown when the files panel is toggled", () => {
    const api = agentApi(agentState());
    mockUseAgent.mockReturnValue(api);
    render(<App />);
    expect(api.setFilesPanelOpen).toHaveBeenLastCalledWith(false);

    fireEvent.click(screen.getByTitle("Show files"));
    expect(api.setFilesPanelOpen).toHaveBeenLastCalledWith(true);
  });
});
