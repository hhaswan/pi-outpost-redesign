import { spawn } from "node:child_process";
import { once } from "node:events";
import { appendFileSync, watch } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const endpoint = fileURLToPath(new URL("./slow-mcp-stdio.mjs", import.meta.url));
const pauses = [2000, 3000, 4000, 5000];

function connect(pause) {
  const child = spawn(process.execPath, [endpoint, String(pause)], { stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
  const closed = once(child, "close");
  const lines = createInterface({ input: child.stdout });
  async function request(id, method, params) {
    const response = once(lines, "line").then(([line]) => JSON.parse(line));
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    const answer = await Promise.race([response, closed.then(() => { throw new Error("MCP fixture exited early"); })]);
    if (answer.id !== id || answer.error) throw new Error(`Unexpected MCP fixture reply for ${method}`);
    return answer.result;
  }
  const ready = (async () => {
    const start = performance.now();
    const initialized = await request(1, "initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "outpost-fixture", version: "1" } });
    if (initialized.protocolVersion !== "2024-11-05") throw new Error("Unexpected MCP protocol version");
    const initializeMs = Math.round(performance.now() - start);
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
    await request(2, "tools/list");
    return { pid: child.pid, pause, initializeMs };
  })();
  return { pid: child.pid, ready, async close() { child.stdin.end(); await closed; } };
}

export default (pi) => {
  const record = (row) => appendFileSync(process.env.OUTPOST_MCP_SWITCH_LOG, JSON.stringify(row) + "\n");
  let watcher;
  let connections = [];
  let file;
  pi.on("session_start", async (event, ctx) => {
    file = ctx.sessionManager.getSessionFile();
    watcher = watch(ctx.cwd, () => {});
    connections = pauses.map(connect);
    record({ event: "open", file, pids: connections.map(({ pid }) => pid) });
    const ready = Promise.all(connections.map(({ ready }) => ready));
    const confirm = event.reason === "resume"
      ? ctx.ui.confirm("Start this session?", "The transcript should already be visible.")
      : Promise.resolve();
    const [servers] = await Promise.all([ready, confirm]);
    record({ event: "bound", file, servers });
  });
  pi.on("session_shutdown", async () => {
    const watcherClosed = once(watcher, "close");
    watcher.close();
    await Promise.all([watcherClosed, ...connections.map((connection) => connection.close())]);
    record({ event: "close", file, pids: connections.map(({ pid }) => pid), watcherClosed: true });
    connections = [];
  });
};
