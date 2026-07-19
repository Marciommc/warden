// Warden Ledger — append-only, hash-chained event log.
// Principle: an agent cannot rewrite its own history.
// Every event links to the hash of the previous one; tampering breaks the chain.

import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const GENESIS = "0".repeat(64);

export class Ledger {
  constructor(path) {
    this.path = path;
    mkdirSync(dirname(path), { recursive: true });
    if (!existsSync(path)) appendFileSync(path, "");
  }

  #readAll() {
    const raw = readFileSync(this.path, "utf8").trim();
    if (!raw) return [];
    return raw.split("\n").map((l) => JSON.parse(l));
  }

  #lastHash() {
    const events = this.#readAll();
    return events.length ? events[events.length - 1].hash : GENESIS;
  }

  append(type, actor, payload) {
    const prev = this.#lastHash();
    const body = {
      seq: this.#readAll().length + 1,
      ts: new Date().toISOString(),
      type,           // e.g. RESERVATION_GRANTED, VIOLATION, ENVELOPE_ACCEPTED...
      actor,          // agent id or "human"
      payload,
      prev,
    };
    const hash = createHash("sha256")
      .update(prev + JSON.stringify(body))
      .digest("hex");
    const event = { ...body, hash };
    appendFileSync(this.path, JSON.stringify(event) + "\n");
    return event;
  }

  all() {
    return this.#readAll();
  }

  // Verify the full chain. Returns { valid, brokenAt }.
  verify() {
    const events = this.#readAll();
    let prev = GENESIS;
    for (const e of events) {
      const { hash, ...body } = e;
      if (body.prev !== prev) return { valid: false, brokenAt: e.seq };
      const expected = createHash("sha256")
        .update(prev + JSON.stringify(body))
        .digest("hex");
      if (expected !== hash) return { valid: false, brokenAt: e.seq };
      prev = hash;
    }
    return { valid: true, brokenAt: null, events: events.length };
  }
}
