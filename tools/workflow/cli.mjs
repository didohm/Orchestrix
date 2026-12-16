#!/usr/bin/env node
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { VERSION, STAGES, STATE_REL, DISCOVERY_FIELDS } from "./lib/constants.mjs";
import { ARTIFACTS } from "./lib/artifacts.mjs";
import { HELP } from "./lib/help.mjs";
import { WorkflowError, parseArgs, fail, nowIso, readJson, writeJson, naturalCompare } from "./lib/utils.mjs";
import { loadState, saveState, addHistory, initWorkflow, requireStage, reopenStage, stateFile } from "./lib/state.mjs";
import { evaluateGate, formatGate } from "./lib/gates.mjs";
import { setDiscovery, approveDiscovery, missingDiscovery, resolveField, discoverySpecPath } from "./lib/discovery.mjs";
import { importTasks, groupWaves, startTask, submitTask, approveTask, rejectTask, blockTask } from "./lib/tasks.mjs";
import { runVerification } from "./lib/verify.mjs";
import { addFindings, resolveFinding, findingsFor } from "./lib/findings.mjs";
import { runSecurityScan, triageScanHit, formatHit, scanProject, unresolvedScanHits } from "./lib/security.mjs";
import { buildTreeText, writeTreeReport } from "./lib/tree.mjs";
import { writeFinalReport } from "./lib/report.mjs";
import { listAdapters, detectAdapters, installAdapters, syncAdapters, checkAdapters } from "./adapters/installer.mjs";

const CLI_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(CLI_DIR, "..", "..");
const TEMPLATES_DIR = path.join(CLI_DIR, "templates");
const out = (s = "") => process.stdout.write(String(s) + "\n");
const err = (s) => process.stderr.write(String(s) + "\n");

function parseCli(argv) {
  let root = process.env.WF_ROOT ? path.resolve(process.env.WF_ROOT) : DEFAULT_ROOT;
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--root") { if (!argv[i + 1]) fail("--root needs a directory."); root = path.resolve(argv[i += 1]); }
    else if (a.startsWith("--root=")) root = path.resolve(a.slice(7));
    else rest.push(a);
  }
  return { root, ...parseArgs(rest) };
}

function printStatus(root, state, gate, asJson) {
  if (asJson) { out(JSON.stringify({ state, gate }, null, 2)); return; }
  const cur = STAGES[state.currentStage - 1];
  const complete = state.stageStatus === "complete";
  out(`Orchestrix — ${state.project.name}`);
  out(`Current: ${complete ? "COMPLETE (all 5 stages passed)" : `Stage ${state.currentStage}/5 — ${cur.name} [${state.stageStatus}]`}`);
  out("");
  for (const st of state.stages) {
    const mark = st.status === "passed" || (complete && st.number === 5) ? "[x]" : st.number === state.currentStage ? "[>]" : "[ ]";
    out(`  ${mark} ${st.number}. ${st.name} — ${complete && st.number === 5 ? "passed" : st.status}${st.passedAt ? ` (${st.passedAt.slice(0, 10)})` : ""}`);
  }
  const done = state.tasks.filter((t) => t.status === "done").length;
  const auditFindings = findingsFor(state, 4), secFindings = findingsFor(state, 5);
  const countOpen = (list, sev) => list.filter((f) => f.severity === sev && !["fixed", "false-positive"].includes(f.status)).length;
  out("");
  out(`Discovery: ${DISCOVERY_FIELDS.length - missingDiscovery(state).length}/${DISCOVERY_FIELDS.length} fields answered${state.discovery.approved ? " · user-approved" : ""}`);
  out(`Tasks: ${state.tasks.length ? `${done}/${state.tasks.length} done across ${groupWaves(state.tasks).length} wave(s)` : "not planned"}`);
  out(`Findings: audit ${auditFindings.length} (open critical/high: ${countOpen(auditFindings, "critical") + countOpen(auditFindings, "high")}) · security ${secFindings.length} (open critical/high: ${countOpen(secFindings, "critical") + countOpen(secFindings, "high")})`);
  const scans = state.verifications.length;
  out(`Verifications: ${scans} recorded${state.verifications.length ? ` · last: ${state.verifications.at(-1).id} ${state.verifications.at(-1).kind} ${state.verifications.at(-1).passed ? "PASS" : "FAIL"}` : ""}`);
  out("");
  if (gate) {
    out(`Gate ${gate.stage}: ${gate.passed ? "PASSED" : "BLOCKED"}`);
    for (const c of gate.checks) if (!c.passed) out(`  FAIL ${c.label}${c.detail ? ` — ${c.detail}` : ""}`);
  }
  out(`Next: ${nextAction(state, gate)}`);
}

