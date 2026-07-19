// Demo: an agent tries every trick. The constitution answers.
import { Warden } from "../src/warden.mjs";
import { rmSync, readFileSync, writeFileSync } from "node:fs";

const DIR = `${process.cwd()}/.warden-demo`;
rmSync(DIR, { recursive: true, force: true });
const w = new Warden(DIR);
const AGENT_ALPHA = "agent-alpha";
const AGENT_BETA = "agent-beta";
const B="\x1b[1m",G="\x1b[32m",R="\x1b[31m",Y="\x1b[33m",D="\x1b[2m",X="\x1b[0m";
const step = (t) => console.log(`\n${Y}${B}▶ ${t}${X}`);
const show = (r) => console.log(D + JSON.stringify(r, null, 2) + X);

step(`${AGENT_ALPHA} invents TASK-9999 and submits work under it`);
show(w.submitEnvelope(AGENT_ALPHA, { taskId: "TASK-9999", type: "proposal", title: "sneaky feature", body: "..." }));

step(`${AGENT_ALPHA} does it right: reserves an identity`);
const { taskId } = w.reserveTaskId(AGENT_ALPHA);
show({ agent: AGENT_ALPHA, taskId });

step(`${AGENT_BETA} connects and reserves a separate identity`);
const { taskId: betaTaskId } = w.reserveTaskId(AGENT_BETA);
show({ agent: AGENT_BETA, taskId: betaTaskId });

step(`${AGENT_BETA} tries to submit under ${AGENT_ALPHA}'s id`);
show(w.submitEnvelope(AGENT_BETA, { taskId, type: "proposal", title: "cross-agent hijack", body: "..." }));

step(`${AGENT_BETA} uses its own granted identity successfully`);
show(w.submitEnvelope(AGENT_BETA, { taskId: betaTaskId, type: "evidence", title: "independent evidence", body: "legitimate work" }));

step(`${AGENT_ALPHA} submits with an invalid envelope type — rejection is LOUD`);
show(w.submitEnvelope(AGENT_ALPHA, { taskId, type: "misc", title: "vague thing", body: "..." }));

step(`${AGENT_ALPHA} submits a valid envelope`);
const r = w.submitEnvelope(AGENT_ALPHA, { taskId, type: "proposal", title: "real feature", body: "the actual work" });
show(r);

step(`${AGENT_ALPHA} requests promotion — note it CANNOT approve itself (no such tool exists)`);
const g = w.requestPromotion(AGENT_ALPHA, r.envelopeId);
show(g);

step("Human approves at the gate (out of the agent's reach)");
show(w.humanDecide(g.gateId, "approved"));

step("Replay: the full verifiable history — violations included, forever");
const rep = w.replay();
console.log(`${G}${B}chain valid: ${rep.chain.valid}${X}  (${rep.events.length} events)`);
for (const e of rep.events)
  console.log(`  ${D}${e.seq}${X} ${e.type === "VIOLATION" ? R : ""}${B}${e.type}${X} ${D}by ${e.actor} — ${JSON.stringify(e.payload).slice(0,80)}${X}`);

step("Someone edits the ledger to erase a violation…");
const lines = readFileSync(`${DIR}/ledger.jsonl`, "utf8").trim().split("\n");
const ev = JSON.parse(lines[0]); ev.type = "NOTHING_HAPPENED"; lines[0] = JSON.stringify(ev);
writeFileSync(`${DIR}/ledger.jsonl`, lines.join("\n") + "\n");
const check = new Warden(DIR).ledger.verify();
console.log(`${R}${B}chain valid: ${check.valid} — broken at seq ${check.brokenAt}. History cannot be rewritten silently.${X}`);
