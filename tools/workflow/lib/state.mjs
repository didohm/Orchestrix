import fs from "node:fs";
import path from "node:path";
import { SCHEMA_VERSION, STAGES, STATE_REL, DISCOVERY_FIELDS } from "./constants.mjs";
import { TEMPLATES } from "./artifacts.mjs";
import { WorkflowError, nowIso, writeJson, readJson, ensureDir, fail } from "./utils.mjs";

export const stateFile = (root) => path.join(root, STATE_REL);
export const workflowDir = (root) => path.join(root, ".workflow");

export function loadState(root) {
  const file = stateFile(root);
  if (!fs.existsSync(file)) fail(`Workflow is not initialized in ${root}. Run: wf init "<project name>"`);
  const state = readJson(file, STATE_REL);
  if (state.schemaVersion !== SCHEMA_VERSION) fail(`Unsupported workflow state schema: ${state.schemaVersion}`);
  return state;
}

export function saveState(root, state) {
  state.updatedAt = nowIso();
  writeJson(stateFile(root), state);
}

export function addHistory(state, action, detail) {
  state.history.push({ at: nowIso(), stage: state.currentStage, action, detail: String(detail ?? "") });
  if (state.history.length > 500) state.history = state.history.slice(-500);
}

export function currentStage(state) { return STAGES[state.currentStage - 1]; }

export function blankAnswers() {
  return Object.fromEntries(DISCOVERY_FIELDS.map((f) => [f.key, ""]));
}

export function createInitialState(projectName) {
  const now = nowIso();
  const stages = STAGES.map((s) => ({
    number: s.number, id: s.id, name: s.name, status: s.number === 1 ? "in_progress" : "pending",
    startedAt: s.number === 1 ? now : null, passedAt: null, gate: null,
  }));
  return {
    schemaVersion: SCHEMA_VERSION,
    project: { name: projectName, createdAt: now, updatedAt: now },
    currentStage: 1,
    stageStatus: "in_progress",
    stages,
    discovery: { answers: blankAnswers(), approved: false, approvedBy: null, approvedAt: null, approvalEvidence: null },
    tasks: [],
    tasksLocked: false,
    verifications: [],
    findings: [],
    security: { scan: null, triaged: {} },
    tree: { generatedAt: null, files: 0, directories: 0 },
    history: [],
  };
}

export function initWorkflow(root, templatesDir, projectName, { force = false } = {}) {
  if (fs.existsSync(stateFile(root)) && !force) {
    fail(`Workflow is already initialized (${STATE_REL}). Use \`wf status\`, or pass --force to reset the state only.`);
  }
  ensureDir(workflowDir(root));
  const state = createInitialState(projectName);
  for (const rel of TEMPLATES) {
    const dest = path.join(root, rel);
    if (fs.existsSync(dest) && !force) continue;
    const src = path.join(templatesDir, path.basename(rel));
    let text = fs.readFileSync(src, "utf8");
    text = text.replaceAll("{{projectName}}", projectName);
    ensureDir(path.dirname(dest));
    fs.writeFileSync(dest, text, "utf8");
  }
  addHistory(state, "init", `Initialized workflow for "${projectName}"`);
  saveState(root, state);
  return state;
}

export function requireStage(state, number, action) {
  if (state.currentStage !== number) {
    const cur = currentStage(state);
    throw new WorkflowError(`${action} is only allowed in Stage ${number}. Current stage is Stage ${state.currentStage} (${cur.name}).`);
  }
  if (state.stageStatus === "complete") throw new WorkflowError("Workflow is already complete.");
}

export function reopenStage(state, number, reason) {
  if (number < 1 || number > 5) fail("Stage number must be between 1 and 5.");
  if (number > state.currentStage) fail(`Cannot reopen future Stage ${number}; it has not started yet.`);
  if (number === state.currentStage && state.stageStatus === "in_progress") fail(`Stage ${number} is already in progress.`);
  const now = nowIso();
  for (const st of state.stages) {
    if (st.number === number) { st.status = "in_progress"; st.passedAt = null; st.gate = null; if (!st.startedAt) st.startedAt = now; }
    if (st.number > number) { st.status = "pending"; st.startedAt = null; st.passedAt = null; st.gate = null; }
  }
  state.currentStage = number;
  state.stageStatus = "in_progress";
  if (number === 1) {
    state.discovery.approved = false; state.discovery.approvedBy = null; state.discovery.approvedAt = null; state.discovery.approvalEvidence = null;
  }
  if (number <= 2) state.tasksLocked = false;
  addHistory(state, "reopen", `Stage ${number} reopened: ${reason}`);
  return state;
}