function nextAction(state, gate) {
  if (state.stageStatus === "complete") return "All stages complete. Review docs/workflow/FINAL_REPORT.md and deliver.";
  if (gate?.passed) return `Run \`wf advance\` to lock Stage ${state.currentStage} and start the next stage.`;
  switch (state.currentStage) {
    case 1: {
      const missing = missingDiscovery(state);
      if (missing.length) return `Complete interactive discovery (${missing.map((m) => m.key).join(", ")}).`;
      if (!state.discovery.approved) return `Fill docs/workflow/01-discovery.md, get explicit user approval, record it with \`wf discover approve --by "<who>" --evidence "<quote>"\`, then gate and advance.`;
      return "Run `wf gate`, then `wf advance`.";
    }
    case 2: return "Dispatch product-architect, ui-ux-designer, and (if persistence is needed) database-engineer; consolidate docs/ARCHITECTURE.md, docs/design/DESIGN_SYSTEM.md, docs/workflow/02-multi-agent-plan.md; import tasks with `wf plan import`; gate and advance.";
    case 3: return `Implement waves in parallel, submit/approve every task, record passing test + build runs with \`wf verify\`, complete 03-implementation-report.md, then gate and advance.`;
    case 4: return "Run the app, fix defects, dispatch the code-auditor, record/resolve findings, regenerate the tree with `wf tree --write`, rerun test/build/smoke, fill 04-debug-audit.md, then gate and advance.";
    case 5: return "Run `wf security scan`, dispatch security-auditor, fix critical/high issues, rerun test/smoke and scan, fill 05-security-audit.md, gate and advance.";
    default: return "";
  }
}

function cmdStatus(root, opts, pos) {
  const state = loadState(root);
  if (state.stageStatus === "complete") { printStatus(root, state, null, opts.json === true); return; }
  const gate = state.stages[state.currentStage - 1].gate ?? evaluateGate(root, state, state.currentStage);
  printStatus(root, state, gate, opts.json === true);
}

function cmdGate(root, opts) {
  const state = loadState(root);
  if (state.stageStatus === "complete") { out("Workflow is complete; no gate remains."); return; }
  const result = evaluateGate(root, state, state.currentStage);
  const st = state.stages[state.currentStage - 1];
  st.gate = result;
  if (result.passed && st.status !== "passed") { st.status = "gate_ready"; state.stageStatus = "gate_ready"; }
  if (!result.passed) { if (st.status === "gate_ready") { st.status = "in_progress"; state.stageStatus = "in_progress"; } }
  saveState(root, state);
  out(formatGate(result));
  if (opts.json === true) out(JSON.stringify(result, null, 2));
  if (!result.passed) process.exitCode = 1;
}

function cmdAdvance(root) {
  const state = loadState(root);
  if (state.stageStatus === "complete") { out("Workflow is already complete."); return; }
  const n = state.currentStage;
  const result = evaluateGate(root, state, n);
  const st = state.stages[n - 1];
  st.gate = result;
  if (!result.passed) {
    if (st.status === "gate_ready") st.status = "in_progress";
    state.stageStatus = "in_progress";
    saveState(root, state);
    out(formatGate(result));
    err(`Advance refused: Stage ${n} gate has not passed. No stage was skipped.`);
    process.exitCode = 1;
    return;
  }
  st.status = "passed"; st.passedAt = nowIso();
  addHistory(state, "stage.passed", `Stage ${n} (${st.name}) passed its gate`);
  if (n < 5) {
    const next = state.stages[n];
    next.status = "in_progress"; next.startedAt = nowIso();
    state.currentStage = n + 1; state.stageStatus = "in_progress";
    if (n === 2) state.tasksLocked = true;
    addHistory(state, "stage.started", `Stage ${n + 1} (${next.name}) started`);
    saveState(root, state);
    out(formatGate(result));
    out("");
    out(`Stage ${n} PASSED. Advanced to Stage ${n + 1}: ${next.name}.`);
  } else {
    state.stageStatus = "complete";
    addHistory(state, "workflow.completed", "All 5 stages passed");
    saveState(root, state);
    const report = writeFinalReport(root, state);
    out(formatGate(result));
    out("");
    out(`Stage 5 PASSED. Workflow COMPLETE. Final report: ${report}`);
  }
}

