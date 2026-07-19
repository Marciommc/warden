import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createDashboardServer } from "../demo/serve.mjs";
import { Ledger } from "../src/ledger.mjs";

const dir = mkdtempSync(join(tmpdir(), "warden-dashboard-test-"));
const ledger = new Ledger(join(dir, "ledger.jsonl"));
ledger.append("VIOLATION", "agent-alpha", { rule: "SELF_MINTED_IDENTITY" });

const server = createDashboardServer({ dataDir: dir });
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});

try {
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const [dashboard, ledgerResponse, health, missing] = await Promise.all([
    fetch(`${base}/`),
    fetch(`${base}/ledger.jsonl`),
    fetch(`${base}/health`),
    fetch(`${base}/missing`),
  ]);

  assert.equal(dashboard.status, 200);
  assert.match(dashboard.headers.get("content-type"), /text\/html/);
  assert.match(await dashboard.text(), /CHAIN VALID/);

  assert.equal(ledgerResponse.status, 200);
  assert.match(ledgerResponse.headers.get("content-type"), /application\/x-ndjson/);
  assert.equal(JSON.parse((await ledgerResponse.text()).trim()).type, "VIOLATION");

  assert.deepEqual(await health.json(), { ok: true });
  assert.equal(missing.status, 404);
  console.log("ok 1 - dashboard serves the live ledger without dependencies");
} finally {
  await new Promise((resolve) => server.close(resolve));
  rmSync(dir, { recursive: true, force: true });
}

console.log("\n1/1 dashboard scenarios passed");
