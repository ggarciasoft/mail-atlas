// Minimal stdio smoke test: boot the built server, initialize, and list tools.
import { spawn } from "node:child_process";

const child = spawn("node", ["dist/index.js"], {
  env: {
    ...process.env,
    IMAP_USER: "test@example.com",
    IMAP_PASSWORD: "dummy",
    GMAIL_CLIENT_ID: "cid",
    GMAIL_CLIENT_SECRET: "csec",
    GMAIL_REFRESH_TOKEN: "rt",
    GRAPH_TENANT_ID: "tid",
    GRAPH_CLIENT_ID: "gcid",
    GRAPH_CLIENT_SECRET: "gcsec",
    GRAPH_USER_ID: "user@tenant.onmicrosoft.com",
  },
  stdio: ["pipe", "pipe", "inherit"],
});

let buf = "";
const pending = [];

child.stdout.on("data", (chunk) => {
  buf += chunk.toString();
  let idx;
  while ((idx = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (line) pending.push(JSON.parse(line));
  }
});

const send = (msg) => child.stdin.write(`${JSON.stringify(msg)}\n`);

const waitFor = (id) =>
  new Promise((resolve, reject) => {
    const t = setInterval(() => {
      const found = pending.find((m) => m.id === id);
      if (found) {
        clearInterval(t);
        resolve(found);
      }
    }, 20);
    setTimeout(() => {
      clearInterval(t);
      reject(new Error(`timeout waiting for id ${id}`));
    }, 5000);
  });

send({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "smoke", version: "0.0.0" },
  },
});
await waitFor(1);
send({ jsonrpc: "2.0", method: "notifications/initialized" });

send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
const toolsResp = await waitFor(2);
const names = toolsResp.result.tools.map((t) => t.name).sort();
console.log("TOOLS:", names.join(", "));

const expected = ["get_attachment", "get_email", "list_mailboxes", "search_emails"];
const okTools = JSON.stringify(names) === JSON.stringify(expected);
console.log(okTools ? "PASS: tool surface matches" : "FAIL: unexpected tools");

child.kill();
process.exit(okTools ? 0 : 1);