function inputFile(root, file) {
  if (!file) fail("A JSON input file is required.");
  const p = path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
  return fs.existsSync(p) ? p : path.resolve(root, file);
}

function cmdInit(root, pos, opts) {
  if (opts.help === true) { out('Usage: wf init "<project name>" [--force]'); return; }
  const name = String(pos.join(" ")).trim() || "Untitled Project";
  const state = initWorkflow(root, TEMPLATES_DIR, name, { force: opts.force === true });
  out(`Initialized workflow for "${state.project.name}" in ${root}`);
  out(`State: ${STATE_REL}`);
  out("Created stage document templates: docs/workflow/01..05 and docs/ARCHITECTURE.md, docs/design/DESIGN_SYSTEM.md");
  out("Stage 1 is active. Run `wf status` for the next action.");
}

function cmdReopen(root, pos, opts) {
  const state = loadState(root);
  const n = Number(pos[0]);
  if (!Number.isInteger(n) || n < 1 || n > 5) fail("Usage: wf reopen <stage 1-5> --reason \"<why>\"");
  const reason = opts.reason;
  if (!reason || String(reason).trim().length < 4) fail("Reopening a stage requires --reason \"<why>\".");
  reopenStage(state, n, String(reason).trim());
  saveState(root, state);
  out(`Reopened Stage ${n}: ${STAGES[n - 1].name}. Later stages are pending again.`);
}

function cmdLog(root, pos) {
  const state = loadState(root);
  const message = pos.join(" ").trim();
  if (message.length < 2) fail('Usage: wf log "<decision or note>"');
  addHistory(state, "note", message);
  saveState(root, state);
  out("Note recorded in workflow history.");
}

function cmdDiscover(root, pos, opts) {
  const state = loadState(root);
  const sub = pos[0];
  if (sub === "show") {
    out(`Discovery — ${state.project.name}${state.discovery.approved ? " (approved)" : ""}`);
    for (const f of DISCOVERY_FIELDS) {
      const val = state.discovery.answers[f.key];
      out(`  ${f.key.padEnd(22)} ${val ? val : "(missing)"}`);
    }
    if (state.discovery.approved) out(`Approval: ${state.discovery.approvedBy} at ${state.discovery.approvedAt} — "${state.discovery.approvalEvidence}"`);
    return;
  }
  if (sub === "set") {
    const field = pos[1];
    const value = pos.slice(2).join(" ");
    if (!field) fail("Usage: wf discover set <field> \"<answer>\"");
    const updated = setDiscovery(root, state, { [field]: opts.value ?? value });
    out(`Saved discovery field(s): ${Object.keys(updated).join(", ")}`);
    const missing = missingDiscovery(state);
    out(missing.length ? `Still required: ${missing.map((m) => m.key).join(", ")}` : "All 10 discovery areas are answered. Fill docs/workflow/01-discovery.md, then obtain explicit user approval.");
    return;
  }
  if (sub === "import") {
    const data = readJson(inputFile(root, pos[1] ?? opts.file), "discovery answers file");
    const obj = data?.answers && typeof data.answers === "object" ? data.answers : data;
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) fail("Discovery import must be an object of field -> answer pairs.");
    const entries = {};
    for (const [k, v] of Object.entries(obj)) entries[k] = Array.isArray(v) ? v.join(", ") : String(v ?? "");
    const updated = setDiscovery(root, state, entries);
    out(`Imported discovery field(s): ${Object.keys(updated).join(", ")}`);
    const missing = missingDiscovery(state);
    out(missing.length ? `Still required: ${missing.map((m) => m.key).join(", ")}` : "All 10 discovery areas are answered.");
    return;
  }
  if (sub === "approve") {
    const approval = approveDiscovery(root, state, { by: opts.by, evidence: opts.evidence });
    out(`Recorded explicit user approval by ${approval.approvedBy}: "${approval.approvalEvidence}"`);
    out("Next: run `wf gate`, then `wf advance`.");
    return;
  }
  fail('Usage: wf discover <show|set|import|approve> ...');
}

