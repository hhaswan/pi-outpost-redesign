import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFile, rm } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import type { ServerMessage } from "@pi-outpost/shared";
import {
  connect,
  makeWorkspace,
  startServer,
} from "../server/test/harness.mjs";
import { leaveStartScreen } from "./startScreen";
const provider = fileURLToPath(
  new URL(
    "../server/test/fixtures/scripted-tools-provider.mjs",
    import.meta.url,
  ),
);
const fixture = fileURLToPath(
  new URL("../server/test/fixtures/pptx-order.pptx", import.meta.url),
);

test("Reuse the tool after four exchanges and a session reload extracts the presentation again", async ({
  page,
}) => {
  const root = await makeWorkspace();
  const log = path.join(root, "requests.jsonl");
  const server = await startServer(
    root,
    {
      extensionPaths: [provider],
      allowedModels: [
        { provider: "scripted-tools-test", id: "scripted-tools-test" },
      ],
    },
    { env: { SCRIPTED_TOOLS_LOG: log } },
  );
  const client = connect(server.wsUrl());
  const records = async () =>
    (await readFile(log, "utf8").catch(() => ""))
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((r) => r.tools.length);
  try {
    await client.waitFor("hello", 30_000);
    client.send({
      type: "set_model",
      provider: "scripted-tools-test",
      id: "scripted-tools-test",
    });
    await client.waitFor("model_changed");
    let uploaded = "";
    const frames: ServerMessage[] = [];
    page.on("websocket", (socket) =>
      socket.on("framereceived", (event) => {
        try {
          const message: ServerMessage = JSON.parse(String(event.payload));
          frames.push(message);
          if (message.type === "file_uploaded") uploaded = message.path;
        } catch {
          /* other frames */
        }
      }),
    );
    await page.goto(server.base);
    await leaveStartScreen(page);
    await expect(page.getByTitle("connected", { exact: true })).toBeVisible();
    const composer = page.getByRole("textbox", { name: "Message", exact: true });
    async function send(text: string) {
      const seen = frames.length;
      await composer.fill(text);
      await composer.press("Enter");
      await expect.poll(() => frames.slice(seen).some((message) => message.type === "agent_end")).toBe(true);
      await expect(page.getByText("working…")).toHaveCount(0);
    }
    const bytes = [...(await readFile(fixture))];
    await composer.evaluate((target, data) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([new Uint8Array(data)], "presentation.pptx", {
          type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        }),
      );
      target.dispatchEvent(
        new DragEvent("drop", {
          bubbles: true,
          cancelable: true,
          dataTransfer: transfer,
        }),
      );
    }, bytes);
    await expect.poll(() => uploaded).not.toBe("");
    await send(
      `Read the attached deck. STEPS:${JSON.stringify([{ tool: "pptx_extract", args: { path: uploaded } }])}`,
    );
    for (let i = 0; i < 4; i++) await send(`Quiet ${i}`);
    const bound = frames.findLast((message) =>
      message.type === "hello" || message.type === "workspace_switched" || message.type === "session_replaced");
    if (!bound?.workspace) throw new Error("The browser did not bind to a conversation");
    // A second tab's first new chat can create a side session. Aim the wire
    // switch at the workspace where the browser's own turns ran.
    const bindingSeen = client.received.length;
    const { root: boundRoot, id } = bound.workspace;
    client.send({ type: "switch_workspace", root: boundRoot, id });
    await client.waitFor((message) =>
      client.received.indexOf(message) >= bindingSeen && message.type === "workspace_switched" &&
      message.workspace?.id === id);
    let seen = client.received.length;
    client.send({ type: "list_sessions" });
    const listed = await client.waitFor(
      (m) =>
        client.received.indexOf(m) >= seen && m.type === "sessions",
    );
    seen = client.received.length;
    expect(listed.type).toBe("sessions");
    if (listed.type !== "sessions") throw new Error("Expected the session list");
    const saved = listed.sessions.find((session) => session.id === bound.sessionId);
    if (!saved) throw new Error("The browser's saved conversation was not listed");
    client.send({ type: "switch_session", path: saved.path });
    await client.waitFor(
      (m) =>
        client.received.indexOf(m) >= seen && m.type === "session_replaced",
    );
    await page.reload();
    const before = (await records()).length;
    await send("Reuse the tool");
    const reused = (await records()).slice(before);
    expect(reused[0].tools).toContain("pptx_extract");
    expect(reused.at(-1).results).toHaveLength(1);
    expect(reused.at(-1).results[0]).toContain("Third in the file");
    expect(reused.at(-1).results[0]).not.toMatch(
      /not found|does not exist|error/i,
    );
    await expect(
      page.getByText("Reuse the tool", { exact: true }),
    ).toBeVisible();
    // Once aged out, a remembered direct call is still executable, with no file in the new prompt.
    for (let i = 0; i < 5; i++) await send(`Unrelated ${i}`);
    await send("Reuse the tool");
    expect((await records()).at(-1).results[0]).not.toMatch(
      /not found|does not exist|error/i,
    );
    // Repeated page reloads cannot drop the loadout; a genuinely new session must not inherit it.
    await page.reload();
    await page.reload();
    await send("Reuse the tool");
    expect((await records()).at(-1).results[0]).toContain("Third in the file");
    const browserSeen = frames.length;
    await page.getByTitle("new session", { exact: true }).click();
    await page.getByRole("button", { name: "Start new chat", exact: true }).click();
    await expect.poll(() => frames.slice(browserSeen).some((message) =>
      (message.type === "session_replaced" || message.type === "workspace_switched") &&
      message.sessionId !== bound.sessionId)).toBe(true);
    await send("Reuse the tool");
    expect((await records()).at(-1).tools).not.toContain("pptx_extract");
    expect((await records()).at(-1).results).toEqual([]);
  } finally {
    client.close();
    await server.stop();
    await rm(root, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 100,
    });
  }
});
