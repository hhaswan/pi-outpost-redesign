/**
 * Playwright E2E test for the integrated interactive web terminal.
 */
import { expect, test, type Page } from "@playwright/test";
import { openMore } from "./openMore";
import { leaveStartScreen } from "./startScreen";

function terminalButton(page: Page) {
  return page.getByRole("dialog", { name: "Controls" }).getByRole("button", { name: />_ terminal/i });
}

async function toggleTerminalFromControls(page: Page) {
  await openMore(page);
  await terminalButton(page).click();
}

test.describe("Integrated Terminal (when disabled by default)", () => {
  test("hides terminal button and disarms shortcut on default server", async ({ page }) => {
    await page.goto(process.env.PI_E2E_SERVER_URL!);
    await leaveStartScreen(page);
    await expect(page.getByTitle("connected")).toBeVisible();

    await openMore(page);
    await expect(terminalButton(page)).toHaveCount(0);
    await page.keyboard.press("Escape");

    // Pressing Ctrl+` should not open terminal panel
    await page.keyboard.press("Control+`");
    await expect(page.getByText("terminal 1")).toHaveCount(0);
  });
});

test.describe("Integrated Terminal (when enabled via config/flag)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(process.env.PI_E2E_TERMINAL_URL!);
    await leaveStartScreen(page);
    await expect(page.getByTitle("connected")).toBeVisible();
  });

  test("opens and closes the terminal from More controls", async ({ page }) => {
    await toggleTerminalFromControls(page);
    await expect(page.getByText("terminal 1")).toBeVisible();
    await expect(page.getByTitle("New Terminal Tab")).toBeVisible();

    await toggleTerminalFromControls(page);
    await expect(page.getByText("terminal 1")).not.toBeVisible();
  });

  test("toggles terminal via Ctrl+` keyboard shortcut", async ({ page }) => {
    // Open via shortcut
    await page.keyboard.press("Control+`");
    await expect(page.getByText("terminal 1")).toBeVisible();

    // Close via shortcut
    await page.keyboard.press("Control+`");
    await expect(page.getByText("terminal 1")).not.toBeVisible();
  });

  // openlore: scenario=ConsumerInstallsKeepTheirTerminal spec=npm-install-security
  test("executes a real terminal command after opening and reopening the panel", async ({ page }) => {
    await toggleTerminalFromControls(page);
    const input = page.locator(".xterm-helper-textarea").first();
    await expect(page.locator(".xterm-rows")).toContainText(/[$#>%]/);
    await input.focus();
    await page.keyboard.type(`node -e "console.log('PI_'+'NPM12_BROWSER_OK')"`);
    await page.keyboard.press("Enter");
    await expect(page.locator(".xterm-rows")).toContainText("PI_NPM12_BROWSER_OK");
    await toggleTerminalFromControls(page);
    await toggleTerminalFromControls(page);
    await input.focus();
    await page.keyboard.type(`node -e "console.log('PI_'+'NPM12_REOPEN_OK')"`);
    await page.keyboard.press("Enter");
    await expect(page.locator(".xterm-rows")).toContainText("PI_NPM12_REOPEN_OK");
    await expect(page.getByTestId("terminal-unavailable")).toHaveCount(0);
  });

  test("supports adding and renaming terminal tabs", async ({ page }) => {
    await toggleTerminalFromControls(page);
    await expect(page.getByText("terminal 1")).toBeVisible();

    // Add second tab
    await page.getByTitle("New Terminal Tab").click();
    await expect(page.getByText("terminal 2")).toBeVisible();

    // Rename first tab on double click
    await page.getByText("terminal 1").dblclick();
    const renameInput = page.getByTestId("terminal-tab-rename-input");
    await expect(renameInput).toBeVisible();
    await renameInput.fill("Build Server");
    await renameInput.press("Enter");

    await expect(page.getByText("Build Server")).toBeVisible();
  });
});
