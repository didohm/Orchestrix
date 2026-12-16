import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { VERIFY_KINDS } from "./constants.mjs";
import { addHistory, saveState, workflowDir } from "./state.mjs";
import { ensureDir, fail, nowIso, truncate } from "./utils.mjs";

export function nextVerificationId(state) {
  let max = 0;
  for (const v of state.verifications) {
    const m = String(v.id).match(/^V-(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `V-${String(max + 1).padStart(3, "0")}`;
}

/** Executes a real verification command, records its true exit status, and stores the full log. */
export function runVerification(root, state, kind, command, { timeout = 600_000 } = {}) {
  if (!VERIFY_KINDS.includes(kind)) fail(`Unknown verification kind "${kind}". Use one of: ${VERIFY_KINDS.join(", ")}.`);
  if (!command || !String(command).trim()) fail("A verification command is required.");
  const id = nextVerificationId(state);
  const startedAt = nowIso();
  const t0 = Date.now();
  const res = spawnSync(String(command), { cwd: root, shell: true, encoding: "utf8", timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  const durationMs = Date.now() - t0;
  const stdout = res.stdout ?? "";
  const stderr = res.stderr ?? "";
  const timedOut = res.error?.code === "ETIMEDOUT";
  const exitCode = timedOut ? 124 : (typeof res.status === "number" ? res.status : 1);
  const passed = exitCode === 0 && !res.error;
  const logsDir = path.join(workflowDir(root), "logs");
  ensureDir(logsDir);
  const logRel = `.workflow/logs/${id}-stage${state.currentStage}-${kind}.log`;
  const combined = [
    `$ ${command}`, `cwd: ${root}`, `startedAt: ${startedAt}`, `durationMs: ${durationMs}`, `exitCode: ${exitCode}`, "",
    "--- stdout ---", stdout, "", "--- stderr ---", stderr,
    res.error ? `\n--- error ---\n${res.error.message}` : "",
  ].join("\n");
  fs.writeFileSync(path.join(root, logRel), combined, "utf8");
  const record = {
    id, kind, command: String(command), stage: state.currentStage, exitCode, passed, timedOut,
    startedAt, durationMs, log: logRel, outputTail: truncate(`${stdout}\n${stderr}`.trim(), 1800),
  };
  state.verifications.push(record);
  addHistory(state, "verify", `${id} ${kind} exit=${exitCode} (${durationMs}ms): ${command}`);
  saveState(root, state);
  return record;
}

export function stageVerifications(state, stageNumber) {
  return state.verifications.filter((v) => v.stage === stageNumber);
}
