import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ARTIFACTS } from "../lib/artifacts.mjs";
import { writeText } from "../lib/utils.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.resolve(HERE, "..", "cli.mjs");

function makeRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "wf-flow-"));
  const r = run(root, "init", "Flow Test");
  assert.equal(r.status, 0, r.stderr);
  return root;
}

function run(root, ...args) {
  return spawnSync(process.execPath, [CLI, "--root", root, ...args], { encoding: "utf8" });
}

function ok(res, msg = "") {
  assert.equal(res.status, 0, `${msg}\nSTDOUT: ${res.stdout}\nSTDERR: ${res.stderr}`);
  return res.stdout;
}

function fillArtifact(root, key, extra = "") {
  const spec = ARTIFACTS[key];
  const body = "Concrete project-specific details with real decisions and measurable outcomes. ".repeat(20);
  const text = `# ${spec.path}\n\n` + spec.headings.map((h) => `## ${h.label}\n\n${body}\n`).join("\n") + extra;
  writeText(path.join(root, spec.path), text);
}

const ANSWERS = {
  purpose: "A focused client project portal that centralizes project status and deliverables for small agencies.",
  "brand-name": "Northstar Portal",
  colors: "#0F172A slate, #14B8A6 teal accent, #F8FAFC background, #EF4444 danger",
  pages: "Landing, login, dashboard, projects list, project detail, settings",
  features: "Auth; project CRUD; status tracking; deliverable uploads; role-based dashboard; responsive UI; audit log",
  "design-style": "modern minimalist with generous whitespace and crisp typography",
  dashboard: "Role-aware dashboard with active projects, upcoming deadlines, recent activity, and empty/loading/error states",
  responsiveness: "Mobile-first 360px+, tablet 768px+, desktop 1280px+; collapsible navigation and 44px touch targets",
  "target-audience": "Agency account managers and their clients; non-technical professionals on desktop and mobile",
  "technical-preferences": "TypeScript, React + Vite frontend, Node API, SQLite database, Vitest tests, no paid services",
};

const TASKS = [
  { id: "T1", title: "Database schema", description: "Create schema, migrations, seed data and repository layer.", agent: "database-engineer", dependencies: [], writes: ["db/**"], deliverables: ["db/schema.sql"], interfaces: "projects(id, name, status, due_date)", acceptance: ["Schema creates cleanly", "Seed data loads"], verify: ["npm test -- db"] },
  { id: "T2", title: "Design tokens and shell", description: "Implement design tokens, typography and responsive app shell.", agent: "frontend-engineer", dependencies: [], writes: ["src/styles/**", "src/shell/**"], deliverables: ["src/styles/tokens.css"], interfaces: "CSS custom properties from DESIGN_SYSTEM.md", acceptance: ["Tokens match design system", "Responsive shell passes smoke check"], verify: ["npm test -- shell"] },
  { id: "T3", title: "API and dashboard", description: "Implement API endpoints and dashboard data flow.", agent: "backend-engineer", dependencies: ["T1"], writes: ["server/**", "src/features/dashboard/**"], deliverables: ["server/app.ts"], interfaces: "GET /api/projects -> Project[]", acceptance: ["Endpoints validate input", "Dashboard renders states"], verify: ["npm test -- server"] },
  { id: "T4", title: "End-to-end verification", description: "Add smoke test covering the critical login-to-dashboard journey.", agent: "qa-engineer", dependencies: ["T2", "T3"], writes: ["tests/**"], deliverables: ["tests/smoke.test.ts"], interfaces: "Uses seeded demo user", acceptance: ["Smoke test passes"], verify: ["npm test"] },
];

function completeTasks(root) {
  for (const id of ["T1", "T2"]) ok(run(root, "task", "start", id));
  assert.notEqual(run(root, "task", "start", "T3").status, 0, "dependent task must not start early");
  for (const id of ["T1", "T2"]) {
    ok(run(root, "task", "submit", id, "--evidence", `tests for ${id} pass`));
    ok(run(root, "task", "approve", id, "--note", "spec compliant and reviewed"));
  }
  ok(run(root, "task", "start", "T3"));
  assert.notEqual(run(root, "task", "approve", "T3", "--note", "skip").status, 0, "cannot approve without review state");
  ok(run(root, "task", "submit", "T3", "--evidence", "server tests pass"));
  assert.notEqual(run(root, "task", "reject", "T3").status, 0, "reject requires a note");
  ok(run(root, "task", "reject", "T3", "--note", "Add validation for empty project names"));
  ok(run(root, "task", "submit", "T3", "--evidence", "validation added; server tests pass"));
  ok(run(root, "task", "approve", "T3", "--note", "validation verified"));
  ok(run(root, "task", "start", "T4"));
  ok(run(root, "task", "submit", "T4", "--evidence", "smoke test passes"));
  ok(run(root, "task", "approve", "T4", "--note", "smoke verified"));
}

