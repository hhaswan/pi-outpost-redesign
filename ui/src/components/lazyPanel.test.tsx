/**
 * The lazy panels' two failure-shaped behaviours.
 *
 * A chunk that cannot be fetched rejects inside `React.lazy`. Without a boundary
 * around it that rejection unmounts the whole application — the reader loses the
 * conversation and sees a blank page (AGENTS.md records exactly that incident for
 * the PDF viewer). And a boundary that only reports is not enough either: the
 * chunk has to be fetchable again once the network is back, which `React.lazy`
 * alone never does, because it remembers the rejection for good.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLazyPanel } from "./lazyPanel";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolveFn, rejectFn) => {
    resolve = resolveFn;
    reject = rejectFn;
  });
  return { promise, resolve, reject };
}

describe("createLazyPanel", () => {
  beforeEach(() => {
    // The boundary reports the failure it caught; the test asserts behaviour, not noise.
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // scenario=FallbackHoldsThePaneWhileTheChunkArrives
  it("holds the pane with a fixed-size fallback until the chunk resolves", async () => {
    const gate = deferred<{ default: () => React.JSX.Element }>();
    const { Panel } = createLazyPanel(() => gate.promise, { label: "The test panel" });

    render(
      <div style={{ height: "300px" }}>
        <Panel />
      </div>,
    );

    const fallback = screen.getByTestId("lazy-panel-fallback");
    // Full size of the pane it stands in: a placeholder that collapses and then
    // expands moves everything under it, which is the layout shift B4 removes.
    expect(fallback.className).toContain("h-full");
    expect(fallback.className).toContain("w-full");
    expect(fallback).toHaveAttribute("aria-hidden");

    gate.resolve({ default: () => <p>panel contents</p> });
    expect(await screen.findByText("panel contents")).toBeInTheDocument();
    expect(screen.queryByTestId("lazy-panel-fallback")).not.toBeInTheDocument();
  });

  // scenario=ChunkLoadFailureStaysInsideThePane
  it("keeps a failed chunk load inside the pane instead of unmounting the app", async () => {
    const { Panel } = createLazyPanel(() => Promise.reject(new Error("Failed to fetch dynamically imported module")), {
      label: "The test panel",
    });

    render(
      <div>
        <p>the rest of the application</p>
        <Panel />
      </div>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("The test panel could not be loaded");
    // The whole point: everything beside the panel is still on screen.
    expect(screen.getByText("the rest of the application")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  // scenario=RetryFetchesTheChunkAgainAfterTheNetworkReturns
  it("fetches the chunk again when Retry is pressed and renders the panel", async () => {
    let attempts = 0;
    const reload = vi.fn();
    const { Panel } = createLazyPanel(
      () => {
        attempts += 1;
        return attempts === 1
          ? Promise.reject(new Error("Failed to fetch dynamically imported module"))
          : Promise.resolve({ default: () => <p>panel contents</p> });
      },
      { label: "The test panel", reload, online: () => true },
    );

    render(<Panel />);
    await screen.findByRole("alert");

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("panel contents")).toBeInTheDocument();
    expect(attempts).toBe(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  // scenario=RetryThatCannotFetchReloadsRatherThanSittingOnTheFailure
  it("reloads the document when the retry fails and the browser is online", async () => {
    // The browser's module map answers a second import of a URL whose fetch failed
    // from that failed entry, without a request: nothing in the page can clear it.
    const reload = vi.fn();
    const { Panel } = createLazyPanel(() => Promise.reject(new Error("Failed to fetch dynamically imported module")), {
      label: "The test panel",
      reload,
      online: () => true,
    });

    render(<Panel />);
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  // scenario=OfflineRetryKeepsTheMessageInsteadOfReloadingIntoABrowserError
  it("keeps the panel's message when the retry fails while offline", async () => {
    let attempts = 0;
    const reload = vi.fn();
    const { Panel } = createLazyPanel(
      () => {
        attempts += 1;
        return Promise.reject(new Error("Failed to fetch dynamically imported module"));
      },
      { label: "The test panel", reload, online: () => false },
    );

    render(<Panel />);
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(attempts).toBe(2));
    // A reload with no network replaces the app with the browser's error page.
    expect(reload).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent("The test panel could not be loaded");
    await waitFor(() => expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled());
  });

  // scenario=LoadedPanelRendersWithoutAnotherFallback
  it("renders synchronously once the chunk has been preloaded", async () => {
    const { Panel, preload } = createLazyPanel(() => Promise.resolve({ default: () => <p>panel contents</p> }), {
      label: "The test panel",
    });

    await preload();
    render(<Panel />);

    // No fallback pass at all: the second open of a panel must not flash.
    expect(screen.getByText("panel contents")).toBeInTheDocument();
    expect(screen.queryByTestId("lazy-panel-fallback")).not.toBeInTheDocument();
  });
});
