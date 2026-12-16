import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadCanonical } from "../adapters/canonical.mjs";
import { ADAPTERS, ADAPTER_IDS, getAdapter } from "../adapters/registry.mjs";
import { renderCombined, installAdapters, syncAdapters, checkAdapters, listAdapters, detectAdapters, loadManifest, MANIFEST_REL } from "../adapters/installer.mjs";
import { extractManagedBlock } from "../adapters/markers.mjs";
import { splitFrontmatter } from "../adapters/yaml.mjs";
import { parseToml } from "../adapters/toml.mjs";
import { READONLY_TOOLS } from "../adapters/gemini-cli.mjs";
import { CLAUDE_COLORS, nearestClaudeColor } from "../adapters/claude-code.mjs";
import { PLAIN_ARGS_HINT } from "../adapters/format.mjs";
import { permissionsFor } from "../adapters/opencode.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..", "..");
const CANONICAL_ROOT = path.join(ROOT, "orchestrix");
const CLI = path.join(ROOT, "tools", "workflow", "cli.mjs");
const CANONICAL = loadCanonical(CANONICAL_ROOT);

const FOREIGN_PATHS = {
  "opencode": [".claude/", ".cursor/", ".gemini/", ".codex/", ".agents/", "CLAUDE.md", "GEMINI.md"],
  "claude-code": [".opencode/", "opencode.json", ".cursor/", ".gemini/", ".codex/", ".agents/", "GEMINI.md"],
  "cursor": [".opencode/", "opencode.json", ".claude/", ".gemini/", ".codex/", ".agents/", "CLAUDE.md", "GEMINI.md"],
  "gemini-cli": [".opencode/", "opencode.json", ".claude/", ".cursor/", ".codex/", ".agents/", "CLAUDE.md", "AGENTS.md"],
  "codex": [".opencode/", "opencode.json", ".claude/", ".cursor/", ".gemini/", "CLAUDE.md", "GEMINI.md"],
  "generic": [".opencode/", "opencode.json", ".claude/", ".cursor/", ".gemini/", ".codex/", "CLAUDE.md", "GEMINI.md"],
};

function outputMap(adapterId) {
  return new Map(getAdapter(adapterId).render(CANONICAL).map((o) => [o.path, o]));
}

function tempProject(prefix = "project") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `orchestrix-${prefix}-`));
  fs.cpSync(CANONICAL_ROOT, path.join(dir, "orchestrix"), { recursive: true });
  return dir;
}

function bodyAfterMarker(markdown) {
  const m = markdown.match(/^<!--[^\n]*-->\n\n?/);
  assert.ok(m, "generated markdown must start with a marker");
  return markdown.slice(m[0].length).replace(/^\n+/, "");
}

