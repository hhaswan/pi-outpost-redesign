import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";

for await (const line of createInterface({ input: process.stdin })) {
  const request = JSON.parse(line);
  if (request.id === undefined) continue;
  let result;
  if (request.method === "initialize") {
    await delay(Number(process.argv[2]));
    result = {
      protocolVersion: request.params.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: "slow-stdio-fixture", version: "1" },
    };
  } else if (request.method === "tools/list") {
    result = { tools: [] };
  }
  const answer = result === undefined ? { error: { code: -32601, message: "Method not found" } } : { result };
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, ...answer }) + "\n");
}
