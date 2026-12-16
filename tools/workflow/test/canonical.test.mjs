import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCanonical, resolveCanonicalRoot } from "../adapters/canonical.mjs";
import { splitFrontmatter, parseYamlSubset, stringifyYaml } from "../adapters/yaml.mjs";
import { extractManagedBlock, upsertManagedBlock, wrapManagedBlock } from "../adapters/markers.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..", "..");
const CANONICAL_ROOT = path.join(ROOT, "orchestrix");

const EXPECTED_AGENTS = [
  "orchestrator", "product-architect", "ui-ux-designer", "database-engineer", "backend-engineer",
  "frontend-engineer", "qa-engineer", "debug-engineer", "code-auditor", "security-auditor",
];
const EXPECTED_COMMANDS = ["workflow", "discover", "multi-agent-plan", "implement", "debug-audit", "security-audit", "gate", "advance"];
const EXPECTED_SKILLS = ["using-workflow", "stage-1-discovery", "stage-2-multi-agent-planning", "stage-3-implementation", "stage-4-debug-audit", "stage-5-security-audit"];
const EXPECTED_REFS = [
  "using-workflow/references/cli-reference.md",
  "using-workflow/references/quality-bar.md",
  "stage-2-multi-agent-planning/references/task-schema.md",
];

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `orchestrix-${prefix}-`));
}

function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const ent of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, ent.name);
    const dst = path.join(to, ent.name);
    if (ent.isDirectory()) copyTree(src, dst);
    else if (ent.isFile()) fs.copyFileSync(src, dst);
  }
}

function expectFail(fn, pattern) {
  assert.throws(fn, (err) => {
    assert.match(err.message, pattern);
    return true;
  });
}

test("canonical loader reads the full Orchestrix source tree", () => {
  const canonical = loadCanonical(CANONICAL_ROOT);
  assert.deepEqual(canonical.agents.map((a) => a.id).sort(), [...EXPECTED_AGENTS].sort());
  assert.deepEqual(canonical.commands.map((c) => c.name).sort(), [...EXPECTED_COMMANDS].sort());
  assert.deepEqual(canonical.skills.map((s) => s.name).sort(), [...EXPECTED_SKILLS].sort());
  assert.ok(canonical.instructions.trim().length > 1000);
  assert.match(canonical.instructions, /Orchestrix/);
  for (const agent of canonical.agents) assert.ok(agent.body.trim().length > 100, `${agent.id}: body`);
  for (const cmd of canonical.commands) assert.ok(cmd.body.trim().length > 80, `${cmd.name}: body`);
  for (const skill of canonical.skills) {
    for (const file of skill.files) assert.ok(file.content.length > 0, `${skill.name}/${file.rel}`);
  }
  const refs = new Set(canonical.skills.flatMap((s) => s.files.map((f) => `${s.name}/${f.rel}`)));
  for (const ref of EXPECTED_REFS) assert.ok(refs.has(ref), `missing supporting reference ${ref}`);
});

test("canonical agents carry valid platform-neutral policy frontmatter", () => {
  const canonical = loadCanonical(CANONICAL_ROOT);
  const byId = Object.fromEntries(canonical.agents.map((a) => [a.id, a]));
  const primaries = canonical.agents.filter((a) => a.role === "primary");
  assert.equal(primaries.length, 1);
  assert.equal(primaries[0].id, "orchestrator");
  assert.equal(primaries[0].delegation, "allow");
  assert.equal(primaries[0].askUser, "allow");
  assert.equal(primaries[0].write, "inherit");
  for (const agent of canonical.agents) {
    assert.match(agent.color, /^#[0-9a-f]{6}$/i, `${agent.id}: hex color`);
    assert.ok(agent.description.length > 30, `${agent.id}: description`);
    if (agent.id === "orchestrator") continue;
    assert.equal(agent.role, "specialist", `${agent.id}: role`);
    assert.equal(agent.delegation, "deny", `${agent.id}: no nested delegation`);
    assert.equal(agent.askUser, "deny", `${agent.id}: no direct user questions`);
  }
  assert.deepEqual(byId["code-auditor"].write, "none");
  assert.deepEqual(byId["security-auditor"].write, "none");
  assert.deepEqual(byId["product-architect"].write, ["docs/**"]);
  assert.deepEqual(byId["ui-ux-designer"].write, ["docs/**"]);
  for (const id of ["backend-engineer", "frontend-engineer", "database-engineer", "qa-engineer", "debug-engineer"]) {
    assert.equal(byId[id].write, "inherit", `${id}: writes within its brief`);
  }
});

test("canonical commands use the {{args}} placeholder and target a defined agent", () => {
  const canonical = loadCanonical(CANONICAL_ROOT);
  const ids = new Set(canonical.agents.map((a) => a.id));
  for (const cmd of canonical.commands) {
    assert.equal(cmd.agent, "orchestrator");
    assert.ok(ids.has(cmd.agent));
    assert.ok(cmd.body.includes("{{args}}"), `${cmd.name}: must use the canonical {{args}} placeholder`);
    assert.ok(!cmd.body.includes("$ARGUMENTS"), `${cmd.name}: must not embed a platform argument variable`);
    assert.match(cmd.body, /tools\/workflow\/cli\.mjs/, `${cmd.name}: references the workflow CLI`);
  }
});

test("canonical agents, commands and skills contain no platform-specific references", () => {
  const dirs = ["agents", "commands", "skills"].map((d) => path.join(CANONICAL_ROOT, d));
  const platform = /\.(opencode|claude|cursor|gemini|codex)\b|CLAUDE\.md|GEMINI\.md|opencode\.json|\$ARGUMENTS/i;
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) { walk(abs); continue; }
      const text = fs.readFileSync(abs, "utf8");
      assert.ok(!platform.test(text), `${path.relative(ROOT, abs)} must stay platform-neutral`);
    }
  };
  for (const d of dirs) walk(d);
});