function withTempProject(fn, prefix) {
  const dir = tempProject(prefix);
  try { return fn(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function runCli(args, opts = {}) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", ...opts });
}

test("all six adapters are registered and render sorted, safe, unique outputs", () => {
  assert.deepEqual([...ADAPTER_IDS].sort(), ["claude-code", "codex", "cursor", "gemini-cli", "generic", "opencode"]);
  const allowedKinds = new Set(["generated", "managed-block", "json-merge"]);
  for (const adapter of ADAPTERS) {
    const outs = adapter.render(CANONICAL);
    assert.ok(Array.isArray(outs) && outs.length > 0, `${adapter.id}: outputs`);
    const paths = outs.map((o) => o.path);
    assert.deepEqual(paths, [...paths].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), `${adapter.id}: deterministic path order`);
    assert.equal(new Set(paths).size, paths.length, `${adapter.id}: unique paths`);
    for (const o of outs) {
      assert.ok(allowedKinds.has(o.kind), `${adapter.id}: kind ${o.kind}`);
      assert.ok(!o.path.startsWith("/") && !o.path.includes("\\") && !o.path.split("/").includes("..") && !/^[A-Za-z]:/.test(o.path), `${adapter.id}: unsafe path ${o.path}`);
      assert.ok(typeof o.content === "string" && o.content.length > 0, `${adapter.id}: empty content for ${o.path}`);
      assert.ok(!/[\r]/.test(o.content), `${adapter.id}: LF-only output ${o.path}`);
      const geminiCommand = adapter.id === "gemini-cli" && o.path.startsWith(".gemini/commands/");
      if (!geminiCommand) assert.ok(!o.content.includes("{{args}}"), `${adapter.id}: unresolved args placeholder in ${o.path}`);
      else assert.ok(o.content.includes("{{args}}"), `gemini-cli command ${o.path} keeps the native {{args}} placeholder`);
      assert.ok(!/\bAI Development Workflow\b/.test(o.content), `${adapter.id}: stale kit name in ${o.path}`);
      for (const foreign of FOREIGN_PATHS[adapter.id]) {
        assert.ok(!o.path.startsWith(foreign), `${adapter.id} must not emit foreign platform path ${o.path}`);
      }
      if (o.kind === "managed-block") assert.ok(o.block && /^[a-z0-9-]+$/.test(o.block), `${adapter.id}: block name`);
    }
    const rendered = JSON.stringify(outs);
    assert.ok(rendered.includes("Orchestrix"), `${adapter.id}: branded output`);
  }
});

test("opencode adapter reproduces the native V2 contract and policy permissions", () => {
  const outs = outputMap("opencode");
  assert.equal(outs.size, 29);
  for (const agent of CANONICAL.agents) {
    const o = outs.get(`.opencode/agents/${agent.id}.md`);
    const fm = splitFrontmatter(o.content);
    assert.equal(fm.fields.mode, agent.role === "primary" ? "primary" : "subagent");
    assert.equal(fm.fields.color, agent.color);
    assert.equal(fm.fields.description, agent.description);
    assert.deepEqual(fm.fields.permissions, permissionsFor(agent));
    assert.ok(!("name" in fm.fields) && !("model" in fm.fields) && !("tools" in fm.fields));
    assert.match(fm.body, /^<!-- generated by Orchestrix adapter "opencode" —/);
    assert.equal(bodyAfterMarker(fm.body), agent.body.replace(/^\n+/, ""));
  }
  assert.deepEqual(permissionsFor({ write: "inherit", askUser: "deny", delegation: "deny" }), [
    { action: "subagent", resource: "*", effect: "deny" },
    { action: "question", resource: "*", effect: "deny" },
  ]);
  assert.deepEqual(permissionsFor({ write: ["docs/**"], askUser: "deny", delegation: "deny" }), [
    { action: "edit", resource: "*", effect: "deny" },
    { action: "edit", resource: "docs/**", effect: "allow" },
    { action: "subagent", resource: "*", effect: "deny" },
    { action: "question", resource: "*", effect: "deny" },
  ]);
  for (const cmd of CANONICAL.commands) {
    const fm = splitFrontmatter(outs.get(`.opencode/commands/${cmd.name}.md`).content);
    assert.equal(fm.fields.agent, "orchestrator");
    assert.equal(fm.fields.description, cmd.description);
    assert.ok(fm.body.includes("$ARGUMENTS"));
    assert.ok(!fm.body.includes("{{args}}"));
  }
  const cfg = JSON.parse(outs.get("opencode.json").content);
  assert.deepEqual(cfg, { $schema: "https://opencode.ai/config.json", default_agent: "orchestrator", experimental: { todo: true } });
  assert.equal(outs.get("opencode.json").kind, "json-merge");
  assert.equal(outs.get("AGENTS.md").kind, "managed-block");
  assert.equal(outs.get("AGENTS.md").block, "instructions");
  assert.equal(outs.get("AGENTS.md").content, CANONICAL.instructions);
});

test("claude-code adapter uses allowed color names, disallowedTools, commands and CLAUDE.md import", () => {
  const outs = outputMap("claude-code");
  assert.equal(outs.size, 29);
  const names = Object.keys(CLAUDE_COLORS);
  for (const agent of CANONICAL.agents) {
    const o = outs.get(`.claude/agents/${agent.id}.md`);
    const fm = splitFrontmatter(o.content);
    assert.equal(fm.fields.name, agent.id);
    assert.equal(fm.fields.description, agent.description);
    assert.ok(names.includes(fm.fields.color), `${agent.id}: color ${fm.fields.color} must be a Claude named color`);
    assert.equal(fm.fields.color, nearestClaudeColor(agent.color));
    if (agent.role === "primary") {
      assert.equal(fm.fields.disallowedTools, undefined);
    } else if (agent.write === "none") {
      assert.deepEqual(fm.fields.disallowedTools.split(", ").sort(), ["Agent", "Edit", "MultiEdit", "NotebookEdit", "Write"].sort());
    } else {
      assert.equal(fm.fields.disallowedTools, "Agent");
    }
    assert.match(fm.body, /^<!-- generated by Orchestrix adapter "claude-code" —/);
    assert.equal(bodyAfterMarker(fm.body), agent.body.replace(/^\n+/, ""));
  }
  for (const cmd of CANONICAL.commands) {
    const fm = splitFrontmatter(outs.get(`.claude/commands/${cmd.name}.md`).content);
    assert.equal(fm.fields.description, cmd.description);
    assert.equal(fm.fields.agent, "orchestrator");
    assert.ok(fm.body.includes("$ARGUMENTS"));
    assert.ok(!fm.body.includes("{{args}}"));
  }
  const claudeBlock = outs.get("CLAUDE.md");
  assert.equal(claudeBlock.kind, "managed-block");
  assert.equal(claudeBlock.block, "claude-code");
  assert.match(claudeBlock.content, /^@AGENTS\.md\b/m);
  assert.equal(outs.get("AGENTS.md").block, "instructions");
  assert.equal(outs.get("AGENTS.md").content, CANONICAL.instructions);
});

test("cursor, gemini-cli, codex and generic adapters map canonical policy per platform", () => {
  const cursor = outputMap("cursor");
  assert.equal(cursor.size, 27);
  assert.equal(cursor.has(".cursor/agents/orchestrator.md"), false);
  for (const agent of CANONICAL.agents.filter((a) => a.role === "specialist")) {
    const fm = splitFrontmatter(cursor.get(`.cursor/agents/${agent.id}.md`).content);
    assert.equal(fm.fields.name, agent.id);
    assert.equal(fm.fields.description, agent.description);
    assert.equal(fm.fields.readonly, agent.write === "none" ? true : undefined);
    assert.equal(bodyAfterMarker(fm.body), agent.body.replace(/^\n+/, ""));
  }
  for (const cmd of CANONICAL.commands) {
    const o = cursor.get(`.cursor/commands/${cmd.name}.md`);
    assert.match(o.content, /^<!-- generated by Orchestrix adapter "cursor" —/);
    assert.ok(o.content.includes(PLAIN_ARGS_HINT));
    assert.ok(!o.content.startsWith("---"));
  }

  const gemini = outputMap("gemini-cli");
  assert.equal(gemini.size, 27);
  assert.equal(gemini.has(".gemini/agents/orchestrator.md"), false);
  for (const agent of CANONICAL.agents.filter((a) => a.role === "specialist")) {
    const fm = splitFrontmatter(gemini.get(`.gemini/agents/${agent.id}.md`).content);
    assert.equal(fm.fields.name, agent.id);
    assert.equal(fm.fields.description, agent.description);
    if (agent.write === "none") assert.deepEqual(fm.fields.tools, [...READONLY_TOOLS]);
    else assert.equal(fm.fields.tools, undefined);
    assert.equal(bodyAfterMarker(fm.body), agent.body.replace(/^\n+/, ""));
  }
  assert.ok(READONLY_TOOLS.includes("run_shell_command") && READONLY_TOOLS.includes("read_file"));
  assert.ok(!READONLY_TOOLS.includes("write_file") && !READONLY_TOOLS.includes("replace"));
  for (const cmd of CANONICAL.commands) {
    const o = gemini.get(`.gemini/commands/${cmd.name}.toml`);
    assert.match(o.content, /^# generated by Orchestrix adapter "gemini-cli" —/);
    const parsed = parseToml(o.content);
    assert.deepEqual(Object.keys(parsed).sort(), ["description", "prompt"]);
    assert.equal(parsed.description, cmd.description);
    assert.ok(parsed.prompt.includes("{{args}}"));
    assert.ok(!parsed.prompt.startsWith("---"));
  }
  const gmd = gemini.get("GEMINI.md");
  assert.equal(gmd.kind, "managed-block");
  assert.equal(gmd.block, "gemini-cli");
  assert.equal(gmd.content, CANONICAL.instructions);
  assert.equal(gemini.has("AGENTS.md"), false);

  const codex = outputMap("codex");
  assert.equal(codex.size, 27);
  for (const agent of CANONICAL.agents.filter((a) => a.role === "specialist")) {
    const o = codex.get(`.codex/agents/${agent.id}.toml`);
    assert.match(o.content, /^# generated by Orchestrix adapter "codex" —/);
    const parsed = parseToml(o.content);
    assert.deepEqual(Object.keys(parsed).sort(), ["description", "developer_instructions", "name"]);
    assert.equal(parsed.name, agent.id);
    assert.equal(parsed.description, agent.description);
    assert.ok(parsed.developer_instructions.includes(agent.body.trim().split("\n")[0]));
    assert.ok(parsed.developer_instructions.length > 100);
  }
  assert.equal(codex.has(".codex/agents/orchestrator.toml"), false);
  const sharedSkillPaths = [...codex.keys()].filter((p) => p.startsWith(".agents/skills/"));
  assert.equal(sharedSkillPaths.length, 17);
  for (const cmd of CANONICAL.commands) {
    const fm = splitFrontmatter(codex.get(`.agents/skills/${cmd.name}/SKILL.md`).content);
    assert.equal(fm.fields.name, cmd.name);
    assert.equal(fm.fields.description, cmd.description);
    assert.ok(fm.body.includes(PLAIN_ARGS_HINT));
  }
  for (const skill of CANONICAL.skills) {
    const fm = splitFrontmatter(codex.get(`.agents/skills/${skill.name}/SKILL.md`).content);
    assert.equal(fm.fields.name, skill.name);
  }
  assert.equal(codex.get("AGENTS.md").block, "instructions");

  const generic = outputMap("generic");
  assert.equal(generic.size, 18);
  assert.equal(generic.has("AGENTS.md"), true);
  for (const p of sharedSkillPaths) {
    assert.equal(generic.get(p).content, codex.get(p).content, `codex and generic must render identical ${p}`);
  }
  for (const p of generic.keys()) {
    assert.ok(p === "AGENTS.md" || p.startsWith(".agents/skills/"), `generic emitted unexpected ${p}`);
  }
});

test("renderCombined deduplicates shared outputs and attributes every owner", () => {
  const combined = renderCombined(CANONICAL, ADAPTER_IDS);
  assert.equal(combined.size, 136);
  assert.deepEqual(combined.get("AGENTS.md").adapters, ["claude-code", "codex", "cursor", "generic", "opencode"]);
  assert.deepEqual(combined.get("AGENTS.md").block, "instructions");
  assert.deepEqual(combined.get(".agents/skills/using-workflow/SKILL.md").adapters, ["codex", "generic"]);
  assert.equal(combined.has("CLAUDE.md"), true);
  assert.equal(combined.has("GEMINI.md"), true);
  assert.equal(combined.has("opencode.json"), true);
});

test("install writes all adapters, merges user content, records a deterministic manifest, and is idempotent", () => {
  withTempProject((root) => {
    fs.writeFileSync(path.join(root, "AGENTS.md"), "# Team notes\n\nKeep our house rules.\n", "utf8");
    fs.writeFileSync(path.join(root, "CLAUDE.md"), "# Existing Claude notes\n\nKeep me.\n", "utf8");
    fs.writeFileSync(path.join(root, "opencode.json"), JSON.stringify({ theme: "dark", default_agent: "build", experimental: { other: true } }, null, 2) + "\n", "utf8");

    const first = installAdapters(root, { adapters: ["all"] });
    assert.deepEqual(first.installed, ["claude-code", "codex", "cursor", "gemini-cli", "generic", "opencode"]);
    assert.deepEqual(first.target, ["claude-code", "codex", "cursor", "gemini-cli", "generic", "opencode"]);
    assert.equal(first.totalFiles, 136);
    assert.equal(first.created + first.updated, first.written.length);
    assert.ok(first.written.length > 100);

    const agents = fs.readFileSync(path.join(root, "AGENTS.md"), "utf8");
    assert.ok(agents.startsWith("# Team notes\n\nKeep our house rules.\n"));
    assert.equal(extractManagedBlock(agents, "instructions"), CANONICAL.instructions);

    const claude = fs.readFileSync(path.join(root, "CLAUDE.md"), "utf8");
    assert.ok(claude.startsWith("# Existing Claude notes\n\nKeep me.\n"));
    assert.match(extractManagedBlock(claude, "claude-code"), /^@AGENTS\.md\b/m);

    const gemini = fs.readFileSync(path.join(root, "GEMINI.md"), "utf8");
    assert.equal(extractManagedBlock(gemini, "gemini-cli"), CANONICAL.instructions);

    const config = JSON.parse(fs.readFileSync(path.join(root, "opencode.json"), "utf8"));
    assert.equal(config.theme, "dark");
    assert.equal(config.default_agent, "orchestrator");
    assert.equal(config.experimental.todo, true);
    assert.equal(config.experimental.other, true);
    assert.equal(config.$schema, "https://opencode.ai/config.json");

    for (const rel of [".opencode/agents/orchestrator.md", ".claude/agents/orchestrator.md", ".cursor/agents/code-auditor.md", ".gemini/commands/gate.toml", ".codex/agents/qa-engineer.toml", ".agents/skills/workflow/SKILL.md", ".workflow/adapters.json"]) {
      assert.ok(fs.existsSync(path.join(root, rel)), `expected ${rel}`);
    }

    const manifestText = fs.readFileSync(path.join(root, MANIFEST_REL), "utf8");
    const manifest = JSON.parse(manifestText);
    assert.deepEqual(Object.keys(manifest), ["schemaVersion", "adapters", "files"]);
    assert.equal(manifest.schemaVersion, 1);
    assert.deepEqual(manifest.adapters, ["claude-code", "codex", "cursor", "gemini-cli", "generic", "opencode"]);
    assert.equal(Object.keys(manifest.files).length, 136);
    assert.deepEqual(Object.keys(manifest.files), Object.keys(manifest.files).sort());
    assert.deepEqual(manifest.files["AGENTS.md"].adapters, ["claude-code", "codex", "cursor", "generic", "opencode"]);
    assert.deepEqual(manifest.files[".agents/skills/gate/SKILL.md"].adapters, ["codex", "generic"]);
    assert.match(manifest.files[".opencode/agents/orchestrator.md"].sha256, /^[0-9a-f]{64}$/);
    assert.ok(!/\d{4}-\d{2}-\d{2}T/.test(manifestText), "manifest must not contain timestamps");

    const check = checkAdapters(root);
    assert.equal(check.ok, true, JSON.stringify(check.issues));
    assert.deepEqual(check.installed, manifest.adapters);
    assert.equal(check.filesChecked, 157);
    assert.equal(check.issues.length, 0);
    assert.equal(listAdapters(root).every((a) => a.installed), true);
    assert.deepEqual(detectAdapters(root).installed, manifest.adapters);

    const secondSync = syncAdapters(root);
    assert.deepEqual(secondSync.written, []);
    assert.equal(secondSync.manifestUpdated, false);
    assert.equal(secondSync.unchanged, 136);

    const secondInstall = installAdapters(root, { adapters: ["all"] });
    assert.deepEqual(secondInstall.written, []);
    assert.equal(fs.readFileSync(path.join(root, MANIFEST_REL), "utf8"), manifestText);
    assert.equal(fs.readFileSync(path.join(root, "AGENTS.md"), "utf8"), agents);
  }, "install-all");
});

test("check detects drift, missing files, invalid managed blocks/json, and tolerates user additions", () => {
  withTempProject((root) => {
    installAdapters(root, { adapters: ["all"] });

    fs.appendFileSync(path.join(root, ".cursor", "agents", "qa-engineer.md"), "\nhand edit\n");
    fs.rmSync(path.join(root, ".gemini", "commands", "gate.toml"));
    fs.writeFileSync(path.join(root, "opencode.json"), "{ not valid json", "utf8");
    const geminiPath = path.join(root, "GEMINI.md");
    fs.writeFileSync(geminiPath, fs.readFileSync(geminiPath, "utf8").replace("## Non-negotiable rules", "## Non-negotiable rules (edited)"), "utf8");

    const report = checkAdapters(root);
    assert.equal(report.ok, false);
    const find = (adapter, rel) => report.issues.find((i) => i.adapter === adapter && i.path === rel);
    assert.equal(find("cursor", ".cursor/agents/qa-engineer.md")?.problem, "drift");
    assert.equal(find("gemini-cli", ".gemini/commands/gate.toml")?.problem, "missing");
    assert.equal(find("opencode", "opencode.json")?.problem, "invalid");
    assert.equal(find("gemini-cli", "GEMINI.md")?.problem, "drift");
    assert.ok(!report.issues.some((i) => i.adapter === "claude-code" && i.path === "CLAUDE.md"));

    const cliBad = runCli(["--root", root, "adapter", "check", "--json"]);
    assert.equal(cliBad.status, 1);
    const cliJson = JSON.parse(cliBad.stdout);
    assert.equal(cliJson.ok, false);
    assert.ok(cliJson.issues.length >= 4);

    // Sync regenerates generated files and managed blocks, but refuses to clobber invalid JSON unless forced.
    assert.throws(() => syncAdapters(root), /Cannot merge opencode\.json/);
    const repaired = syncAdapters(root, { force: true });
    assert.ok(repaired.written.includes(".cursor/agents/qa-engineer.md"));
    assert.ok(repaired.written.includes(".gemini/commands/gate.toml"));
    assert.ok(repaired.written.includes("GEMINI.md"));
    assert.ok(repaired.written.includes("opencode.json"));

    const configPath = path.join(root, "opencode.json");
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    config.customKey = { keep: true };
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n", "utf8");
    const after = checkAdapters(root);
    assert.equal(after.ok, true, JSON.stringify(after.issues));
  }, "drift");
});

test("unowned whole-file collisions are refused unless force is passed; managed files merge", () => {
  withTempProject((root) => {
    fs.mkdirSync(path.join(root, ".codex", "agents"), { recursive: true });
    fs.writeFileSync(path.join(root, ".codex", "agents", "qa-engineer.toml"), "# my own file\n", "utf8");
    assert.throws(() => installAdapters(root, { adapters: ["codex"] }), /Refusing to overwrite unmanaged file\(s\): \.codex\/agents\/qa-engineer\.toml/);
    assert.equal(fs.existsSync(path.join(root, ".codex", "agents", "qa-engineer.toml")), true);
    assert.equal(fs.readFileSync(path.join(root, ".codex", "agents", "qa-engineer.toml"), "utf8"), "# my own file\n");
    assert.equal(fs.existsSync(path.join(root, ".workflow", "adapters.json")), false, "failed install must not write a manifest");

    // Managed blocks adopt existing instruction files without --force.
    fs.writeFileSync(path.join(root, "AGENTS.md"), "# Preexisting instructions\n", "utf8");
    const forced = installAdapters(root, { adapters: ["codex"], force: true });
    assert.ok(forced.written.includes(".codex/agents/qa-engineer.toml"));
    assert.match(fs.readFileSync(path.join(root, ".codex", "agents", "qa-engineer.toml"), "utf8"), /^# generated by Orchestrix adapter "codex" —/);
    assert.ok(fs.readFileSync(path.join(root, "AGENTS.md"), "utf8").startsWith("# Preexisting instructions\n"));
    assert.equal(checkAdapters(root).ok, true);

    // Once owned, sync may update the generated file without --force.
    fs.appendFileSync(path.join(root, ".codex", "agents", "qa-engineer.toml"), "# stray\n");
    const resynced = syncAdapters(root);
    assert.ok(resynced.written.includes(".codex/agents/qa-engineer.toml"));
    assert.equal(checkAdapters(root).ok, true);
  }, "collision");
});

test("install rejects unknown/empty adapters and sync requires an installed adapter", () => {
  withTempProject((root) => {
    assert.throws(() => installAdapters(root, { adapters: [] }), /Specify at least one adapter to install/);
    assert.throws(() => installAdapters(root, { adapters: ["nope"] }), /Unknown adapter "nope"\. Valid adapters:/);
    assert.throws(() => syncAdapters(root), /No adapters are installed/);
    installAdapters(root, { adapters: ["cursor"] });
    assert.throws(() => syncAdapters(root, { adapters: ["codex"] }), /Adapter "codex" is not installed/);
    assert.throws(() => installAdapters(root, { adapters: ["cursor", "nope"] }), /Unknown adapter/);
  }, "validation");
});

test("sync removes stale generated files when their owning adapters are all synced", () => {
  withTempProject((root) => {
    installAdapters(root, { adapters: ["all"] });
    const gateSkill = path.join(root, ".agents", "skills", "gate", "SKILL.md");
    assert.equal(fs.existsSync(gateSkill), true);

    fs.rmSync(path.join(root, "orchestrix", "commands", "gate.md"));
    const result = syncAdapters(root);
    assert.ok(result.removed.includes(".agents/skills/gate/SKILL.md"));
    assert.equal(fs.existsSync(gateSkill), false);
    assert.equal(fs.existsSync(path.join(root, ".cursor", "commands", "gate.md")), false);
    assert.equal(fs.existsSync(path.join(root, ".gemini", "commands", "gate.toml")), false);
    const manifest = loadManifest(root);
    assert.equal(manifest.files[".agents/skills/gate/SKILL.md"], undefined);
    assert.equal(manifest.files[".agents/skills/workflow/SKILL.md"] !== undefined, true);
    assert.equal(checkAdapters(root).ok, true);

    // Managed-block instruction files are never deleted automatically.
    assert.equal(fs.existsSync(path.join(root, "GEMINI.md")), true);
  }, "stale");
});

test("dedicated adapter detection and generic fallback follow project markers", () => {
  const freshDir = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), `orchestrix-${prefix}-`));
  const empty = freshDir("detect-empty");
  try { assert.deepEqual(detectAdapters(empty).detected, ["generic"]); } finally { fs.rmSync(empty, { recursive: true, force: true }); }

  const agentsOnly = freshDir("detect-agents");
  try {
    fs.writeFileSync(path.join(agentsOnly, "AGENTS.md"), "# Instructions\n", "utf8");
    assert.deepEqual(detectAdapters(agentsOnly).detected, ["generic"]);
  } finally { fs.rmSync(agentsOnly, { recursive: true, force: true }); }

  const cases = [
    [".opencode", true, "opencode"], ["opencode.json", false, "opencode"],
    [".claude", true, "claude-code"], ["CLAUDE.md", false, "claude-code"],
    [".cursor", true, "cursor"], [".gemini", true, "gemini-cli"],
    ["GEMINI.md", false, "gemini-cli"], [".codex", true, "codex"],
  ];
  for (const [marker, isDir, expected] of cases) {
    const d = freshDir(`detect-${expected}`);
    try {
      if (isDir) fs.mkdirSync(path.join(d, marker)); else fs.writeFileSync(path.join(d, marker), "");
      const detected = detectAdapters(d).detected;
      assert.equal(detected.includes("generic"), false, `${marker}: generic must not shadow a dedicated adapter`);
      assert.deepEqual(detected, [expected], `${marker}: dedicated adapter detected`);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  }
});

test("wf adapter CLI works end-to-end against another project root", () => {
  withTempProject((root) => {
    const list = runCli(["--root", root, "adapter", "list", "--json"]);
    assert.equal(list.status, 0, list.stderr);
    const listed = JSON.parse(list.stdout).adapters;
    assert.equal(listed.length, 6);
    assert.ok(listed.every((a) => a.installed === false));

    const detect = runCli(["--root", root, "adapter", "detect", "--json"]);
    assert.equal(detect.status, 0);
    assert.deepEqual(JSON.parse(detect.stdout), { detected: ["generic"], installed: [] });

    const install = runCli(["--root", root, "adapter", "install", "opencode", "cursor"]);
    assert.equal(install.status, 0, install.stderr);
    assert.match(install.stdout, /Installed\/synced adapters: cursor, opencode/);

    const check = runCli(["--root", root, "adapter", "check"]);
    assert.equal(check.status, 0, check.stdout);
    assert.match(check.stdout, /Adapters in sync: cursor, opencode/);

    const sync = runCli(["--root", root, "adapter", "sync"]);
    assert.equal(sync.status, 0, sync.stderr);
    assert.match(sync.stdout, /Everything is already in sync/);

    const bad = runCli(["--root", root, "adapter", "install", "unknown-tool"]);
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr + bad.stdout, /Unknown adapter "unknown-tool"/);

    const version = runCli(["--version"]);
    assert.equal(version.status, 0);
    assert.equal(version.stdout.trim(), "wf 2.0.0");
  }, "cli");
});
