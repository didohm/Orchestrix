import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateTasks, normalizeScope, scopesOverlap, groupWaves } from "../lib/tasks.mjs";
import { scanProject, unresolvedScanHits } from "../lib/security.mjs";
import { buildTreeText, writeTreeReport } from "../lib/tree.mjs";
import { checkProjectTree } from "../lib/markdown.mjs";
import { ARTIFACTS } from "../lib/artifacts.mjs";
import { createInitialState, reopenStage } from "../lib/state.mjs";
import { WORKFLOW_FIXTURE_TASK } from "./fixtures.mjs";

const tmp = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
const put = (root, rel, text) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };

test("scope normalization and overlap detect nested parallel writes", () => {
  assert.equal(normalizeScope("./src/app/**"), "src/app");
  assert.equal(normalizeScope("docs\\design\\"), "docs/design");
  assert.ok(scopesOverlap("src/app", "src/app/page.tsx"));
  assert.ok(!scopesOverlap("src/app", "src/application"));
  assert.throws(() => normalizeScope("../outside"));
  assert.throws(() => normalizeScope("src/*.ts"));
});

test("task validation rejects cycles, bad agents and parallel conflicts, and computes waves", () => {
  const base = WORKFLOW_FIXTURE_TASK();
  const tasks = validateTasks(base);
  assert.deepEqual(tasks.map((t) => `${t.id}:w${t.wave}`), ["T1:w1", "T2:w2", "T3:w2", "T4:w3"]);
  assert.deepEqual(groupWaves(tasks).map((w) => w.tasks.length), [1, 2, 1]);
  assert.throws(() => validateTasks([{ ...base[0], dependencies: ["T2"] }, { ...base[1], dependencies: ["T1"] }, base[2], base[3]]), /cycle/i);
  assert.throws(() => validateTasks([{ ...base[0], agent: "security-auditor" }]), /agent must be one of/i);
  assert.throws(() => validateTasks([base[0], { ...base[0], id: "T9", title: "Second db task", dependencies: [] }]), /Parallel write conflict/i);
  assert.throws(() => validateTasks([{ ...base[0], dependencies: ["T9"] }]), /unknown task/i);
  assert.throws(() => validateTasks([{ ...base[0], acceptance: [] }]), /acceptance/i);
  assert.throws(() => validateTasks([]), /at least one/i);
});

test("reopenStage resets current and later stages and invalidates discovery approval", () => {
  const s = createInitialState("Reopen Test");
  s.discovery.approved = true;
  s.currentStage = 3; s.stageStatus = "in_progress";
  s.stages[0].status = "passed"; s.stages[1].status = "passed"; s.stages[2].status = "in_progress";
  reopenStage(s, 1, "requirements changed");
  assert.equal(s.currentStage, 1);
  assert.equal(s.stages[0].status, "in_progress");
  assert.equal(s.stages[1].status, "pending");
  assert.equal(s.discovery.approved, false);
  assert.equal(s.stages[2].gate, null);
});

test("secret scanner finds secrets and unsafe config but never leaks matched values", () => {
  const root = tmp("wf-scan-");
  const fakeAws = ["AK", "IA", "IOSFODNN7EXAMPL"].join("").padEnd(20, "E");
  const fakeOpenAi = ["sk", "proj", "A1b2C3d4E5f6G7h8I9j0K1l2M3n4"].join("-");
  const fakePassword = ["Sup3r", "S3cret", "Value", "99"].join("");
  put(root, "src/app.js", [
    `const awsId = "${fakeAws}";`,
    `const ${["api", "key"].join("_")} = "${fakePassword}";`,
    `const openai = "${fakeOpenAi}";`,
    `const opts = { ${["reject", "Unauthorized"].join("")}: false };`,
  ].join("\n"));
  const credentialedUrl = ["DATABASE_URL=", "postgres://", "user", ":", "pass", "@", "db.example.com/app"].join("");
  put(root, "docs/config.md", `Example only: OPENAI_TOKEN=your_token_here\n${credentialedUrl}\n`);
  put(root, ".env.example", "API_KEY=your_api_key_here\nVITE_API_URL=http://localhost:5173\n");
  put(root, ".env", `SERVICE_SECRET=${fakePassword}-env\n`);
  const scan = scanProject(root);
  const rules = scan.hits.map((h) => h.rule);
  assert.ok(rules.includes("aws-access-key-id"));
  assert.ok(rules.includes("openai-key"));
  assert.ok(rules.includes("generic-quoted-secret"));
  assert.ok(rules.includes("tls-reject-unauthorized-false"));
  assert.ok(rules.includes("env-file-not-ignored"));
  assert.ok(rules.includes("url-embedded-credentials"));
  assert.ok(!rules.includes("env-secret-assignment"), "placeholder values in .env.example must be ignored");
  const serialized = JSON.stringify(scan);
  assert.ok(!serialized.includes(fakeAws));
  assert.ok(!serialized.includes(fakeOpenAi));
  assert.ok(!serialized.includes(fakePassword));
  assert.ok(!serialized.includes("-env"));
  assert.ok(scan.hits.every((h) => h.id.startsWith("SCAN-") && h.preview && !("match" in h)));

  put(root, ".gitignore", ".env\n.env.*\n!.env.example\n");
  const after = scanProject(root);
  assert.ok(!after.hits.some((h) => h.file === ".env" && h.rule === "env-file-not-ignored"), "properly ignored .env must not be flagged");

  const state = createInitialState("Scan Test");
  state.currentStage = 5;
  state.security.scan = { hits: scan.hits };
  const one = scan.hits.find((h) => h.rule === "aws-access-key-id");
  assert.equal(unresolvedScanHits(state, [one]).length, 1);
  state.security.triaged[one.fingerprint] = { status: "false-positive", note: "fixture", id: one.id };
  assert.equal(unresolvedScanHits(state, [one]).length, 0);
});

test("project tree includes real files, excludes generated folders, and supports freshness checks", async () => {
  const root = tmp("wf-tree-");
  put(root, "src/index.js", "export const ok = true;\n");
  put(root, "src/styles/app.css", "body { margin: 0; }\n");
  put(root, "node_modules/pkg/index.js", "ignored\n");
  put(root, ".workflow/state.json", "{}\n");
  const before = Date.now() - 10;
  const built = writeTreeReport(root, "Tree Test");
  const md = fs.readFileSync(path.join(root, ARTIFACTS.projectTree.path), "utf8");
  assert.ok(md.includes(ARTIFACTS.projectTree.marker));
  assert.ok(md.includes("src/"));
  assert.ok(md.includes("app.css"));
  assert.ok(md.includes("PROJECT_TREE.md"), "tree should list itself");
  assert.ok(!md.includes("node_modules/"));
  assert.ok(!md.includes(".workflow/"));
  assert.equal(built.stats.files, 3);
  const check = checkProjectTree(root, ARTIFACTS.projectTree, before);
  assert.equal(check.passed, true, check.issues.join("; "));
  const stale = checkProjectTree(root, ARTIFACTS.projectTree, Date.now() + 60_000);
  assert.equal(stale.passed, false);
  assert.match(stale.issues.join(" "), /stale/i);
  const plain = buildTreeText(root, { projectName: "Tree Test" });
  assert.match(plain.text, /src\//);
});
