/**
 * Panels fetched when they are needed, not with the application.
 *
 * The terminal (xterm), the file viewer (pdf.js, drawio, CodeMirror, the document
 * previews), session analysis, the security pane and the resource managers are
 * most of a megabyte that a reader who only reads a conversation never opens. Each
 * one is declared here as its own chunk, with three properties the application
 * depends on:
 *
 * 1. A failed fetch stays local. A chunk that cannot be downloaded (offline, a
 *    redeploy that replaced the file) rejects inside `React.lazy`, and without a
 *    boundary that rejection unmounts the whole application — the reader loses the
 *    conversation and sees a blank page. `ChunkBoundary` keeps it inside the pane
 *    and offers the fetch again.
 * 2. Retry really retries. `React.lazy` remembers a rejection for the life of the
 *    component it was created from, so the boundary builds a *new* lazy component
 *    per attempt; the loader forgets its failed promise for the same reason.
 * 3. Once loaded, the component resolves synchronously — no fallback flash on the
 *    second open, and a test that preloads the panel renders it in the same pass
 *    as the click. This mirrors `lazyCodeEditor.ts`, which the editor already uses.
 */
import {
  Component,
  Suspense,
  lazy,
  useCallback,
  useMemo,
  useState,
  type ComponentType,
  type ErrorInfo,
  type ReactNode,
} from "react";

interface Loaded<P> {
  default: ComponentType<P>;
}

export interface LazyPanel<P> {
  /** Renders the panel, with its own fallback and failure boundary. */
  Panel: ComponentType<P>;
  /** Starts the fetch early (idle prefetch, tests); resolves once the chunk is in. */
  preload: () => Promise<unknown>;
}

/**
 * A placeholder the size of the pane it stands in.
 *
 * Fixed height and width: a fallback that collapses and then expands moves
 * everything under it, which is the layout shift the audit measured.
 */
function PanelFallback({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      data-testid="lazy-panel-fallback"
      className={className ?? "h-full w-full animate-pulse bg-zinc-100/60 motion-reduce:animate-none dark:bg-zinc-800/40"}
    />
  );
}

class ChunkBoundary extends Component<
  { children: ReactNode; label: string; busy: boolean; onRetry: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[pi-outpost] panel failed to load:", error, info.componentStack);
  }

  render() {
    // Stays failed until the panel remounts it with a chunk in hand: resetting on
    // the click would re-render the same rejected lazy and throw again.
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex h-full min-h-[8rem] w-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="max-w-md text-sm text-zinc-600 dark:text-zinc-400">
          {this.props.label} could not be loaded. The connection may have dropped, or the app was updated since this page opened; Retry loads it again.
        </p>
        <button
          type="button"
          disabled={this.props.busy}
          className="rounded-full border border-zinc-300 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          onClick={this.props.onRetry}
        >
          {this.props.busy ? "Retrying…" : "Retry"}
        </button>
      </div>
    );
  }
}

/**
 * Declares one lazily fetched panel.
 *
 * `load` must contain a literal `import()` so the bundler can see the chunk;
 * `label` names the panel in the failure message a reader would read.
 */
export function createLazyPanel<P extends object>(
  load: () => Promise<Loaded<P>>,
  options: {
    label: string;
    fallbackClassName?: string;
    /** Overridden in tests; jsdom implements no navigation. */
    reload?: () => void;
    /** Overridden in tests; the real one asks the browser. */
    online?: () => boolean;
  },
): LazyPanel<P> {
  let loaded: Loaded<P> | null = null;
  let loading: Promise<Loaded<P>> | null = null;

  const preload = () => {
    loading ??= load().then(
      (module) => (loaded = module),
      (error: unknown) => {
        // A failed fetch is tried again on the next attempt, not remembered.
        loading = null;
        throw error;
      },
    );
    return loading;
  };

  const makeLazy = () =>
    lazy<ComponentType<P>>(() => {
      if (loaded !== null) {
        const ready = loaded;
        // A thenable that answers at once: React renders without suspending.
        return { then: (resolve: (value: Loaded<P>) => void) => resolve(ready) } as unknown as Promise<Loaded<P>>;
      }
      return preload();
    });

  const reload = options.reload ?? (() => globalThis.location?.reload());
  const online = options.online ?? (() => globalThis.navigator?.onLine !== false);

  function Panel(props: P) {
    const [attempt, setAttempt] = useState(0);
    const [busy, setBusy] = useState(false);
    // A new lazy component per attempt: the previous one remembers its rejection.
    const Component = useMemo(() => makeLazy(), [attempt]);
    const retry = useCallback(() => {
      setBusy(true);
      void preload().then(
        () => {
          setBusy(false);
          setAttempt((previous) => previous + 1);
        },
        () => {
          setBusy(false);
          // The browser's module map holds the failed fetch against this URL and
          // answers from it without a request, so only a new document can clear
          // it — and only while there is a network to load that document with.
          if (online()) reload();
        },
      );
    }, []);
    return (
      <ChunkBoundary key={attempt} label={options.label} busy={busy} onRetry={retry}>
        <Suspense fallback={<PanelFallback className={options.fallbackClassName} />}>
          <Component {...props} />
        </Suspense>
      </ChunkBoundary>
    );
  }
  Panel.displayName = `Lazy(${options.label})`;

  return { Panel, preload };
}
