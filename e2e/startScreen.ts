import path from "node:path";
import { realpath } from "node:fs/promises";
import type { Page } from "@playwright/test";

/**
 * A new tab of the standalone app opens on the start screen. Specs about something
 * else continue what a new tab showed before it existed: the conversation live in
 * the project the tab connected to, or a new one there when none is saved.
 */
export async function leaveStartScreen(page: Page, workspaceRoot?: string): Promise<void> {
  const start = page.getByTestId("start-screen");
  const composer = page.getByRole("textbox", { name: "Message", exact: true });
  await start.or(composer).first().waitFor({ timeout: 15_000 });
  if (!(await start.isVisible())) return;
  const rows = page.getByTestId("start-recent-row");
  await rows.first().or(page.getByText("No saved conversations yet.")).waitFor({ timeout: 15_000 });
  const origin = new URL(page.url()).origin;
  const knownProjects = [
    [process.env.PI_E2E_SERVER_URL, process.env.PI_E2E_PRIMARY_PROJECT],
    [process.env.PI_E2E_OUTCOME_URL, process.env.PI_E2E_OUTCOME_WORKSPACE],
    [process.env.PI_E2E_REVIEW_READY_URL, process.env.PI_E2E_REVIEW_READY_PRIMARY],
  ];
  const root = workspaceRoot ? await realpath(workspaceRoot)
    : knownProjects.find(([url]) => url && new URL(url).origin === origin)?.[1];
  const project = start.getByTestId("start-project-chip");
  const primaryProject = root ? project.and(page.getByTitle(root, { exact: true })) : project.first();
  const projectRows = root ? rows.filter({ hasText: path.basename(root) + " · " }) : rows;
  const live = projectRows.filter({ has: page.getByTestId("start-recent-status") });
  if (await live.count()) await live.first().click();
  else await primaryProject.click();
  await start.waitFor({ state: "detached", timeout: 15_000 });
}