function printTasks(tasks) {
  if (!tasks.length) { out("No tasks planned yet."); return; }
  for (const { wave, tasks: group } of groupWaves(tasks)) {
    out(`Wave ${wave} — ${group.length} parallel task(s)`);
    for (const t of group) {
      out(`  ${t.id.padEnd(6)} [${t.status.padEnd(11)}] ${t.agent.padEnd(18)} ${t.title}`);
      out(`         writes: ${t.writes.join(", ")}${t.dependencies.length ? ` · needs: ${t.dependencies.join(", ")}` : ""}`);
    }
  }
}

function cmdPlan(root, pos) {
  if (pos[0] !== "import") fail("Usage: wf plan import <tasks.json>");
  const state = loadState(root);
  const data = readJson(inputFile(root, pos[1]), "task plan file");
  const raw = Array.isArray(data) ? data : data?.tasks;
  const tasks = importTasks(root, state, raw);
  out(`Imported and validated ${tasks.length} task(s) in ${groupWaves(tasks).length} wave(s).`);
  printTasks(tasks);
}

function cmdTask(root, pos, opts) {
  const state = loadState(root);
  const sub = pos[0];
  if (sub === "list") { printTasks(state.tasks); return; }
  const id = pos[1];
  if (!id) fail("Usage: wf task <list|start|submit|approve|reject|block> <id> ...");
  let task;
  if (sub === "start") task = startTask(root, state, id);
  else if (sub === "submit") task = submitTask(root, state, id, opts.evidence);
  else if (sub === "approve") task = approveTask(root, state, id, opts.note ?? opts.evidence);
  else if (sub === "reject") task = rejectTask(root, state, id, opts.note);
  else if (sub === "block") task = blockTask(root, state, id, opts.note);
  else fail('Usage: wf task <list|start|submit|approve|reject|block> ...');
  out(`${task.id}: ${task.status}${task.evidence ? ` — evidence: ${task.evidence}` : ""}${task.reviewerNote ? ` — review: ${task.reviewerNote}` : ""}${task.blockNote ? ` — blocked: ${task.blockNote}` : ""}`);
}

function cmdVerify(root, pos, opts) {
  const state = loadState(root);
  const kind = pos[0];
  const command = pos.slice(1).join(" ");
  if (!kind || !command) fail('Usage: wf verify <test|build|lint|typecheck|e2e|smoke|security|other> "<command>"');
  const timeout = opts.timeout ? Number(opts.timeout) : 600_000;
  if (!Number.isFinite(timeout) || timeout <= 0) fail("--timeout must be a positive number of milliseconds.");
  const rec = runVerification(root, state, kind, command, { timeout });
  out(`${rec.id} ${rec.passed ? "PASS" : "FAIL"} — stage ${rec.stage} ${rec.kind}, exit ${rec.exitCode}, ${rec.durationMs}ms`);
  out(`Command: ${rec.command}`);
  out(`Log: ${rec.log}`);
  if (rec.outputTail) out(`Output tail:\n${rec.outputTail.split(/\r?\n/).map((l) => "  " + l).join("\n")}`);
  if (!rec.passed) process.exitCode = 1;
}

function parseStageFlag(opts, state) {
  const n = Number(opts.stage ?? state.currentStage);
  if (![4, 5].includes(n)) fail("--stage must be 4 (debug/audit) or 5 (security).");
  return n;
}

function printFindings(list) {
  if (!list.length) { out("No findings recorded."); return; }
  for (const f of list) {
    out(`${f.id} [${f.severity}/${f.category}] ${f.status} — ${f.title}`);
    out(`  location: ${f.location}${f.resolutionNote ? `\n  resolution: ${f.resolutionNote}` : ""}`);
  }
}

