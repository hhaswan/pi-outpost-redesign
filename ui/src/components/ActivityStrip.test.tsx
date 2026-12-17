import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { ActivityStrip } from "./ActivityStrip";

afterEach(cleanup);
type State = ComponentProps<typeof ActivityStrip>["state"];
const base: State = {
  connected: true, authRequired: false, switching: false, agentStarting: false,
  workspace: { root: "/project", name: "Project", activity: "idle" }, workspaces: [],
  sessionId: "session-1", sessionName: "Review changes", isStreaming: false,
  pendingPrompt: null, dialogQueue: [], errors: [], gitNotice: null, switchTarget: null,
};

function status() { return screen.getByRole("status").textContent; }

describe("ActivityStrip", () => {
  it("Live transitions follow precedence", () => {
    const { rerender } = render(<ActivityStrip state={base} />);
    expect(status()).toContain("Idle");
    expect(status()).toContain("Project · Review changes");
    const update = (patch: Partial<State>) => rerender(<ActivityStrip state={{ ...base, ...patch }} />);
    update({ pendingPrompt: { text: "Run" } });
    expect(status()).toContain("Working");
    update({ isStreaming: true });
    expect(status()).toContain("Working");
    update({ isStreaming: true, dialogQueue: [{ id: "question" } as State["dialogQueue"][number]] });
    expect(status()).toContain("Waiting for you");
    update({ agentStarting: true, isStreaming: true });
    expect(status()).toContain("Starting agent");
    update({ switching: true, agentStarting: true });
    expect(status()).toContain("Switching project");
    expect(status()).toContain("Last viewed:");
    update({});
    expect(status()).toContain("Idle");
  });

  it.each([
    ["working", "Working"], ["waiting", "Waiting for you"],
    ["starting", "Starting agent"], ["ready-for-review", "Ready for review"], ["stopped", "Stopped"],
  ] as const)("Authoritative workspace activity: %s", (activity, label) => {
    render(<ActivityStrip state={{ ...base, workspace: { ...base.workspace!, activity } }} />);
    expect(status()).toContain(label);
  });

  it("a recent drop reads as reconnecting, a long one as disconnected", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1_000_000);
      render(<ActivityStrip state={{ ...base, connected: false, reconnectingSince: 1_000_000 }} />);
      expect(status()).toContain("Reconnecting… · activity unknown");
      act(() => vi.advanceTimersByTime(16_000));
      expect(status()).toContain("Disconnected · activity unknown");
    } finally { vi.useRealTimers(); }
  });

  it("Disconnected and authentication states never claim idle or live background work", () => {
    const state = { ...base, connected: false, isStreaming: true, switching: true,
      workspaces: [{ root: "/other", name: "Other", activity: "working" as const }] };
    const { rerender } = render(<ActivityStrip state={state} />);
    expect(status()).toContain("Disconnected · activity unknown");
    expect(status()).not.toContain("Idle");
    expect(screen.queryByLabelText("Other project activity")).toBeNull();
    rerender(<ActivityStrip state={{ ...state, authRequired: true }} />);
    expect(status()).toContain("Authentication required · activity unknown");
    rerender(<ActivityStrip state={{ ...base, workspace: null, sessionId: "" }} />);
    expect(status()).toContain("Connected · activity unknown");
    rerender(<ActivityStrip state={{ ...base, workspace: null }} />);
    expect(status()).toContain("Idle");
  });

  it("Historical errors do not replace current activity", () => {
    const { rerender } = render(<ActivityStrip state={{ ...base, errors: ["old", "previous failure"], isStreaming: true }} />);
    expect(status()).toContain("Working");
    expect(screen.getByText("Last error: previous failure")).toBeTruthy();
    expect(status()).not.toContain("failure");
    rerender(<ActivityStrip state={{ ...base, errors: ["previous failure"] }} />);
    expect(status()).toContain("Idle");
    rerender(<ActivityStrip state={{ ...base, switching: true, errors: ["previous failure"] }} />);
    expect(screen.queryByText("Last error: previous failure")).toBeNull();
  });

  it("Other workspace identity remains distinct for same-root side sessions", () => {
    const onSwitchWorkspace = vi.fn();
    const workspaces: State["workspaces"] = [
      { ...base.workspace!, activity: "working" },
      { root: "/project", id: "side-1", name: "Project", label: "Checks", activity: "waiting" },
      { root: "/other", name: "Other", activity: "ready-for-review" },
      { root: "/idle", name: "Quiet", activity: "idle" },
      { root: "/stopped", name: "Stopped project", activity: "stopped" },
    ];
    const { rerender } = render(<ActivityStrip state={{ ...base, workspaces }} onSwitchWorkspace={onSwitchWorkspace} />);
    expect(screen.getAllByRole("button")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Project · Checks · Waiting for you (side-1)" }));
    expect(onSwitchWorkspace).toHaveBeenCalledWith("/project", "side-1");
    fireEvent.click(screen.getByRole("button", { name: "Other · Ready for review (/other)" }));
    expect(onSwitchWorkspace).toHaveBeenLastCalledWith("/other", undefined);
    rerender(<ActivityStrip state={{ ...base, workspaces, switching: true }} onSwitchWorkspace={onSwitchWorkspace} />);
    expect(screen.getAllByRole("button").every((button: HTMLElement) => (button as HTMLButtonElement).disabled)).toBe(true);
    rerender(<ActivityStrip state={{ ...base, workspaces }} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Project · Checks · Waiting for you")).toBeTruthy();
    rerender(<ActivityStrip state={{ ...base, workspaces: [] }} />);
    expect(screen.queryByLabelText("Other project activity")).toBeNull();
  });

  it("AmbiguousChildLifecycle: uncertainty never claims that background work finished", () => {
    const workspace = { ...base.workspace!, activity: "working" as const, backgroundAgents: { running: 0, queued: 0, known: false } };
    const { rerender } = render(<ActivityStrip state={{ ...base, workspace }} />);
    expect(status()).toContain("Working");
    expect(status()).toContain("Background agent activity uncertain");
    expect(status()).not.toContain("Idle");
    expect(status()).not.toContain("0 running");
    expect(status()).not.toMatch(/all.*(done|finished|complete)/i);
    rerender(<ActivityStrip state={{ ...base, workspace, connected: false }} />);
    expect(status()).toContain("Disconnected · activity unknown");
    expect(status()).not.toContain("Working");
    expect(screen.queryByText(/Background agent/)).toBeNull();
  });

  it("Context falls back to side-session label then session identity", () => {
    const { rerender } = render(<ActivityStrip state={{ ...base, sessionName: null, workspace: { ...base.workspace!, label: "Side review" } }} />);
    expect(status()).toContain("Side review");
    rerender(<ActivityStrip state={{ ...base, sessionName: null }} />);
    expect(status()).toContain("session-1");
    rerender(<ActivityStrip state={{ ...base, sessionName: null, sessionId: "" }} />);
    expect(status()).toContain("Session not yet available");
  });

  it("a session switch says a conversation is opening, a project switch says the project is", () => {
    const { rerender } = render(<ActivityStrip state={{ ...base, switching: true, switchTarget: { path: "/s/b.jsonl", name: "Deploy plan" } }} />);
    expect(status()).toContain("Opening a conversation");
    rerender(<ActivityStrip state={{ ...base, switching: true, switchTarget: null }} />);
    expect(status()).toContain("Switching project");
  });

  it("repeated identical git failures read as one line with their count", () => {
    const { rerender } = render(<ActivityStrip state={{ ...base, gitNotice: { message: "fatal: not a git repository", count: 1 } }} />);
    expect(screen.getByTestId("git-notice").textContent).toBe("git: fatal: not a git repository");

    rerender(<ActivityStrip state={{ ...base, gitNotice: { message: "fatal: not a git repository", count: 17 } }} />);
    expect(screen.getByTestId("git-notice").textContent).toBe("git: fatal: not a git repository (\u00d717)");

    // Not while a switch is in flight: it describes the project being left.
    rerender(<ActivityStrip state={{ ...base, switching: true, gitNotice: { message: "fatal: not a git repository", count: 17 } }} />);
    expect(screen.queryByTestId("git-notice")).toBeNull();
  });

  it("is one slim line on a phone, keeping the project and session for screen readers", () => {
    render(<ActivityStrip state={base} compact />);
    const region = screen.getByRole("region", { name: "Activity" });
    expect(region).toHaveAttribute("data-compact", "true");
    expect(status()).toContain("Idle");
    // The header above already shows them: present, but not drawn.
    expect(screen.getByText("Project · Review changes")).toHaveClass("sr-only");
  });
});
