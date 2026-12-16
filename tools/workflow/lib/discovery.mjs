import path from "node:path";
import { DISCOVERY_FIELDS } from "./constants.mjs";
import { ARTIFACTS } from "./artifacts.mjs";
import { checkArtifact } from "./markdown.mjs";
import { addHistory, saveState, requireStage } from "./state.mjs";
import { fail, nowIso } from "./utils.mjs";

const UNRESOLVED = /^(tbd|todo|unknown|unsure|not sure|idk|n\/?a|none|null|\?+|-+)$/i;
const PLACEHOLDER = /\b(tbd|todo|to be (determined|confirmed|decided)|placeholder|lorem ipsum)\b/i;

export function resolveField(name) {
  const clean = String(name).trim().toLowerCase().replace(/[_\s]+/g, "-");
  const camel = clean.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const field = DISCOVERY_FIELDS.find((f) => f.aliases.includes(clean) || f.key.toLowerCase() === camel.toLowerCase() || f.key.toLowerCase() === clean);
  if (!field) fail(`Unknown discovery field "${name}". Valid fields: ${DISCOVERY_FIELDS.map((f) => f.key).join(", ")}`);
  return field;
}

export function cleanAnswer(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

export function validateAnswer(field, raw) {
  const value = cleanAnswer(raw);
  if (!value) return "is required";
  if (UNRESOLVED.test(value) || PLACEHOLDER.test(value)) return "must be a concrete answer, not a placeholder";
  if (value.length < field.minLength) return `is too short (need at least ${field.minLength} characters)`;
  return null;
}

export function missingDiscovery(state) {
  const missing = [];
  for (const field of DISCOVERY_FIELDS) {
    const problem = validateAnswer(field, state.discovery.answers[field.key]);
    if (problem) missing.push({ key: field.key, label: field.label, problem });
  }
  return missing;
}

function invalidateApproval(state) {
  if (state.discovery.approved || state.stageStatus === "gate_ready") {
    state.discovery.approved = false; state.discovery.approvedBy = null; state.discovery.approvedAt = null; state.discovery.approvalEvidence = null;
    state.stages[0].status = "in_progress";
    state.stageStatus = "in_progress";
  }
}

export function setDiscovery(root, state, entries) {
  requireStage(state, 1, "Discovery answers");
  const normalized = {};
  for (const [name, value] of Object.entries(entries)) {
    const field = resolveField(name);
    const problem = validateAnswer(field, value);
    if (problem) fail(`Discovery field "${field.key}" ${problem}.`);
    normalized[field.key] = cleanAnswer(value);
  }
  if (!Object.keys(normalized).length) fail("No discovery answers were provided.");
  Object.assign(state.discovery.answers, normalized);
  if (normalized.brandName) state.project.name = normalized.brandName;
  invalidateApproval(state);
  addHistory(state, "discovery.updated", `Updated: ${Object.keys(normalized).join(", ")}`);
  saveState(root, state);
  return normalized;
}

export function approveDiscovery(root, state, { by, evidence }) {
  requireStage(state, 1, "Discovery approval");
  const missing = missingDiscovery(state);
  if (missing.length) fail(`Cannot approve: ${missing.length} discovery field(s) are incomplete (${missing.map((m) => m.key).join(", ")}).`);
  if (!by || cleanAnswer(by).length < 2) fail("Approval needs --by \"<who approved>\".");
  if (!evidence || cleanAnswer(evidence).length < 4) fail("Approval needs --evidence \"<the user's explicit approval>\".");
  const artifact = checkArtifact(root, ARTIFACTS.discovery);
  if (!artifact.passed) fail(`Cannot approve: the discovery specification is incomplete.\n- ${artifact.issues.join("\n- ")}`);
  state.discovery.approved = true;
  state.discovery.approvedBy = cleanAnswer(by);
  state.discovery.approvedAt = nowIso();
  state.discovery.approvalEvidence = cleanAnswer(evidence);
  addHistory(state, "discovery.approved", `Approved by ${state.discovery.approvedBy}: ${state.discovery.approvalEvidence}`);
  saveState(root, state);
  return state.discovery;
}

export function discoverySpecPath(root) { return path.join(root, ARTIFACTS.discovery.path); }
