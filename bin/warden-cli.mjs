#!/usr/bin/env node
// Warden CLI — the human side of the constitution.
// The gate lives here, outside the agent's reach. No MCP tool can call this.

import { Warden } from "../src/warden.mjs";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const [, , cmd, arg] = process.argv;
const PROJECT_DIR = process.cwd();
const PROJECT_DATA_DIR = resolve(join(PROJECT_DIR, ".warden"));
const DATA_DIR = resolve(process.env.WARDEN_DATA ?? PROJECT_DATA_DIR);
const SERVER_PATH = resolve(dirname(fileURLToPath(import.meta.url)), "../src/server.mjs");
const statefulCommands = new Set(["gates", "approve", "reject", "replay"]);
const warden = statefulCommands.has(cmd) ? new Warden(DATA_DIR) : null;

const B = "\x1b[1m", G = "\x1b[32m", R = "\x1b[31m", Y = "\x1b[33m", D = "\x1b[2m", X = "\x1b[0m";

switch (cmd) {
  case "init": {
    mkdirSync(PROJECT_DATA_DIR, { recursive: true });

    const gitignorePath = join(PROJECT_DIR, ".gitignore");
    const gitignore = existsSync(gitignorePath) ? readFileSync(gitignorePath, "utf8") : "";
    const entries = gitignore.split(/\r?\n/).map((line) => line.trim());
    let gitignoreUpdated = false;
    if (!entries.includes(".warden/")) {
      const eol = gitignore.includes("\r\n") ? "\r\n" : "\n";
      const separator = gitignore && !gitignore.endsWith("\n") ? eol : "";
      appendFileSync(gitignorePath, `${separator}.warden/${eol}`);
      gitignoreUpdated = true;
    }

    const config = {
      mcpServers: {
        warden: {
          command: process.execPath,
          args: [SERVER_PATH],
          env: {
            WARDEN_AGENT: process.env.WARDEN_AGENT ?? "agent",
            WARDEN_DATA: PROJECT_DATA_DIR,
          },
        },
      },
    };

    console.error(`Initialized Warden at ${PROJECT_DATA_DIR}`);
    console.error(gitignoreUpdated ? "Added .warden/ to .gitignore" : ".warden/ is already ignored");
    console.log(JSON.stringify(config, null, 2));
    break;
  }
  case "gates": {
    const pending = warden.pendingGates();
    if (!pending.length) { console.log(`${D}No pending gates.${X}`); break; }
    for (const g of pending) {
      console.log(`${Y}${B}GATE ${g.gateId}${X}  ${g.envelope.taskId}  [${g.envelope.type}]  ${g.envelope.title}`);
      console.log(`${D}  requested by ${g.requestedBy} — approve: warden approve ${g.gateId}${X}\n`);
    }
    break;
  }
  case "approve":
  case "reject": {
    const r = warden.humanDecide(arg, cmd === "approve" ? "approved" : "rejected");
    console.log(r.ok
      ? `${cmd === "approve" ? G : R}${B}${cmd.toUpperCase()}D${X} ${r.envelope.taskId} — ${r.envelope.title}`
      : `${R}${r.message}${X}`);
    break;
  }
  case "replay": {
    const { chain, events } = warden.replay(arg);
    console.log(chain.valid
      ? `${G}${B}CHAIN VALID${X} ${D}(${events.length} events shown)${X}\n`
      : `${R}${B}CHAIN BROKEN at seq ${chain.brokenAt} — history was tampered with.${X}\n`);
    for (const e of events) {
      const color = e.type === "VIOLATION" ? R : e.type.startsWith("GATE_APPROVED") ? G : "";
      console.log(`${D}${e.seq.toString().padStart(3)} ${e.ts}${X} ${color}${B}${e.type}${X} ${D}by${X} ${e.actor}`);
      console.log(`${D}    ${JSON.stringify(e.payload)}${X}`);
      console.log(`${D}    hash ${e.hash.slice(0, 16)}… ← prev ${e.prev.slice(0, 16)}…${X}`);
    }
    break;
  }
  default:
    console.log(`${B}warden${X} — constitutional runtime for AI agents

  warden init               scaffold .warden/ and print MCP config
  warden gates              list pending human gates
  warden approve <gateId>   promote an envelope (human-only)
  warden reject  <gateId>   reject an envelope (human-only)
  warden replay [taskId]    verify + print the hash-chained history
`);
}
