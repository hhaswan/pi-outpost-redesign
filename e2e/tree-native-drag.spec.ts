import { access, rm } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { makeWorkspace, startServer } from "../server/test/harness.mjs";
import { leaveStartScreen } from "./startScreen";
// A native browser drag, not a dispatched DragEvent: the windowed tree renders only the rows
// in view, so this proves a row from inside a long, partly rendered folder is still a drag
// source, and a rendered folder row a drop target, end to end to the disk.
// openlore: scenario=Drag a file onto a writable folder spec=components
test("native drag moves a file into a folder in the windowed tree", async ({ page }) => {
  const files: Record<string, string> = { "dir/keep.txt": "k", "moved.txt": "m", "bulk/dest/keep.txt": "k" };
  for (let i = 0; i < 300; i++) files[`bulk/f${String(i).padStart(3, "0")}.txt`] = "x";
  const root = await makeWorkspace(files);
  const server = await startServer(root, {}, { env: { ANTHROPIC_API_KEY: "x" } });
  try {
    await page.goto(server.base);
    await leaveStartScreen(page);
    await page.getByTitle("Show files").click();
    const src = page.getByRole("treeitem", { name: /moved\.txt/ });
    const dst = page.getByRole("treeitem", { name: /^[▸▾] dir Reference/ });
    await expect(src).toBeVisible(); await expect(dst).toBeVisible();
    await src.dragTo(dst);
    const confirm = page.getByRole("button", { name: /^Move/ });
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
    await expect.poll(async () => access(path.join(root, "dir", "moved.txt")).then(() => true, () => false), { timeout: 8000 }).toBe(true);
    await expect(page.getByRole("treeitem", { name: /moved\.txt/ })).toHaveCount(0);
    // second: expand bulk (300 rows, windowed) and drag a row from deep in the window to dir
    await page.getByRole("button", { name: "▸ bulk" }).click();
    const deep = page.getByRole("treeitem", { name: /f010\.txt/ });
    await expect(deep).toBeVisible();
    const dest = page.getByRole("treeitem", { name: /^[▸▾] dest Reference/ });
    await expect(dest).toBeVisible();
    // Windowed: far fewer rows in the DOM than the folder holds.
    expect(await page.getByRole("treeitem").count()).toBeLessThan(100);
    await deep.dragTo(dest);
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
    await expect.poll(async () => access(path.join(root, "bulk", "dest", "f010.txt")).then(() => true, () => false), { timeout: 8000 }).toBe(true);
    await expect(page.getByRole("treeitem", { name: /f010\.txt/ })).toHaveCount(0);
  } finally { await server.stop(); await rm(root, { recursive: true, force: true }); }
});
