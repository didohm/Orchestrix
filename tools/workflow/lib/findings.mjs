import { FINDING_CATEGORIES, SEVERITIES } from "./constants.mjs";
import { addHistory, saveState } from "./state.mjs";
import { fail, nowIso } from "./utils.mjs";

export const DOMAIN = Object.freeze({ 4: "audit", 5: "security" });
const PREFIX = Object.freeze({ 4: "AUD", 5: "SEC" });

export function findingsFor(state, stageNumber) {
  return state.findings.filter((f) => f.stage === stageNumber);
}

function nextId(state, stageNumber) {
  const prefix = PREFIX[stageNumber];
  let max = 0;
  for (const f of state.findings) {
    const m = f.id.match(new RegExp(`^${prefix}-(\\d+)$`));
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}

function normalizeFinding(raw, stageNumber, state) {
  if (!raw || typeof raw !== "object") fail("Each finding must be an object.");
  const severity = String(raw.severity ?? "").toLowerCase();
  const category = String(raw.category ?? "").toLowerCase();
  if (!SEVERITIES.includes(severity)) fail(`Finding severity must be one of: ${SEVERITIES.join(", ")}.`);
  if (!FINDING_CATEGORIES.includes(category)) fail(`Finding category must be one of: ${FINDING_CATEGORIES.join(", ")}.`);
  const text = (v, label) => { const s = String(v ?? "").trim(); if (!s) fail(`Finding ${label} is required.`); return s; };
  const id = raw.id ? String(raw.id).trim() : nextId(state, stageNumber);
  if (!new RegExp(`^${PREFIX[stageNumber]}-`).test(id)) fail(`Finding id "${id}" must start with ${PREFIX[stageNumber]}-.`);
  if (state.findings.some((f) => f.id === id)) fail(`Duplicate finding id "${id}".`);
  return {
    id, stage: stageNumber, domain: DOMAIN[stageNumber], severity, category,
    title: text(raw.title, "title"), location: text(raw.location, "location"),
    description: text(raw.description, "description"), recommendation: text(raw.recommendation, "recommendation"),
    status: "open", resolutionNote: null, resolvedAt: null, createdAt: nowIso(),
  };
}

export function addFindings(root, state, rawList, stageNumber) {
  if (![4, 5].includes(stageNumber)) fail("Findings can only be recorded for Stage 4 (debug/audit) or Stage 5 (security).");
  if (state.currentStage !== stageNumber) fail(`Findings for Stage ${stageNumber} can only be recorded while Stage ${stageNumber} is active (current: ${state.currentStage}).`);
  const list = Array.isArray(rawList) ? rawList : [rawList];
  if (!list.length) fail("No findings supplied.");
  const added = [];
  for (const raw of list) {
    const finding = normalizeFinding(raw, stageNumber, state);
    state.findings.push(finding);
    added.push(finding);
  }
  addHistory(state, "findings.added", added.map((f) => `${f.id} [${f.severity}/${f.category}] ${f.title}`).join("; "));
  saveState(root, state);
  return added;
}

export function resolveFinding(root, state, id, status, note) {
  const finding = state.findings.find((f) => f.id === id);
  if (!finding) fail(`Unknown finding "${id}".`);
  if (state.currentStage !== finding.stage) fail(`${id} belongs to Stage ${finding.stage}; resolve it during that stage (current: ${state.currentStage}).`);
  const allowed = ["fixed", "false-positive", "accepted-risk"];
  if (!allowed.includes(status)) fail(`Resolution status must be one of: ${allowed.join(", ")}.`);
  if (!note || String(note).trim().length < 4) fail("Resolving a finding requires --note \"<what was done and evidence>\".");
  if (status === "accepted-risk" && ["critical", "high"].includes(finding.severity)) fail(`Critical and high findings (${id}) cannot be accepted as risk; fix them or prove them false positives.`);
  finding.status = status; finding.resolutionNote = String(note).trim(); finding.resolvedAt = nowIso();
  addHistory(state, "finding.resolved", `${id} -> ${status}: ${finding.resolutionNote}`);
  saveState(root, state);
  return finding;
}

export function unresolvedBlockers(state, stageNumber) {
  return findingsFor(state, stageNumber).filter((f) => {
    const badStatus = statusFor(f);
    if (["critical", "high"].includes(f.severity)) return badStatus !== "fixed" && badStatus !== "false-positive";
    return false;
  });
}

export function statusFor(finding) { return finding.status; }
