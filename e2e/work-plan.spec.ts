import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { leaveStartScreen } from "./startScreen";
import { openMore } from "./openMore";

async function prompt(page: import("@playwright/test").Page, text: string) {
  const composer = page.getByRole("textbox", { name: "Message", exact: true });
  await expect(composer).toBeEnabled();
  await composer.fill(text);
  await composer.press("Enter");
}

test("agent-owned Work Plan survives reload, switches with sessions, and isolates a fork", async ({ page }) => {
  await page.goto(process.env.PI_E2E_PLANS_URL!);
  await leaveStartScreen(page);
  await expect(page.getByTitle("connected")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Work Plan" })).toHaveCount(0);

  // The scripted offline agent executes the real work_plan wire contract and
  // persists the same sidecar the extension writes in production.
  await prompt(page, "Create a plan for this release");
  const panel = page.getByRole("complementary", { name: "Work Plan" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Release plan" })).toBeVisible();
  await expect(panel.getByLabel("In progress")).toBeVisible();

  await panel.getByRole("button", { name: "Close Work Plan" }).click();
  const collapsedPlan = page.getByRole("button", { name: "Open Work Plan" });
  await collapsedPlan.hover();
  const preview = page.getByRole("tooltip");
  await expect(preview).toBeVisible();
  await expect(preview.getByText("Publish release")).toBeVisible();
  await preview.hover();
  await expect(preview).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  await collapsedPlan.hover();
  await expect(preview).toBeVisible();
  await collapsedPlan.click();
  await expect(panel).toBeVisible();

  await panel.getByRole("treeitem", { name: /Publish release/ }).click();
  await panel.getByRole("button", { name: "Release notes" }).click();
  await expect(page.getByRole("button", { name: "Close file viewer" })).toBeVisible();
  await page.getByRole("button", { name: "Close file viewer" }).click();

  await prompt(page, "Mark the release task done");
  await expect(panel.getByLabel("Done")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("complementary", { name: "Work Plan" }).getByLabel("Done")).toBeVisible();

  await page.getByRole("button", { name: "sessions" }).click();
  await page.getByRole("button", { name: /Other work/ }).click();
  await page.getByRole("alertdialog", { name: "Open conversation" }).getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Other plan" })).toBeVisible();
  await expect(page.getByRole("treeitem", { name: "Wait" })).toBeVisible();

  await page.getByRole("button", { name: "sessions" }).click();
  await page.getByRole("button", { name: /Release source/ }).click();
  await page.getByRole("alertdialog", { name: "Open conversation" }).getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Release plan" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Work Plan" }).getByLabel("Done")).toBeVisible();

  await (await openMore(page)).getByRole("button", { name: "tree" }).click();
  await page.getByRole("button", { name: /fork/i }).last().click();
  // A fork leaves the conversation on screen: it asks first.
  await page.getByRole("alertdialog", { name: "Fork conversation" }).getByRole("button", { name: "Fork" }).click();
  await expect(page.getByRole("heading", { name: "Release plan" })).toBeVisible();

  await prompt(page, "Reopen the task only in this fork");
  await expect(page.getByRole("complementary", { name: "Work Plan" }).getByLabel("In progress")).toBeVisible();

  const source = JSON.parse(await readFile(`${process.env.PI_E2E_PLAN_SOURCE}.work-plan.json`, "utf8"));
  const fork = JSON.parse(await readFile(`${process.env.PI_E2E_PLAN_FORK}.work-plan.json`, "utf8"));
  expect(source.tasks[0].status).toBe("done");
  expect(fork.tasks[0].status).toBe("in_progress");
});

test("narrow viewport automatically compacts the Work Plan and keeps the conversation visible", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 640, height: 800 });
  await page.goto(process.env.PI_E2E_MOBILE_PLAN_URL!);
  await leaveStartScreen(page);
  await expect(page.getByTitle("connected")).toBeVisible();

  const planButton = page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: /Plan$/ });
  await expect(planButton).toBeEnabled();
  await expect(page.getByRole("complementary", { name: "Work Plan" })).toHaveCount(0);
  await expect(page.getByText("Ship the release", { exact: true })).toBeVisible();

  await planButton.click();
  const narrowPanel = page.getByRole("dialog", { name: "Work Plan" });
  await expect(narrowPanel).toBeVisible();
  await narrowPanel.getByRole("button", { name: "Close Work Plan" }).click();
  await expect(narrowPanel).toHaveCount(0);

  await planButton.click();
  await expect(narrowPanel).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  // The phone sheet holds the same "Work Plan" landmark, so the panel being visible
  // proves nothing until the sheet is gone: narrowing again before the app has seen
  // the wide layout never closes the overlay, and the assertion below races it.
  await expect(page.getByTestId("phone-plan-sheet")).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Work Plan" })).toBeVisible();
  await page.setViewportSize({ width: 640, height: 800 });
  await expect(planButton).toBeEnabled();
  await expect(narrowPanel).toHaveCount(0);

  if (testInfo.project.name === "chromium") {
    await page.mouse.move(10, 180);
    await expect(page.getByRole("tooltip")).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath("workplan-narrow-compact.png"), fullPage: true });
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole("complementary", { name: "Work Plan" })).toBeVisible();
});
