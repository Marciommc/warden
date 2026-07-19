#!/usr/bin/env node

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEMO_DIR = dirname(fileURLToPath(import.meta.url));
const DASHBOARD_PATH = join(DEMO_DIR, "dashboard.html");

const send = (response, status, type, body) => {
  response.writeHead(status, {
    "content-type": type,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(body);
};

export function createDashboardServer({ dataDir } = {}) {
  const ledgerPath = join(resolve(dataDir ?? process.env.WARDEN_DATA ?? ".warden-demo"), "ledger.jsonl");

  return createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "127.0.0.1"}`);

    if (request.method !== "GET") {
      send(response, 405, "text/plain; charset=utf-8", "Method not allowed\n");
      return;
    }

    try {
      if (url.pathname === "/" || url.pathname === "/dashboard.html") {
        send(response, 200, "text/html; charset=utf-8", await readFile(DASHBOARD_PATH));
        return;
      }

      if (url.pathname === "/ledger.jsonl") {
        let ledger = "";
        try {
          ledger = await readFile(ledgerPath, "utf8");
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
        }
        send(response, 200, "application/x-ndjson; charset=utf-8", ledger);
        return;
      }

      if (url.pathname === "/health") {
        send(response, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true }));
        return;
      }

      send(response, 404, "text/plain; charset=utf-8", "Not found\n");
    } catch (error) {
      console.error(error);
      send(response, 500, "text/plain; charset=utf-8", "Internal server error\n");
    }
  });
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const host = process.env.HOST ?? "127.0.0.1";
  const port = Number(process.env.PORT ?? 4173);
  const server = createDashboardServer();
  server.listen(port, host, () => {
    console.log(`Warden ledger dashboard: http://${host}:${port}`);
  });
}