test("five-stage workflow cannot skip gates and reaches completion with a final report", () => {
  const root = makeRoot();
  // Stage 1: gate is blocked until all fields, doc, and explicit approval exist.
  assert.equal(run(root, "gate").status, 1);
  assert.notEqual(run(root, "advance").status, 0);
  assert.notEqual(run(root, "discover", "set", "purpose", "TBD").status, 0);
  assert.notEqual(run(root, "discover", "set", "brand-name", "A").status, 0, "too short");
  assert.equal(run(root, "discover", "show").status, 0);

  const answersFile = path.join(root, "answers.json");
  fs.writeFileSync(answersFile, JSON.stringify(ANSWERS));
  ok(run(root, "discover", "import", answersFile));
  assert.notEqual(run(root, "discover", "approve", "--by", "Agent", "--evidence", "self approved").status, 0, "template must be filled first");
  fillArtifact(root, "discovery");
  ok(run(root, "discover", "approve", "--by", "User", "--evidence", "User replied: Approved, build it"));
  ok(run(root, "gate"));
  const advanced1 = ok(run(root, "advance"));
  assert.match(advanced1, /Advanced to Stage 2/);
  assert.notEqual(run(root, "discover", "set", "colors", "blue").status, 0, "Stage 1 mutation blocked after passing");

  // Stage 2 validation and gate.
  assert.notEqual(run(root, "advance").status, 0, "cannot pass Stage 2 without plan");
  const badTasks = path.join(root, "bad-tasks.json");
  fs.writeFileSync(badTasks, JSON.stringify([{ ...TASKS[0], writes: ["src/**"] }, { ...TASKS[1], writes: ["src/app/**"] }]));
  assert.notEqual(run(root, "plan", "import", badTasks).status, 0, "parallel write conflict must fail");
  const goodTasks = path.join(root, "tasks.json");
  fs.writeFileSync(goodTasks, JSON.stringify({ tasks: TASKS }));
  ok(run(root, "plan", "import", goodTasks));
  fillArtifact(root, "architecture");
  fillArtifact(root, "designSystem");
  fillArtifact(root, "plan", "\nTask ids: T1, T2, T3, T4\n");
  const gate2 = ok(run(root, "gate"));
  assert.match(gate2, /GATE 2 PASSED/);
  ok(run(root, "advance"));
  assert.notEqual(run(root, "plan", "import", goodTasks).status, 0, "task plan is locked after Stage 2");

  // Stage 3: implementation, review, verification.
  completeTasks(root);
  fillArtifact(root, "implementation", "\nVerified tasks: T1, T2, T3, T4.\n");
  assert.notEqual(run(root, "gate").status, 0, "Stage 3 needs passing test and build records");
  const failVerify = run(root, "verify", "test", 'node -e "process.exit(3)"');
  assert.equal(failVerify.status, 1);
  assert.match(failVerify.stdout, /FAIL/);
  ok(run(root, "verify", "test", 'node -e "process.exit(0)"'));
  ok(run(root, "verify", "build", 'node -e "process.exit(0)"'));
  assert.match(ok(run(root, "gate")), /GATE 3 PASSED/);
  ok(run(root, "advance"));

  // Stage 4: runtime verification, findings, tree freshness.
  fillArtifact(root, "debugAudit", "\nFinding AUD-001 tracked.\n");
  ok(run(root, "finding", "add", "--stage", "4", "--severity", "high", "--category", "bug", "--title", "Broken submit", "--location", "src/app.ts:10", "--description", "Submit throws on empty input", "--recommendation", "Validate input and add regression test"));
  ok(run(root, "tree", "--write"));
  ok(run(root, "verify", "test", 'node -e "process.exit(0)"'));
  ok(run(root, "verify", "build", 'node -e "process.exit(0)"'));
  ok(run(root, "verify", "smoke", 'node -e "process.exit(0)"'));
  assert.notEqual(run(root, "gate").status, 0, "open high finding must block");
  assert.notEqual(run(root, "finding", "resolve", "AUD-001", "--status", "accepted-risk", "--note", "ignore it").status, 0, "high cannot be accepted");
  ok(run(root, "finding", "resolve", "AUD-001", "--status", "fixed", "--note", "Added validation and regression test; smoke passes"));
  assert.match(ok(run(root, "gate")), /GATE 4 PASSED/);
  ok(run(root, "advance"));

  // Stage 5: security findings, scan, re-verification, completion.
  fillArtifact(root, "securityAudit", "\nSecurity finding SEC-001 documented; scan clean.\n");
  ok(run(root, "finding", "add", "--stage", "5", "--severity", "high", "--category", "config", "--title", "Missing security headers", "--location", "server/app.ts:1", "--description", "Headers absent", "--recommendation", "Add Helmet or equivalent headers"));
  ok(run(root, "security", "scan"));
  ok(run(root, "verify", "test", 'node -e "process.exit(0)"'));
  ok(run(root, "verify", "smoke", 'node -e "process.exit(0)"'));
  assert.notEqual(run(root, "gate").status, 0, "open high security finding must block");
  ok(run(root, "finding", "resolve", "SEC-001", "--status", "fixed", "--note", "Added security headers and retested smoke flow"));
  assert.match(ok(run(root, "gate")), /GATE 5 PASSED/);
  const done = ok(run(root, "advance"));
  assert.match(done, /Workflow COMPLETE/);
  assert.ok(fs.existsSync(path.join(root, "docs/workflow/FINAL_REPORT.md")));
  const report = fs.readFileSync(path.join(root, "docs/workflow/FINAL_REPORT.md"), "utf8");
  assert.match(report, /Northstar Portal/);
  assert.match(report, /SEC-001/);
  const status = ok(run(root, "status"));
  assert.match(status, /COMPLETE/);
  const st = JSON.parse(fs.readFileSync(path.join(root, ".workflow/state.json"), "utf8"));
  assert.equal(st.stageStatus, "complete");
  assert.equal(st.tasks.filter((t) => t.status === "done").length, 4);
  assert.equal(st.stages.filter((s) => s.status === "passed").length, 5);
  assert.ok(st.verifications.some((v) => v.exitCode === 3 && !v.passed));
});
