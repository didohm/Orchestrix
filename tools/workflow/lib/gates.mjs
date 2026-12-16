import { ARTIFACTS, STAGE_VERIFICATION_RULES } from "./artifacts.mjs";
import { STAGES } from "./constants.mjs";
import { checkArtifact, checkProjectTree } from "./markdown.mjs";
import { missingDiscovery } from "./discovery.mjs";
import { validateTasks } from "./tasks.mjs";
import { findingsFor, unresolvedBlockers } from "./findings.mjs";
import { scanProject, unresolvedScanHits } from "./security.mjs";
import { stageVerifications } from "./verify.mjs";
import { mentions, nowIso } from "./utils.mjs";

const mk = (id, label, passed, detail = "") => ({ id, label, passed: Boolean(passed), detail });

function artifactCheck(id, label, root, spec) {
  const res = checkArtifact(root, spec);
  return mk(id, label, res.passed, res.passed ? `${res.chars} meaningful characters; all required sections present` : res.issues.join("; "));
}

function verificationChecks(state, stageNumber) {
  const records = stageVerifications(state, stageNumber);
  return (STAGE_VERIFICATION_RULES[stageNumber] ?? []).map((rule) => {
    const passing = records.filter((r) => r.passed && rule.kinds.includes(r.kind));
    const detail = passing.length ? passing.map((r) => `${r.id} (${r.kind}): ${r.command}`).join("; ") : `No passing ${rule.kinds.join("/")} verification recorded in Stage ${stageNumber}.`;
    return mk(`stage${stageNumber}-verify-${rule.kinds.join("-")}`, `Stage ${stageNumber}: ${rule.label}`, passing.length > 0, detail);
  });
}

import fs from "node:fs";
import path from "node:path";
function requireText(root, rel) { try { return fs.readFileSync(path.join(root, rel), "utf8"); } catch { return ""; } }

function evaluateStage1(root, state) {
  const checks = [];
  const missing = missingDiscovery(state);
  checks.push(mk("s1-fields", "All 10 required discovery areas answered with concrete values", missing.length === 0, missing.length ? `Missing/invalid: ${missing.map((m) => `${m.key} (${m.problem})`).join("; ")}` : "purpose, brand, colors, pages, features, design style, dashboard, responsiveness, audience, technical preferences"));
  checks.push(artifactCheck("s1-spec", "Discovery & design specification is complete", root, ARTIFACTS.discovery));
  const d = state.discovery;
  checks.push(mk("s1-approval", "Explicit user approval recorded", d.approved && d.approvedBy && d.approvalEvidence, d.approved ? `${d.approvedBy} at ${d.approvedAt}: "${d.approvalEvidence}"` : "Not approved. Present the spec and record explicit approval with `wf discover approve`."));
  return checks;
}

function evaluateStage2(root, state) {
  const checks = [];
  checks.push(artifactCheck("s2-architecture", "Architecture document is complete", root, ARTIFACTS.architecture));
  checks.push(artifactCheck("s2-design", "Design system document is complete", root, ARTIFACTS.designSystem));
  let tasksOk = false, taskDetail = "", tasks = state.tasks;
  try {
    if (!tasks.length) throw new Error("No tasks imported. Use `wf plan import <file.json>`.");
    tasks = validateTasks(state.tasks);
    const waves = new Set(tasks.map((t) => t.wave)).size;
    tasksOk = true;
    taskDetail = `${tasks.length} task(s) in ${waves} wave(s); agents, dependencies, acceptance criteria and parallel write scopes valid`;
  } catch (e) { taskDetail = e.message; }
  checks.push(mk("s2-tasks", "Task DAG is valid: assigned specialists, no cycles, no parallel write conflicts", tasksOk, taskDetail));
  const planText = requireText(root, ARTIFACTS.plan.path);
  const missingIds = tasksOk ? tasks.filter((t) => !mentions(planText, t.id)).map((t) => t.id) : [];
  checks.push(mk("s2-plan-tasks", "Task breakdown in the plan lists every task id", tasksOk && missingIds.length === 0, tasksOk ? (missingIds.length ? `Missing task ids in plan: ${missingIds.join(", ")}` : "Every task id appears in the plan") : "Cannot verify until tasks are valid"));
  checks.push(artifactCheck("s2-plan", "Multi-agent development plan is complete", root, ARTIFACTS.plan));
  return checks;
}

function evaluateStage3(root, state) {
  const checks = [];
  const total = state.tasks.length;
  const done = state.tasks.filter((t) => t.status === "done" && t.evidence && t.reviewerNote).length;
  const notDone = state.tasks.filter((t) => !(t.status === "done" && t.evidence && t.reviewerNote)).map((t) => `${t.id}:${t.status}`);
  checks.push(mk("s3-tasks-done", "Every implementation task is done, submitted with evidence, and approved by review", total > 0 && done === total, total ? `${done}/${total} tasks approved${notDone.length ? `; open: ${notDone.join(", ")}` : ""}` : "No tasks in the plan"));
  checks.push(artifactCheck("s3-report", "Implementation report is complete", root, ARTIFACTS.implementation));
  const text = requireText(root, ARTIFACTS.implementation.path);
  const missingIds = state.tasks.filter((t) => !mentions(text, t.id)).map((t) => t.id);
  checks.push(mk("s3-report-tasks", "Implementation report references every task id", total > 0 && missingIds.length === 0, total === 0 ? "No tasks in the plan" : (missingIds.length ? `Missing: ${missingIds.join(", ")}` : "All task ids referenced")));
  checks.push(...verificationChecks(state, 3));
  return checks;
}