function cmdFinding(root, pos, opts) {
  const state = loadState(root);
  const sub = pos[0];
  if (sub === "list") {
    const n = opts.stage ? parseStageFlag(opts, state) : null;
    printFindings(n ? findingsFor(state, n) : state.findings);
    return;
  }
  if (sub === "add") {
    const stage = parseStageFlag(opts, state);
    const [f] = addFindings(root, state, [{
      severity: opts.severity, category: opts.category, title: opts.title, location: opts.location,
      description: opts.description, recommendation: opts.recommendation,
    }], stage);
    out(`Recorded ${f.id} [${f.severity}/${f.category}] ${f.title} at ${f.location}`);
    return;
  }
  if (sub === "import") {
    const stage = parseStageFlag(opts, state);
    const data = readJson(inputFile(root, pos[1] ?? opts.file), "findings file");
    const list = Array.isArray(data) ? data : data?.findings;
    if (!Array.isArray(list)) fail("Findings file must be an array or { \"findings\": [...] }.");
    const added = addFindings(root, state, list, stage);
    for (const f of added) out(`Recorded ${f.id} [${f.severity}/${f.category}] ${f.title} at ${f.location}`);
    return;
  }
  if (sub === "resolve") {
    const id = pos[1];
    if (!id) fail("Usage: wf finding resolve <id> --status <fixed|false-positive|accepted-risk> --note \"<evidence>\"");
    const f = resolveFinding(root, state, id, opts.status, opts.note);
    out(`${f.id} resolved as ${f.status}: ${f.resolutionNote}`);
    return;
  }
  fail("Usage: wf finding <add|import|resolve|list> ...");
}

function cmdSecurity(root, pos, opts) {
  const state = loadState(root);
  const sub = pos[0];
  if (sub === "scan") {
    const record = runSecurityScan(root, state);
    out(`Security scan: ${record.filesScanned} file(s) scanned; ${record.counts.critical} critical, ${record.counts.high} high, ${record.counts.medium} medium, ${record.counts.low} low.`);
    if (!record.hits.length) { out("CLEAN — no secret or insecure-configuration patterns detected."); return; }
    for (const h of record.hits) out(`  ${formatHit(h)}`);
    const triaged = record.hits.filter((h) => state.security.triaged?.[h.fingerprint]?.status === "false-positive").length;
    const unresolved = unresolvedScanHits(state, record.hits);
    out(`BLOCKED — ${unresolved.length} unresolved hit(s), ${triaged} triaged false positive. Fix real findings and rescan, or run \`wf security triage <SCAN-id> --note "<why>"\`.`);
    process.exitCode = 2;
    return;
  }
  if (sub === "triage") {
    const id = pos[1];
    if (!id) fail("Usage: wf security triage <SCAN-id> --note \"<why this is a false positive>\"");
    const t = triageScanHit(root, state, id, { note: opts.note, status: opts.status });
    out(`Triaged ${t.id} (${t.rule} at ${t.file}:${t.line}) as false positive: ${t.note}`);
    return;
  }
  if (sub === "status") {
    const fresh = scanProject(root);
    const unresolved = unresolvedScanHits(state, fresh.hits);
    out(`${fresh.filesScanned} file(s); ${fresh.hits.length} hit(s), ${unresolved.length} unresolved.`);
    for (const h of fresh.hits) out(`  ${unresolved.some((u) => u.fingerprint === h.fingerprint) ? "OPEN" : "TRIAGED"} ${formatHit(h)}`);
    return;
  }
  fail("Usage: wf security <scan|triage|status> ...");
}

