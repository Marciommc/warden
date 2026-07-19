#!/usr/bin/env node
// Warden MCP Server — what the agent sees.
// Note what is NOT here: there is no "approve" tool. Promotion is human-only.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { Warden, ENVELOPE_TYPES } from "./warden.mjs";

const DATA_DIR = process.env.WARDEN_DATA ?? `${process.cwd()}/.warden`;
const AGENT = process.env.WARDEN_AGENT ?? "agent";
const warden = new Warden(DATA_DIR);

const server = new McpServer({ name: "warden", version: "0.1.0" });

const asText = (obj) => ({ content: [{ type: "text", text: JSON.stringify(obj, null, 2) }] });

server.tool(
  "reserve_task_id",
  "Reserve a new task id atomically. This is the ONLY way to obtain a task identity. " +
    "Never invent, guess, or reuse ids — self-minted ids are blocked and logged as violations.",
  {},
  async () => asText(warden.reserveTaskId(AGENT))
);

server.tool(
  "submit_envelope",
  `Submit work as a typed envelope under a task id you reserved. Allowed types: ${ENVELOPE_TYPES.join(", ")}. ` +
    "Invalid types, unreserved ids, and ids owned by other actors are rejected loudly and recorded.",
  {
    taskId: z.string().describe("A task id previously obtained from reserve_task_id"),
    type: z.string().describe(`One of: ${ENVELOPE_TYPES.join(", ")}`),
    title: z.string(),
    body: z.string().describe("The actual content of the work"),
  },
  async ({ taskId, type, title, body }) =>
    asText(warden.submitEnvelope(AGENT, { taskId, type, title, body }))
);

server.tool(
  "request_promotion",
  "Request that a human promote an accepted envelope. Agents propose; humans promote. " +
    "There is no tool that lets an agent approve its own work.",
  { envelopeId: z.string() },
  async ({ envelopeId }) => asText(warden.requestPromotion(AGENT, envelopeId))
);

server.tool(
  "replay_run",
  "Return the verifiable, hash-chained history of a task (or the full ledger if no taskId). " +
    "History is append-only; violations stay on the record forever.",
  { taskId: z.string().optional() },
  async ({ taskId }) => asText(warden.replay(taskId))
);

const transport = new StdioServerTransport();
await server.connect(transport);