function evaluateStage4(root, state) {
  const checks = [];
  checks.push(artifactCheck("s4-report", "Debugging & code audit report is complete", root, ARTIFACTS.debugAudit));
  const stage4 = state.stages[3];
  const tree = checkProjectTree(root, ARTIFACTS.projectTree, Date.parse(stage4.startedAt ?? 0));
  checks.push(mk("s4-tree", "Fresh complete project tree generated by `wf tree --write` after Stage 4 started", tree.passed, tree.passed ? `Generated at ${tree.generatedAt}` : tree.issues.join("; ")));
  const findings = findingsFor(state, 4);
  const blockers = unresolvedBlockers(state, 4);
  checks.push(mk("s4-blockers", "No open or risk-accepted critical/high audit findings", blockers.length === 0, blockers.length ? `Unresolved: ${blockers.map((f) => `${f.id}[${f.severity}/${f.status}]`).join(", ")}` : `${findings.length} audit finding(s) recorded; no critical/high blockers`));
  const text = requireText(root, ARTIFACTS.debugAudit.path);
  const missing = findings.filter((f) => !mentions(text, f.id)).map((f) => f.id);
  checks.push(mk("s4-report-findings", "Audit report documents every audit finding id", missing.length === 0, missing.length ? `Missing finding ids: ${missing.join(", ")}` : findings.length ? "All audit finding ids referenced" : "No audit findings recorded"));
  checks.push(...verificationChecks(state, 4));
  return checks;
}

function evaluateStage5(root, state) {
  const checks = [];
  checks.push(artifactCheck("s5-report", "Security audit report is complete", root, ARTIFACTS.securityAudit));
  const text = requireText(root, ARTIFACTS.securityAudit.path);
  const findings = findingsFor(state, 5);
  const blockers = unresolvedBlockers(state, 5);
  checks.push(mk("s5-blockers", "No open or risk-accepted critical/high security findings", blockers.length === 0, blockers.length ? `Unresolved: ${blockers.map((f) => `${f.id}[${f.severity}/${f.status}]`).join(", ")}` : `${findings.length} security finding(s) recorded; no critical/high blockers`));
  const missingFindings = findings.filter((f) => !mentions(text, f.id)).map((f) => f.id);
  checks.push(mk("s5-report-findings", "Security report documents every security finding id", missingFindings.length === 0, missingFindings.length ? `Missing finding ids: ${missingFindings.join(", ")}` : findings.length ? "All security finding ids referenced" : "No security findings recorded"));
  let scan = { hits: [], filesScanned: 0, scannedAt: null };
  try { scan = scanProject(root); } catch (e) { return [...checks, mk("s5-secrets", "Automated secret/config scan completes cleanly", false, e.message)]; }
  const unresolved = unresolvedScanHits(state, scan.hits);
  const triaged = scan.hits.filter((h) => state.security.triaged?.[h.fingerprint]?.status === "false-positive");
  checks.push(mk("s5-secrets", "Latest secret/config scan has zero unresolved hits", unresolved.length === 0, unresolved.length ? `${unresolved.length} unresolved hit(s): ${unresolved.map((h) => `${h.id} ${h.rule} at ${h.file}:${h.line}`).join("; ")}` : `${scan.filesScanned} files scanned; ${scan.hits.length} hit(s), ${triaged.length} triaged as false positive`));
  const missingTriaged = triaged.filter((h) => !mentions(text, h.id)).map((h) => h.id);
  checks.push(mk("s5-report-scan", "Security report documents every triaged scan hit", missingTriaged.length === 0, missingTriaged.length ? `Missing triaged scan hit ids: ${missingTriaged.join(", ")}` : triaged.length ? "All triaged scan hits referenced" : "No triaged scan hits to document"));
  checks.push(...verificationChecks(state, 5));
  return checks;
}

const EVALUATORS = { 1: evaluateStage1, 2: evaluateStage2, 3: evaluateStage3, 4: evaluateStage4, 5: evaluateStage5 };

export function evaluateGate(root, state, stageNumber = state.currentStage) {
  const n = Number(stageNumber);
  if (!Number.isInteger(n) || n < 1 || n > 5) throw new Error("Stage number must be 1-5.");
  const checks = EVALUATORS[n](root, state);
  return { stage: n, stageName: STAGES[n - 1].name, passed: checks.every((c) => c.passed), checkedAt: nowIso(), checks };
}

export function formatGate(result) {
  const lines = [`Gate check — Stage ${result.stage}: ${result.stageName}`, ""];
  for (const c of result.checks) lines.push(`${c.passed ? "PASS" : "FAIL"}  ${c.label}${c.detail ? `\n      ${c.detail}` : ""}`);
  lines.push("", result.passed ? `GATE ${result.stage} PASSED — ready to advance.` : `GATE ${result.stage} BLOCKED — complete the failed checks above.`);
  return lines.join("\n");
}
