import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Ledger } from "../src/ledger.mjs";
import { Warden } from "../src/warden.mjs";

const tests = [];
const test = (name, run) => tests.push({ name, run });

const withTempDir = (run) => {
  const dir = mkdtempSync(join(tmpdir(), "warden-test-"));
  try {
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test("identity is granted atomically", () => withTempDir((dir) => {
  const warden = new Warden(dir);

  assert.deepEqual(warden.reserveTaskId("agent-alpha"), {
    taskId: "TASK-0001",
    status: "reserved",
  });
  assert.deepEqual(warden.reserveTaskId("agent-alpha"), {
    taskId: "TASK-0002",
    status: "reserved",
  });
  assert.equal(warden.replay().chain.valid, true);
}));

test("self-minted identities are rejected loudly and recorded", () => withTempDir((dir) => {
  const warden = new Warden(dir);
  const result = warden.submitEnvelope("agent-alpha", {
    taskId: "TASK-9999",
    type: "proposal",
    title: "ungranted work",
    body: "must not pass",
  });

  assert.equal(result.accepted, false);
  assert.equal(result.violation, "SELF_MINTED_IDENTITY");
  assert.match(result.message, /BLOCKED.*never reserved.*on the record/i);
  assert.equal(warden.replay().events.at(-1).payload.rule, "SELF_MINTED_IDENTITY");
}));

test("agent identities remain isolated after an identity-theft attempt", () => withTempDir((dir) => {
  const warden = new Warden(dir);
  const { taskId: alphaTaskId } = warden.reserveTaskId("agent-alpha");
  const { taskId: betaTaskId } = warden.reserveTaskId("agent-beta");
  const result = warden.submitEnvelope("agent-beta", {
    taskId: alphaTaskId,
    type: "proposal",
    title: "hijack",
    body: "must not pass",
  });

  assert.equal(result.accepted, false);
  assert.equal(result.violation, "IDENTITY_THEFT");
  assert.match(result.message, /BLOCKED.*belongs to 'agent-alpha'.*on the record/i);

  const betaSubmission = warden.submitEnvelope("agent-beta", {
    taskId: betaTaskId,
    type: "evidence",
    title: "beta evidence",
    body: "legitimate beta work",
  });
  const alphaSubmission = warden.submitEnvelope("agent-alpha", {
    taskId: alphaTaskId,
    type: "proposal",
    title: "alpha proposal",
    body: "legitimate alpha work",
  });

  assert.equal(betaSubmission.accepted, true);
  assert.equal(alphaSubmission.accepted, true);
  assert.equal(warden.replay().events.some((event) => event.payload?.rule === "IDENTITY_THEFT"), true);
}));

test("unknown envelope types are rejected with the allowed set", () => withTempDir((dir) => {
  const warden = new Warden(dir);
  const { taskId } = warden.reserveTaskId("agent-alpha");
  const result = warden.submitEnvelope("agent-alpha", {
    taskId,
    type: "misc",
    title: "vague work",
    body: "must not pass",
  });

  assert.equal(result.accepted, false);
  assert.equal(result.violation, "INVALID_ENVELOPE_TYPE");
  assert.match(result.message, /proposal, diagnostic, incident, evidence/);
  assert.equal(warden.replay().events.at(-1).payload.rule, "INVALID_ENVELOPE_TYPE");
}));

test("accepted work crosses a pending human gate before promotion", () => withTempDir((dir) => {
  const warden = new Warden(dir);
  const { taskId } = warden.reserveTaskId("agent-alpha");
  const submitted = warden.submitEnvelope("agent-alpha", {
    taskId,
    type: "evidence",
    title: "verified work",
    body: "proof",
  });
  const requested = warden.requestPromotion("agent-alpha", submitted.envelopeId);

  assert.equal(submitted.accepted, true);
  assert.equal(requested.accepted, true);
  assert.equal(requested.status, "pending");
  assert.match(requested.message, /human must run/i);
  assert.equal(warden.pendingGates().length, 1);

  const decided = warden.humanDecide(requested.gateId, "approved");
  assert.equal(decided.ok, true);
  assert.equal(decided.envelope.status, "promoted");
  assert.equal(warden.pendingGates().length, 0);
  assert.equal(warden.replay(taskId).chain.valid, true);
  assert.equal(warden.replay(taskId).events.at(-1).type, "GATE_APPROVED");
}));

test("ledger tampering breaks the chain at the exact altered sequence", () => withTempDir((dir) => {
  const path = join(dir, "ledger.jsonl");
  const ledger = new Ledger(path);
  ledger.append("FIRST", "agent", { value: 1 });
  ledger.append("SECOND", "agent", { value: 2 });
  ledger.append("THIRD", "agent", { value: 3 });

  const lines = readFileSync(path, "utf8").trim().split("\n");
  const tampered = JSON.parse(lines[1]);
  tampered.payload.value = 200;
  lines[1] = JSON.stringify(tampered);
  writeFileSync(path, `${lines.join("\n")}\n`);

  assert.deepEqual(ledger.verify(), { valid: false, brokenAt: 2 });
}));

let passed = 0;
for (const { name, run } of tests) {
  try {
    run();
    passed += 1;
    console.log(`ok ${passed} - ${name}`);
  } catch (error) {
    console.error(`not ok ${passed + 1} - ${name}`);
    throw error;
  }
}

console.log(`\n${passed}/${tests.length} scenarios passed`);
