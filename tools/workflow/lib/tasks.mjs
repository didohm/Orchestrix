import { TASK_AGENTS } from "./constants.mjs";
import { addHistory, saveState, requireStage } from "./state.mjs";
import { fail, nowIso, naturalCompare } from "./utils.mjs";

const ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;

export function normalizeScope(raw) {
  let s = String(raw ?? "").trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
  s = s.replace(/\/\*\*$/, "").replace(/\/\*$/, "").replace(/\/+$/, "");
  if (!s) fail("Write scope cannot be empty.");
  if (s.startsWith("/") || /^[A-Za-z]:/.test(s)) fail(`Write scope must be project-relative: "${raw}"`);
  if (/[*?[\]{}]/.test(s)) fail(`Write scope may only use a trailing /** wildcard: "${raw}"`);
  const parts = s.split("/");
  if (parts.some((p) => p === ".." || p === "." || p === "")) fail(`Write scope must be a clean relative path: "${raw}"`);
  return parts.join("/");
}

export function scopesOverlap(a, b) {
  return a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
}

function toArray(value, label) {
  const arr = Array.isArray(value) ? value : (typeof value === "string" ? [value] : []);
  const clean = arr.map((x) => String(x ?? "").trim()).filter(Boolean);
  if (!clean.length) fail(`${label} must contain at least one non-empty entry.`);
  return clean;
}

export function computeWaves(tasks) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const memo = new Map();
  const visiting = new Set();
  function wave(id) {
    if (memo.has(id)) return memo.get(id);
    if (visiting.has(id)) fail(`Dependency cycle detected involving task "${id}".`);
    visiting.add(id);
    const task = byId.get(id);
    const deps = task.dependencies;
    const w = deps.length ? 1 + Math.max(...deps.map(wave)) : 1;
    visiting.delete(id);
    memo.set(id, w);
    return w;
  }
  for (const t of tasks) wave(t.id);
  return memo;
}

/** Validates and normalizes a raw task list. Returns tasks with computed waves, sorted by wave then id. */
export function validateTasks(rawTasks) {
  if (!Array.isArray(rawTasks) || !rawTasks.length) fail("Task plan must contain at least one task.");
  const seen = new Set();
  const tasks = rawTasks.map((raw, index) => {
    const where = `Task #${index + 1}`;
    if (!raw || typeof raw !== "object") fail(`${where} must be an object.`);
    const id = String(raw.id ?? "").trim();
    if (!ID_RE.test(id)) fail(`${where} has an invalid id "${id}" (use letters, digits, _, -; max 32 chars).`);
    if (seen.has(id)) fail(`Duplicate task id "${id}".`);
    seen.add(id);
    const title = String(raw.title ?? "").trim();
    const description = String(raw.description ?? "").trim();
    const agent = String(raw.agent ?? "").trim();
    if (!title) fail(`Task ${id}: title is required.`);
    if (!description) fail(`Task ${id}: description is required.`);
    if (!TASK_AGENTS.includes(agent)) fail(`Task ${id}: agent must be one of ${TASK_AGENTS.join(", ")}.`);
    const dependencies = Array.isArray(raw.dependencies) ? [...new Set(raw.dependencies.map((d) => String(d).trim()).filter(Boolean))] : [];
    const writes = [...new Set(toArray(raw.writes, `Task ${id}: writes`).map(normalizeScope))];
    const acceptance = toArray(raw.acceptance, `Task ${id}: acceptance`);
    const verify = toArray(raw.verify, `Task ${id}: verify`);
    const deliverables = Array.isArray(raw.deliverables) ? raw.deliverables.map((d) => String(d).trim()).filter(Boolean) : [];
    const interfaces = String(raw.interfaces ?? "").trim();
    return { id, title, description, agent, dependencies, writes, deliverables, interfaces, acceptance, verify,
      wave: 0, status: "todo", evidence: null, reviewerNote: null, blockNote: null, reviewRounds: 0, createdAt: nowIso(), startedAt: null, completedAt: null };
  });
  for (const t of tasks) {
    for (const dep of t.dependencies) {
      if (dep === t.id) fail(`Task ${t.id} cannot depend on itself.`);
      if (!seen.has(dep)) fail(`Task ${t.id} depends on unknown task "${dep}".`);
    }
  }
  const waves = computeWaves(tasks);
  for (const t of tasks) t.wave = waves.get(t.id);
  const byWave = new Map();
  for (const t of tasks) {
    if (!byWave.has(t.wave)) byWave.set(t.wave, []);
    byWave.get(t.wave).push(t);
  }
  for (const [wave, group] of byWave) {
    for (let i = 0; i < group.length; i += 1) for (let j = i + 1; j < group.length; j += 1) {
      const a = group[i], b = group[j];
      for (const wa of a.writes) for (const wb of b.writes) {
        if (scopesOverlap(wa, wb)) {
          fail(`Parallel write conflict in wave ${wave}: ${a.id} owns "${wa}" and ${b.id} owns "${wb}". Add a dependency or split ownership.`);
        }
      }
    }
  }
  return tasks.sort((a, b) => a.wave - b.wave || naturalCompare(a.id, b.id));
}

