import { useRef } from "react";
import type { RecentSession, WorkspaceInfo } from "@pi-outpost/shared";
import { sessionLabel } from "../util/sessionLabel";

/**
 * A placeholder row the same height as a real `start-recent-row`, so the first
 * paint already reserves its space: nothing shifts once the list arrives.
 */
function RecentRowSkeleton() {
  return (
    <li aria-hidden="true" data-testid="start-recent-skeleton">
      <div className="flex min-h-11 w-full animate-pulse items-center gap-3 rounded-2xl border border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
        <span className="min-w-0 flex-1">
          <span className="block h-4 w-2/3 rounded bg-zinc-200 dark:bg-zinc-800" />
          <span className="mt-1.5 block h-3 w-1/3 rounded bg-zinc-100 dark:bg-zinc-900" />
        </span>
      </div>
    </li>
  );
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60]];

export function relativeTime(iso: string, now = Date.now()): string {
  const seconds = (Date.parse(iso) - now) / 1000;
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  for (const [unit, size] of UNITS) if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  return "just now";
}

/** A project chip's label: `name` is a directory basename, empty for the root project (`/`). */
function projectChipLabel(project: WorkspaceInfo): string {
  return project.name || project.root;
}

interface Props {
  workspaces: WorkspaceInfo[];
  recent: RecentSession[] | null;
  onOpenRecent: (session: RecentSession) => void;
  onStartChat: (root: string) => void;
  onOpenProject: () => void;
}

/**
 * What a new tab shows instead of whichever conversation it connected to: the newest
 * conversations across open projects, and where to start a new one.
 */
export function StartScreen({ workspaces, recent, onOpenRecent, onStartChat, onOpenProject }: Props) {
  const projects = workspaces.filter((workspace) => !workspace.sideOf);
  // The most-recently-used project is pinned to the front, decided once from
  // the first `recent` snapshot this screen sees and then held fixed: `recent`
  // arrives in stages (an index page, then a slower CLI-transcript scan), and
  // re-ranking against each stage would reorder the chips out from under a
  // pointer already moving toward one. A fuller snapshot only ever reorders
  // sessions *within* a project's history, not which project was newest.
  const pinnedRootRef = useRef<string | null>(null);
  if (pinnedRootRef.current === null && recent && recent.length > 0) pinnedRootRef.current = recent[0].root;
  const pinnedRoot = pinnedRootRef.current;
  // Base order is alphabetical by name — deterministic and independent of any
  // async data — with the pinned project, if any, moved to the front.
  const chips = [...projects].sort(
    (a, b) => (a.root === pinnedRoot ? -1 : b.root === pinnedRoot ? 1 : projectChipLabel(a).localeCompare(projectChipLabel(b))),
  );
  return (
    <div data-testid="start-screen" className="mx-auto flex w-full max-w-2xl flex-col gap-8 py-6 md:py-12">
      <section aria-labelledby="start-recent">
        <h2 id="start-recent" className="mb-3 text-sm font-semibold text-zinc-500 dark:text-zinc-400">Recent</h2>
        {recent === null ? (
          <ul className="flex flex-col gap-1.5" role="status" aria-label="Loading recent conversations…">
            <RecentRowSkeleton />
            <RecentRowSkeleton />
            <RecentRowSkeleton />
          </ul>
        ) : recent.length === 0 ? (
          <p className="text-sm text-zinc-500">No saved conversations yet.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {recent.map((session) => (
              <li key={session.path}>
                <button
                  type="button"
                  data-testid="start-recent-row"
                  onClick={() => onOpenRecent(session)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-2xl border border-zinc-200 px-4 py-2.5 text-left transition hover:-translate-y-px hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-zinc-800 dark:hover:bg-zinc-900"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-zinc-800 dark:text-zinc-200">{sessionLabel(session)}</span>
                    <span className="block truncate text-xs text-zinc-500">
                      {session.projectName} · {relativeTime(session.modified)}
                    </span>
                  </span>
                  {(session.activity === "working" || session.activity === "idle") && (
                    <span
                      data-testid="start-recent-status"
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${session.activity === "working" ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"}`}
                    >
                      {session.activity}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="start-new">
        <h2 id="start-new" className="mb-3 text-sm font-semibold text-zinc-500 dark:text-zinc-400">Start a new chat in</h2>
        <div className="flex flex-wrap gap-2">
          {chips.map((project) => (
            <button
              key={project.root}
              type="button"
              data-testid="start-project-chip"
              title={project.root}
              onClick={() => onStartChat(project.root)}
              className="min-h-11 max-w-full truncate rounded-full border border-zinc-200 px-4 text-sm text-zinc-800 transition hover:-translate-y-px hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-900"
            >
              {projectChipLabel(project)}
            </button>
          ))}
          <button
            type="button"
            data-testid="start-open-project"
            onClick={onOpenProject}
            className="min-h-11 rounded-full border border-dashed border-zinc-300 px-4 text-sm text-zinc-600 transition hover:-translate-y-px hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
          >
            Open a project…
          </button>
        </div>
      </section>
    </div>
  );
}
