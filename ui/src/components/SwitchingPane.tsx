/**
 * What the conversation area shows while a switch is in flight.
 *
 * The transcript being left is taken off screen rather than faded: a switch from a
 * loaded session can take tens of seconds, and a dimmed conversation still reads as
 * the conversation — a reader scrolls it, copies from it, and replies into a session
 * that is already gone. This names the destination instead, and which stage it is at.
 */
export function SwitchingPane({ title, stage }: {
  /** The destination's title, when the client knows it. */
  title: string | null;
  /** How far the switch has got: the transcript is read first, then extensions bind. */
  stage: "transcript" | "extensions";
}) {
  const steps: { key: "transcript" | "extensions"; label: string }[] = [
    { key: "transcript", label: "Reading the conversation" },
    { key: "extensions", label: "Starting extensions and MCP servers" },
  ];
  return (
    <div
      data-testid="switching-pane"
      role="status"
      aria-live="polite"
      className="mx-auto flex max-w-3xl flex-col gap-3 px-4 py-6"
    >
      <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
        Opening: {title ?? "the conversation"}
      </p>
      <ul className="flex flex-col gap-1 text-sm text-zinc-600 dark:text-zinc-400">
        {steps.map((step) => {
          const done = step.key === "transcript" && stage === "extensions";
          const active = step.key === stage;
          return (
            <li key={step.key} className="flex items-center gap-2">
              <span aria-hidden="true" className="w-4 text-center">{done ? "✓" : active ? "…" : "·"}</span>
              <span className={active ? "font-medium text-zinc-800 dark:text-zinc-100" : undefined}>
                {step.label}
                {active ? "…" : ""}
              </span>
            </li>
          );
        })}
      </ul>
      {/* Fixed-height placeholders rather than a spinner over an empty pane: the
          height does not change when the transcript lands, so the switch costs no
          layout shift. */}
      <div aria-hidden="true" className="flex flex-col gap-3">
        {[0, 1, 2].map((row) => (
          <div key={row} className="h-16 rounded-2xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/40" />
        ))}
      </div>
    </div>
  );
}