test("canonical skills follow the Agent Skills layout", () => {
  const canonical = loadCanonical(CANONICAL_ROOT);
  for (const skill of canonical.skills) {
    const fm = splitFrontmatter(fs.readFileSync(path.join(CANONICAL_ROOT, "skills", skill.name, "SKILL.md"), "utf8"));
    assert.equal(fm.fields.name, skill.name);
    assert.ok(fm.fields.description.length > 30);
    assert.deepEqual(Object.keys(fm.fields).sort(), ["description", "name"], `${skill.name}: minimal frontmatter`);
    assert.ok(skill.files.some((f) => f.rel === "SKILL.md"));
  }
});

test("canonical loader rejects malformed sources with actionable errors", () => {
  const base = tempDir("canonical-reject");
  const good = path.join(base, "good");
  copyTree(CANONICAL_ROOT, good);
  assert.doesNotThrow(() => loadCanonical(good));

  expectFail(() => loadCanonical(path.join(base, "does-not-exist")), /Canonical root not found/);

  const noPrimary = path.join(base, "no-primary");
  copyTree(CANONICAL_ROOT, noPrimary);
  const orch = path.join(noPrimary, "agents", "orchestrator.md");
  fs.writeFileSync(orch, fs.readFileSync(orch, "utf8").replace("role: primary", "role: specialist"));
  expectFail(() => loadCanonical(noPrimary), /exactly one primary agent/);

  const badColor = path.join(base, "bad-color");
  copyTree(CANONICAL_ROOT, badColor);
  const be = path.join(badColor, "agents", "backend-engineer.md");
  fs.writeFileSync(be, fs.readFileSync(be, "utf8").replace(/color: "#[0-9a-f]+"/i, 'color: "green"'));
  expectFail(() => loadCanonical(badColor), /color must be a #rrggbb hex value/);

  const badWrite = path.join(base, "bad-write");
  copyTree(CANONICAL_ROOT, badWrite);
  const auditor = path.join(badWrite, "agents", "code-auditor.md");
  fs.writeFileSync(auditor, fs.readFileSync(auditor, "utf8").replace(/write: none/, "write: read-only"));
  expectFail(() => loadCanonical(badWrite), /write must be/);

  const badId = path.join(base, "bad-id");
  copyTree(CANONICAL_ROOT, badId);
  const qa = path.join(badId, "agents", "qa-engineer.md");
  fs.writeFileSync(qa, fs.readFileSync(qa, "utf8").replace("id: qa-engineer", "id: qa"));
  expectFail(() => loadCanonical(badId), /must match filename/);

  const badAgent = path.join(base, "bad-command-agent");
  copyTree(CANONICAL_ROOT, badAgent);
  const cmd = path.join(badAgent, "commands", "gate.md");
  fs.writeFileSync(cmd, fs.readFileSync(cmd, "utf8").replace("agent: orchestrator", "agent: ghost"));
  expectFail(() => loadCanonical(badAgent), /not defined in orchestrix\/agents/);

  const badPlaceholder = path.join(base, "bad-placeholder");
  copyTree(CANONICAL_ROOT, badPlaceholder);
  const gate = path.join(badPlaceholder, "commands", "gate.md");
  fs.writeFileSync(gate, fs.readFileSync(gate, "utf8").replace("{{args}}", "$ARGUMENTS"));
  expectFail(() => loadCanonical(badPlaceholder), /canonical \{\{args\}\} placeholder/);

  const mismatch = path.join(base, "mismatch");
  copyTree(CANONICAL_ROOT, mismatch);
  const skill = path.join(mismatch, "skills", "using-workflow", "SKILL.md");
  fs.writeFileSync(skill, fs.readFileSync(skill, "utf8").replace("name: using-workflow", "name: renamed"));
  expectFail(() => loadCanonical(mismatch), /must match directory/);

  const missingInstructions = path.join(base, "missing-instructions");
  copyTree(CANONICAL_ROOT, missingInstructions);
  fs.rmSync(path.join(missingInstructions, "instructions"), { recursive: true, force: true });
  expectFail(() => loadCanonical(missingInstructions), /Canonical instructions not found/);

  fs.rmSync(base, { recursive: true, force: true });
});

test("resolveCanonicalRoot prefers the target project and can fall back to the kit", () => {
  const target = tempDir("resolve-root");
  expectFail(() => resolveCanonicalRoot(target, null), /Canonical sources not found/);
  assert.equal(resolveCanonicalRoot(target, ROOT), CANONICAL_ROOT);
  copyTree(CANONICAL_ROOT, path.join(target, "orchestrix"));
  assert.equal(resolveCanonicalRoot(target, ROOT), path.join(target, "orchestrix"));
  fs.rmSync(target, { recursive: true, force: true });
});

test("YAML subset helpers round-trip canonical frontmatter shapes", () => {
  const sample = {
    description: "Stage-gated delivery orchestrator: runs the workflow → gates.",
    mode: "primary",
    color: "#14b8a6",
    write: ["docs/**", "README.md"],
    permissions: [
      { action: "edit", resource: "*", effect: "deny" },
      { action: "question", resource: "*", effect: "allow" },
    ],
  };
  const yaml = stringifyYaml(sample);
  const parsed = parseYamlSubset(yaml, "roundtrip");
  assert.deepEqual(parsed, sample);
  assert.match(yaml, /write: \["docs\/\*\*", "README\.md"\]/);
  assert.throws(() => parseYamlSubset("a: [unterminated", "bad"), /invalid inline list/);
  assert.throws(() => splitFrontmatter("no frontmatter here", "bad.md"), /missing YAML frontmatter/);
  assert.throws(() => parseYamlSubset("key: \"unterminated", "bad"), /invalid double-quoted string/);
});

test("managed block helpers preserve user content and detect malformed markers", () => {
  const inner = "# Rules\n\nKeep this block current.\n";
  const block = wrapManagedBlock("instructions", inner);
  assert.equal(block, "<!-- orchestrix:begin instructions -->\n# Rules\n\nKeep this block current.\n<!-- orchestrix:end instructions -->\n");
  assert.equal(extractManagedBlock(`# Mine\n\n${block}tail\n`, "instructions"), inner);
  assert.equal(extractManagedBlock("# Mine only\n", "instructions"), null);

  const inserted = upsertManagedBlock("# My notes\n\nKeep me.\n", "instructions", inner);
  assert.ok(inserted.text.startsWith("# My notes\n\nKeep me.\n\n<!-- orchestrix:begin instructions -->"));
  assert.equal(inserted.created, false);

  const updated = upsertManagedBlock(inserted.text, "instructions", "# Rules v2\n");
  assert.ok(updated.text.startsWith("# My notes\n\nKeep me.\n\n<!-- orchestrix:begin instructions -->"));
  assert.match(updated.text, /# Rules v2/);
  assert.ok(!updated.text.includes("Keep this block current."));
  assert.equal(updated.changed, true);

  const again = upsertManagedBlock(updated.text, "instructions", "# Rules v2\n");
  assert.equal(again.changed, false);

  expectFail(() => extractManagedBlock("<!-- orchestrix:begin instructions -->\nno end\n", "instructions"), /Malformed Orchestrix managed block/);
  expectFail(() => extractManagedBlock("<!-- orchestrix:end instructions -->\n<!-- orchestrix:begin instructions -->\n", "instructions"), /end marker appears before begin marker/);
});
