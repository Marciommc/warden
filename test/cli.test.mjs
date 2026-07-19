import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "bin", "warden-cli.mjs");
const SERVER = join(ROOT, "src", "server.mjs");

const runInit = (cwd) => {
  const result = spawnSync(process.execPath, [CLI, "init"], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, WARDEN_AGENT: "reviewer", WARDEN_DATA: join(cwd, "external-state") },
  });
  assert.equal(result.status, 0, result.stderr);
  return { config: JSON.parse(result.stdout), stderr: result.stderr };
};

const tests = [];
const test = (name, run) => tests.push({ name, run });

test("init creates .warden and prints a ready-to-paste MCP config", () => {
  const project = mkdtempSync(join(tmpdir(), "warden-init-test-"));
  try {
    const { config, stderr } = runInit(project);

    assert.equal(existsSync(join(project, ".warden")), true);
    assert.deepEqual(readdirSync(join(project, ".warden")), []);
    assert.equal(readFileSync(join(project, ".gitignore"), "utf8"), ".warden/\n");
    assert.equal(config.mcpServers.warden.command, process.execPath);
    assert.deepEqual(config.mcpServers.warden.args, [SERVER]);
    assert.deepEqual(config.mcpServers.warden.env, {
      WARDEN_AGENT: "reviewer",
      WARDEN_DATA: join(project, ".warden"),
    });
    assert.match(stderr, /Initialized Warden/);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test("init preserves .gitignore content and never duplicates its entry", () => {
  const project = mkdtempSync(join(tmpdir(), "warden-init-test-"));
  try {
    writeFileSync(join(project, ".gitignore"), "dist/\n");
    runInit(project);
    const second = runInit(project);

    assert.equal(readFileSync(join(project, ".gitignore"), "utf8"), "dist/\n.warden/\n");
    assert.match(second.stderr, /already ignored/);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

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

console.log(`\n${passed}/${tests.length} CLI scenarios passed`);
