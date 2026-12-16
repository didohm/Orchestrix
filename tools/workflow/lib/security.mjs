import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { TREE_EXCLUDED, SCAN_REL } from "./constants.mjs";
import { SECRET_RULES, CONFIG_RULES, isPlaceholderValue, shouldSkipFile } from "./patterns.mjs";
import { saveState, addHistory } from "./state.mjs";
import { writeJson, nowIso, fail, ensureDir } from "./utils.mjs";

const IGNORE_DIRS = new Set(TREE_EXCLUDED);
const ENV_LIKE = /^\.env(?:\..+)?$/i;
const ENV_TEMPLATE = /^\.env\.(?:example|sample|template|dist)$/i;
const sha1 = (s) => crypto.createHash("sha1").update(s).digest("hex");

function listFiles(root) {
  const out = [];
  (function walk(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      if (ent.isDirectory()) { if (!IGNORE_DIRS.has(ent.name)) walk(path.join(dir, ent.name)); continue; }
      if (!ent.isFile()) continue;
      if (ent.name === ".DS_Store" || ent.name === "Thumbs.db") continue;
      const abs = path.join(dir, ent.name);
      out.push({ abs, rel: path.relative(root, abs).replace(/\\/g, "/") });
    }
  })(root);
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

function globRegex(pattern) {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\?/g, ".").replace(/\u0000/g, ".*");
  return new RegExp("^" + escaped + "$");
}

function ignoredByGitignore(rel, text) {
  const base = rel.split("/").pop();
  for (let line of text.split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith("#") || line.startsWith("!")) continue;
    const anchored = line.startsWith("/");
    if (anchored) line = line.slice(1);
    if (line.endsWith("/")) line += "**";
    let re;
    try { re = globRegex(line); } catch { continue; }
    if (anchored || line.includes("/")) { if (re.test(rel)) return true; }
    else if (re.test(base)) return true;
  }
  return false;
}

function isTracked(root, rel) {
  if (!fs.existsSync(path.join(root, ".git"))) return false;
  const res = spawnSync("git", ["ls-files", "--error-unmatch", "--", rel], { cwd: root, encoding: "utf8" });
  return res.status === 0;
}

function makeHit(rule, rel, line, matchText) {
  const fingerprint = sha1(`${rule.id}|${rel}|${sha1(matchText)}`).slice(0, 16);
  return { id: `SCAN-${fingerprint.slice(0, 8)}`, fingerprint, rule: rule.id, severity: rule.severity, category: rule.category, file: rel, line, preview: rule.preview };
}

/** Scan a project without emitting any matched secret value. */
export function scanProject(root) {
  const files = listFiles(root);
  const gitignore = (() => { try { return fs.readFileSync(path.join(root, ".gitignore"), "utf8"); } catch { return ""; } })();
  const hits = [];
  let filesScanned = 0;
  const envRule = SECRET_RULES.find((r) => r.envLine);
  for (const { abs, rel } of files) {
    const base = path.basename(rel);
    if (ENV_LIKE.test(base) && !ENV_TEMPLATE.test(base)) {
      const tracked = isTracked(root, rel);
      const ignored = ignoredByGitignore(rel, gitignore);
      if (tracked) hits.push({ ...makeHit({ id: "env-file-tracked", severity: "critical", category: "secret", preview: "Secret-bearing env file is tracked by git" }, rel, 0, base), rule: "env-file-tracked" });
      if (!ignored && !tracked) hits.push(makeHit({ id: "env-file-not-ignored", severity: "high", category: "config", preview: "Secret-bearing env file is not gitignored" }, rel, 0, base));
      continue; // Never read real .env file contents during the audit.
    }
    let buf;
    try { buf = fs.readFileSync(abs); } catch { continue; }
    if (shouldSkipFile(rel, buf, new Set())) continue;
    filesScanned += 1;
    const lines = buf.toString("utf8").split(/\r?\n/);
    for (let ln = 0; ln < lines.length; ln += 1) {
      const line = lines[ln].slice(0, 4000);
      if (!line.trim()) continue;
      for (const rule of [...SECRET_RULES, ...CONFIG_RULES]) {
        if (rule.envLine) {
          const m = line.match(rule.re);
          if (!m) continue;
          const raw = m[1].replace(/\s+#.*$/, "").trim();
          if (isPlaceholderValue(raw)) continue;
          hits.push(makeHit(rule, rel, ln + 1, m[0]));
          continue;
        }
        const flags = rule.re.flags.includes("g") ? rule.re.flags : rule.re.flags + "g";
        const re = new RegExp(rule.re.source, flags);
        let count = 0;
        for (const m of line.matchAll(re)) {
          if (rule.generic && isPlaceholderValue(m[1] ?? "")) continue;
          hits.push(makeHit(rule, rel, ln + 1, m[0]));
          if ((count += 1) >= 10) break;
        }
      }
    }
  }
  hits.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  const bySeverity = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const h of hits) bySeverity[h.severity] += 1;
  return { scannedAt: nowIso(), filesScanned, hits, counts: { total: hits.length, ...bySeverity } };
}

export function unresolvedScanHits(state, hits) {
  return hits.filter((h) => state.security.triaged?.[h.fingerprint]?.status !== "false-positive");
}

export function runSecurityScan(root, state) {
  const scan = scanProject(root);
  const record = { id: `scan-${Date.now().toString(36)}`, stage: state.currentStage, ...scan };
  state.security.scan = record;
  addHistory(state, "security.scan", `${record.filesScanned} files scanned; ${record.hits.length} hit(s)`);
  saveState(root, state);
  writeJson(path.join(root, SCAN_REL), record);
  return record;
}

export function triageScanHit(root, state, id, { note, status = "false-positive" } = {}) {
  if (state.currentStage !== 5) fail(`Security scan triage is only allowed in Stage 5 (current: ${state.currentStage}).`);
  if (status !== "false-positive") fail("Only false-positive triage is supported for scan hits; fix real findings and rescan.");
  if (!note || String(note).trim().length < 4) fail("Triaging a scan hit requires --note \"<why this is a false positive>\".");
  const hit = state.security.scan?.hits?.find((h) => h.id === id);
  if (!hit) fail(`Unknown scan hit "${id}". Run \`wf security scan\` and use an id from the latest scan.`);
  state.security.triaged[hit.fingerprint] = { id: hit.id, fingerprint: hit.fingerprint, rule: hit.rule, file: hit.file, line: hit.line, status: "false-positive", note: String(note).trim(), triagedAt: nowIso(), stage: state.currentStage };
  addHistory(state, "security.triaged", `${hit.id} ${hit.file}:${hit.line} marked false positive: ${note}`);
  saveState(root, state);
  return state.security.triaged[hit.fingerprint];
}

export function formatHit(hit) {
  return `${hit.id} [${hit.severity}] ${hit.rule} at ${hit.file}${hit.line ? ":" + hit.line : ""} — ${hit.preview}`;
}

export function ensureScanDir(root) { ensureDir(path.join(root, ".workflow")); }