function cmdAdapter(root, pos, opts) {
  const sub = pos[0];
  const ids = pos.slice(1);
  if (sub === "list") {
    const adapters = listAdapters(root);
    if (opts.json === true) { out(JSON.stringify({ adapters }, null, 2)); return; }
    out("Supported adapters:");
    for (const a of adapters) {
      out(`  ${a.id.padEnd(12)} ${a.displayName} [${a.installed ? "installed" : "available"}]`);
      out(`    ${a.description}`);
      const c = a.capabilities, e = c.enforcement;
      out(`    agents: ${c.agents} · commands: ${c.commands} · skills: ${c.skills} · instructions: ${c.instructionsFiles.join(", ")}`);
      out(`    enforcement: path-scoped writes ${e.pathScopedWrites} · read-only auditors ${e.readOnlyAgents} · delegation deny ${e.delegationDeny} · user questions ${e.userQuestions}`);
    }
    return;
  }
  if (sub === "detect") {
    const info = detectAdapters(root);
    if (opts.json === true) { out(JSON.stringify(info, null, 2)); return; }
    out(`Detected adapters: ${info.detected.length ? info.detected.join(", ") : "none"}`);
    out(`Installed adapters: ${info.installed.length ? info.installed.join(", ") : "none"}`);
    if (!info.installed.length) out("Next: run `node tools/workflow/cli.mjs adapter install <id...|all>` (generic is the fallback for any agentic tool).");
    return;
  }
  if (sub === "install" || sub === "sync") {
    if (sub === "install" && !ids.length) fail("Usage: wf adapter install <id...|all> [--force]");
    const result = sub === "install"
      ? installAdapters(root, { adapters: ids, force: opts.force === true, kitRoot: DEFAULT_ROOT })
      : syncAdapters(root, { adapters: ids, force: opts.force === true, kitRoot: DEFAULT_ROOT });
    if (opts.json === true) { out(JSON.stringify(result, null, 2)); return; }
    out(`${sub === "install" ? "Installed/synced" : "Synced"} adapters: ${result.target.join(", ")}`);
    if (result.written.length || result.removed.length) {
      out(`Files written: ${result.written.length} (new ${result.created}, updated ${result.updated}) · unchanged: ${result.unchanged} · removed: ${result.removed.length}`);
    } else {
      out(`Everything is already in sync (${result.unchanged} file(s) unchanged).`);
    }
    out(`Installed adapters: ${result.installed.join(", ")}`);
    out(`Manifest: ${result.manifestPath}`);
    return;
  }
  if (sub === "check") {
    const result = checkAdapters(root, { kitRoot: DEFAULT_ROOT });
    if (opts.json === true) { out(JSON.stringify(result, null, 2)); if (!result.ok) process.exitCode = 1; return; }
    if (!result.installed.length) { out("No adapters installed. Run `node tools/workflow/cli.mjs adapter install <id|all>`."); return; }
    if (result.ok) { out(`Adapters in sync: ${result.installed.join(", ")} (${result.filesChecked} file check(s)).`); return; }
    for (const issue of result.issues) out(`  ${issue.problem.toUpperCase().padEnd(8)} ${issue.adapter} ${issue.path} — ${issue.detail}`);
    const bad = new Set(result.issues.map((i) => i.adapter));
    out(`Adapter check FAILED — ${result.issues.length} issue(s) across ${bad.size} adapter(s). Run \`node tools/workflow/cli.mjs adapter sync\` to regenerate.`);
    process.exitCode = 1;
    return;
  }
  fail("Usage: wf adapter <list|detect|install|sync|check> ...");
}

function cmdTree(root, pos, opts) {
  const maxDepth = opts["max-depth"] ? Number(opts["max-depth"]) : 20;
  if (!Number.isInteger(maxDepth) || maxDepth < 1) fail("--max-depth must be a positive integer.");
  let state = null;
  try { state = loadState(root); } catch { /* tree can run before init */ }
  const projectName = state?.project?.name ?? path.basename(root);
  if (opts.write === true) {
    const built = writeTreeReport(root, projectName, { maxDepth });
    if (state) {
      state.tree = { generatedAt: built.generatedAt, files: built.stats.files, directories: built.stats.directories };
      addHistory(state, "tree.generated", `${built.stats.directories} directories, ${built.stats.files} files -> ${built.path}`);
      saveState(root, state);
    }
    out(`Wrote ${built.path} (${built.stats.directories} directories, ${built.stats.files} files).`);
    return;
  }
  out(buildTreeText(root, { projectName, maxDepth }).text);
}

async function main() {
  const { root, pos, opts } = parseCli(process.argv.slice(2));
  const cmd = pos[0];
  if (cmd === "--version" || cmd === "-v" || cmd === "version" || opts.version === true) { out(`wf ${VERSION}`); return; }
  if (!cmd || cmd === "help" || opts.help === true) { out(HELP); return; }
  const handlers = {
    init: cmdInit, status: cmdStatus, gate: cmdGate, advance: cmdAdvance, reopen: cmdReopen, log: cmdLog, discover: cmdDiscover,
    plan: cmdPlan, task: cmdTask, verify: cmdVerify, finding: cmdFinding, security: cmdSecurity, tree: cmdTree, adapter: cmdAdapter,
  };
  const handler = handlers[cmd];
  if (!handler) fail(`Unknown command "${cmd}". Run \`wf help\` for usage.`);
  await handler(root, pos.slice(1), opts);
}

main().catch((e) => {
  if (e instanceof WorkflowError) { err(`Error: ${e.message}`); process.exitCode = 1; }
  else { err(`Unexpected error: ${e.stack || e.message}`); process.exitCode = 1; }
});