export function groupWaves(tasks) {
  const waves = new Map();
  for (const t of tasks) {
    if (!waves.has(t.wave)) waves.set(t.wave, []);
    waves.get(t.wave).push(t);
  }
  return [...waves.entries()].sort((a, b) => a[0] - b[0]).map(([wave, items]) => ({ wave, tasks: items }));
}

export function importTasks(root, state, rawTasks) {
  requireStage(state, 2, "Task plan import");
  if (state.tasksLocked) fail("Task plan is locked after Stage 2 passes. Use `wf reopen 2` to replan.");
  const tasks = validateTasks(rawTasks);
  state.tasks = tasks;
  addHistory(state, "tasks.imported", `Imported ${tasks.length} task(s) across ${groupWaves(tasks).length} wave(s)`);
  saveState(root, state);
  return tasks;
}

function findTask(state, id) {
  const task = state.tasks.find((t) => t.id === id);
  if (!task) fail(`Unknown task "${id}".`);
  return task;
}

function touch(task) { task.updatedAt = nowIso(); }

export function startTask(root, state, id) {
  requireStage(state, 3, "Task start");
  const task = findTask(state, id);
  if (!["todo", "blocked"].includes(task.status)) fail(`Task ${id} is ${task.status}; only todo or blocked tasks can be started.`);
  const pending = task.dependencies.filter((d) => findTask(state, d).status !== "done");
  if (pending.length) fail(`Task ${id} is waiting on dependencies: ${pending.join(", ")}.`);
  task.status = "in_progress"; task.startedAt = task.startedAt ?? nowIso(); task.blockNote = null; task.reviewerNote = null; touch(task);
  addHistory(state, "task.started", `${id} (${task.agent}, wave ${task.wave})`);
  saveState(root, state);
  return task;
}

export function submitTask(root, state, id, evidence) {
  requireStage(state, 3, "Task submission");
  const task = findTask(state, id);
  if (task.status !== "in_progress") fail(`Task ${id} must be in_progress to submit (currently ${task.status}).`);
  if (!evidence || String(evidence).trim().length < 4) fail("Task submission requires --evidence \"<tests run and results>\".");
  task.status = "review"; task.evidence = String(evidence).trim(); touch(task);
  addHistory(state, "task.submitted", `${id}: ${task.evidence}`);
  saveState(root, state);
  return task;
}

export function approveTask(root, state, id, note) {
  requireStage(state, 3, "Task approval");
  const task = findTask(state, id);
  if (task.status !== "review") fail(`Task ${id} must be in review to approve (currently ${task.status}).`);
  if (!note || String(note).trim().length < 3) fail("Task approval requires --note \"<review result>\".");
  task.status = "done"; task.reviewerNote = String(note).trim(); task.completedAt = nowIso(); touch(task);
  addHistory(state, "task.approved", `${id}: ${task.reviewerNote}`);
  saveState(root, state);
  return task;
}

export function rejectTask(root, state, id, note) {
  requireStage(state, 3, "Task rejection");
  const task = findTask(state, id);
  if (task.status !== "review") fail(`Task ${id} must be in review to reject (currently ${task.status}).`);
  if (!note || String(note).trim().length < 3) fail("Task rejection requires --note \"<what must change>\".");
  task.status = "in_progress"; task.reviewRounds += 1; task.reviewerNote = `REJECTED: ${String(note).trim()}`; touch(task);
  addHistory(state, "task.rejected", `${id} round ${task.reviewRounds}: ${note}`);
  saveState(root, state);
  return task;
}

export function blockTask(root, state, id, note) {
  requireStage(state, 3, "Task block");
  const task = findTask(state, id);
  if (task.status === "done") fail(`Task ${id} is already done.`);
  if (!note || String(note).trim().length < 3) fail("Blocking a task requires --note \"<blocker>\".");
  task.status = "blocked"; task.blockNote = String(note).trim(); touch(task);
  addHistory(state, "task.blocked", `${id}: ${note}`);
  saveState(root, state);
  return task;
}
