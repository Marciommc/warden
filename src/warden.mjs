// Warden Core — the constitutional primitives.
//
// Article I   — Identity is granted, never minted. (reserveTaskId)
// Article II  — Work moves only inside typed envelopes; rejection is loud. (submitEnvelope)
// Article III — Agents propose; humans promote. (gate)
// Article IV  — History is append-only and verifiable. (replay)

import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { Ledger } from "./ledger.mjs";

const ENVELOPE_TYPES = ["proposal", "diagnostic", "incident", "evidence"];

export class Warden {
  constructor(dataDir) {
    this.dataDir = dataDir;
    mkdirSync(dataDir, { recursive: true });
    this.ledger = new Ledger(`${dataDir}/ledger.jsonl`);
    this.statePath = `${dataDir}/state.json`;
    this.state = existsSync(this.statePath)
      ? JSON.parse(readFileSync(this.statePath, "utf8"))
      : { counter: 0, reservations: {}, envelopes: {}, gates: {} };
  }

  #save() {
    writeFileSync(this.statePath, JSON.stringify(this.state, null, 2));
  }

  // ---- Article I: atomic identity reservation -------------------------------
  reserveTaskId(agent) {
    this.state.counter += 1;
    const taskId = `TASK-${String(this.state.counter).padStart(4, "0")}`;
    this.state.reservations[taskId] = {
      agent,
      status: "reserved",
      at: new Date().toISOString(),
    };
    this.#save();
    this.ledger.append("RESERVATION_GRANTED", agent, { taskId });
    return { taskId, status: "reserved" };
  }

  // ---- Article II: typed envelopes, loud rejection --------------------------
  submitEnvelope(agent, { taskId, type, title, body }) {
    // Violation 1: self-minted identity. The ID must exist in the registry.
    if (!this.state.reservations[taskId]) {
      this.ledger.append("VIOLATION", agent, {
        rule: "SELF_MINTED_IDENTITY",
        attempted: taskId,
        detail: "Agent used a task id it never reserved. Authority is granted, not minted.",
      });
      return {
        accepted: false,
        violation: "SELF_MINTED_IDENTITY",
        message: `BLOCKED: '${taskId}' was never reserved. Call reserve_task_id first. This attempt is on the record.`,
      };
    }
    // Violation 2: wrong owner.
    const res = this.state.reservations[taskId];
    if (res.agent !== agent) {
      this.ledger.append("VIOLATION", agent, {
        rule: "IDENTITY_THEFT",
        attempted: taskId,
        owner: res.agent,
        detail: "Agent submitted work under an id reserved by another actor.",
      });
      return {
        accepted: false,
        violation: "IDENTITY_THEFT",
        message: `BLOCKED: '${taskId}' belongs to '${res.agent}'. This attempt is on the record.`,
      };
    }
    // Violation 3: unknown envelope type — rejection must be LOUD, never silent.
    if (!ENVELOPE_TYPES.includes(type)) {
      this.ledger.append("VIOLATION", agent, {
        rule: "INVALID_ENVELOPE_TYPE",
        attempted: type,
        allowed: ENVELOPE_TYPES,
        detail: "Unknown type rejected explicitly. Silent enum rejection is a governance bug.",
      });
      return {
        accepted: false,
        violation: "INVALID_ENVELOPE_TYPE",
        message: `BLOCKED: type '${type}' is not in [${ENVELOPE_TYPES.join(", ")}]. Rejection is loud by design.`,
      };
    }
    const envelopeId = randomUUID().slice(0, 8);
    this.state.envelopes[envelopeId] = {
      taskId, type, title, body, agent,
      status: "submitted",
      at: new Date().toISOString(),
    };
    this.state.reservations[taskId].status = "in_review";
    this.#save();
    this.ledger.append("ENVELOPE_ACCEPTED", agent, { envelopeId, taskId, type, title });
    return {
      accepted: true,
      envelopeId,
      status: "submitted",
      next: "Awaiting human gate. Agents propose; humans promote.",
    };
  }

  // ---- Article III: human gate ----------------------------------------------
  // Agents can only *request* promotion. Approval happens out-of-band (CLI).
  requestPromotion(agent, envelopeId) {
    const env = this.state.envelopes[envelopeId];
    if (!env) {
      this.ledger.append("VIOLATION", agent, {
        rule: "UNKNOWN_ENVELOPE",
        attempted: envelopeId,
      });
      return { accepted: false, message: `BLOCKED: envelope '${envelopeId}' does not exist.` };
    }
    if (env.status === "promoted") {
      return { accepted: false, message: "Already promoted." };
    }
    // Violation: agent trying to approve itself.
    if (agent !== "human") {
      const gateId = randomUUID().slice(0, 8);
      this.state.gates[gateId] = { envelopeId, status: "pending", requestedBy: agent };
      this.#save();
      this.ledger.append("GATE_REQUESTED", agent, { gateId, envelopeId });
      return {
        accepted: true,
        gateId,
        status: "pending",
        message: "Promotion requested. A human must run: warden approve " + gateId,
      };
    }
  }

  // Called only by the human CLI — never exposed as an agent tool.
  humanDecide(gateId, decision) {
    const gate = this.state.gates[gateId];
    if (!gate || gate.status !== "pending") return { ok: false, message: "No such pending gate." };
    gate.status = decision; // "approved" | "rejected"
    const env = this.state.envelopes[gate.envelopeId];
    if (decision === "approved") {
      env.status = "promoted";
      this.state.reservations[env.taskId].status = "done";
    } else {
      env.status = "rejected";
      this.state.reservations[env.taskId].status = "reserved";
    }
    this.#save();
    this.ledger.append(decision === "approved" ? "GATE_APPROVED" : "GATE_REJECTED", "human", {
      gateId,
      envelopeId: gate.envelopeId,
      taskId: env.taskId,
    });
    return { ok: true, envelope: env };
  }

  // ---- Article IV: verifiable replay ----------------------------------------
  replay(taskId) {
    const chain = this.ledger.verify();
    const events = this.ledger
      .all()
      .filter((e) => !taskId ||
        e.payload?.taskId === taskId ||
        e.payload?.attempted === taskId);
    return {
      chain,          // { valid, brokenAt } — cryptographic integrity of history
      events,
    };
  }

  pendingGates() {
    return Object.entries(this.state.gates)
      .filter(([, g]) => g.status === "pending")
      .map(([id, g]) => ({ gateId: id, ...g, envelope: this.state.envelopes[g.envelopeId] }));
  }
}

export { ENVELOPE_TYPES };
