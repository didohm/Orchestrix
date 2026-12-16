import fs from "node:fs";
import path from "node:path";

export class WorkflowError extends Error {}
export const fail = (message) => { throw new WorkflowError(message); };
export const nowIso = () => new Date().toISOString();
export const norm = (p) => p.replace(/\\/g, "/");

export function parseArgs(argv) {
  const pos = [];
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--") { pos.push(...argv.slice(i + 1)); break; }
    if (a.startsWith("--") && a.length > 2) {
      const eq = a.indexOf("=");
      if (eq > 0) { opts[a.slice(2, eq)] = a.slice(eq + 1); continue; }
      const key = a.slice(2);
      if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) { opts[key] = argv[i + 1]; i += 1; }
      else opts[key] = true;
    } else pos.push(a);
  }
  return { pos, opts };
}

export function need(value, message) {
  if (value === undefined || value === null || String(value).trim() === "") fail(message);
  return typeof value === "string" ? value.trim() : value;
}

export function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }

export function readJson(file, label = file) {
  let raw;
  try { raw = fs.readFileSync(file, "utf8"); }
  catch { fail(`Cannot read ${label}.`); }
  try { return JSON.parse(raw); }
  catch (e) { fail(`Invalid JSON in ${label}: ${e.message}`); }
}

export function writeJson(file, value) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, file);
}

export function writeText(file, text) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, text, "utf8");
}

export function readTextIfExists(file) {
  try { return fs.readFileSync(file, "utf8"); } catch { return null; }
}

export function escapeRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
export function mentions(text, id) {
  return new RegExp("(^|[^A-Za-z0-9_-])" + escapeRegex(id) + "([^A-Za-z0-9_-]|$)").test(text);
}
export function truncate(text, max = 3000) {
  const s = String(text ?? "");
  return s.length <= max ? s : s.slice(-max);
}
export function naturalCompare(a, b) {
  return String(a).localeCompare(String(b), "en", { numeric: true, sensitivity: "base" });
}
export function parsePositiveInt(value, label) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) fail(`${label} must be a positive integer.`);
  return n;
}
