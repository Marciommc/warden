# Warden

> A constitutional runtime where AI agents cannot mint their own authority.

## Inspiration

AI agents are increasingly capable of writing code, operating tools, and coordinating work, but most agent governance still depends on prompts: “do not invent an ID,” “wait for approval,” or “report what you changed.” Those are requests, not boundaries.

The motivating failure mode was simple and repeatable: an agent could invent its own task identity, submit work under authority it was never granted, approve its own result, and leave no durable evidence of the attempt. Warden starts from the opposite thesis: governance should remain effective even when the agent is confused, misaligned, or prompt-injected.

## What it does

Warden exposes a small constitutional runtime through MCP:

1. **Identity is granted, never minted.** Agents obtain task IDs only through an atomic reservation primitive. Invented or stolen IDs are rejected and recorded.
2. **Work moves in typed envelopes.** Unknown types fail loudly with the attempted value and allowed set in the response.
3. **Agents propose; humans promote.** Agents can request promotion, but no approval capability exists on the MCP server. Approval and rejection live exclusively in the human CLI.
4. **History is append-only and verifiable.** Every reservation, submission, gate decision, and violation is written to a SHA-256 hash-chained JSONL ledger. Editing one historical event identifies the exact sequence where integrity broke.

The executable demo drives the runtime through self-minted identity, identity theft, invalid envelope type, the honest human-gated path, and deliberate ledger tampering. A live dashboard then renders the event stream, highlights violations, and verifies the chain again in the browser.

## How we built it

Warden is intentionally small: Node.js ESM, an MCP stdio server, a human-side CLI, JSON state, and an append-only JSONL ledger. The core module owns the four constitutional primitives. The MCP adapter exposes only agent-safe actions. The CLI shares the core but retains the human-only gate decision. The dashboard is one static HTML file served by a tiny `node:http` process.

The key architectural decision was to enforce governance through capability absence. The agent is not asked to avoid an approval tool; that tool does not exist on its side of the boundary. The pending gate is the only bridge between agent proposals and human authority.

Other deliberate decisions:

- Keep rejections descriptive so a blocked agent knows what it attempted, what is allowed, and that the violation is permanent.
- Append violations before returning rejection responses.
- Use a hash chain so integrity does not depend on trusting the actor that produced the history.
- Keep the reference runtime infrastructure-free and dependency-light so the protocol is easy to inspect.
- Use plain Node.js test scripts so every constitutional scenario remains executable without a test framework.

## Challenges we ran into

The hardest design problem was separating “request promotion” from “approve work” without relying on convention. The solution was a real capability boundary: promotion requests are agent-facing, while decisions are reachable only from the human CLI.

Ledger verification also needed to report the exact altered sequence, not merely a generic invalid state. Tests therefore mutate a specific event and assert the precise `brokenAt` value.

Finally, the demo had to make invisible governance properties legible. Loud terminal responses show attempted violations immediately, while the dashboard makes the permanent record and chain state visible during a screen recording.

## Accomplishments that we're proud of

- Four inspectable constitutional primitives in a compact runtime.
- No agent-facing approval, promotion, or closure capability.
- Permanent violation records with exact tamper localization.
- A complete dishonest-path and honest-path executable demo.
- A live, responsive ledger dashboard with client-side SHA-256 verification.
- An idempotent `warden init` flow that scaffolds state and prints ready-to-paste MCP configuration.
- A dependency-free test harness covering identity, envelopes, human gates, HTTP delivery, initialization, and tampering.

## What we learned

The strongest governance rule is often the capability an agent never receives. Prompts remain useful for explaining intent, but structural boundaries determine what is actually possible.

We also learned that rejection quality is part of governance. A silent enum failure hides the boundary; a loud response teaches the agent the valid protocol while preserving evidence of the attempt.

Finally, auditability changes the collaboration model. The goal is not to assume perfect honesty from an agent, but to make authority external, decisions attributable, and history independently verifiable.

## What's next for Warden

- Add a second live agent profile to make identity-theft protection visible in the demo.
- Harden the file-backed reservation registry for multiple concurrent server processes.
- Add pluggable persistence while keeping the constitutional interfaces unchanged.
- Support externally anchored or signed ledger checkpoints for stronger independent verification.
- Package adapters for more agent hosts without moving the human gate agent-side.

## Built With

- Node.js 22+
- JavaScript ESM
- Model Context Protocol
- Zod
- SHA-256
- JSON and JSONL
- HTML, CSS, and browser JavaScript

## Try it out

```bash
npm install
npm link
node demo/cheat.mjs
node demo/serve.mjs
```

Then open `http://127.0.0.1:4173` to inspect the permanent record and its chain-integrity status.
