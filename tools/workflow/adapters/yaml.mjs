import { WorkflowError } from "../lib/utils.mjs";

/** Split markdown frontmatter into parsed fields, raw YAML and body. */
export function splitFrontmatter(text, label = "markdown file") {
  const norm = String(text).replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const m = norm.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) throw new WorkflowError(`${label}: missing YAML frontmatter (file must start with ---).`);
  return { raw: m[1], fields: parseYamlSubset(m[1], label), body: norm.slice(m[0].length) };
}

/** Parse the simple YAML subset used by Orchestrix frontmatter (maps, lists, scalars). */
export function parseYamlSubset(text, label = "YAML") {
  const lines = [];
  String(text).replace(/\r\n/g, "\n").split("\n").forEach((raw) => {
    if (!raw.trim() || raw.trim().startsWith("#")) return;
    const indent = raw.match(/^ */)[0].length;
    if (raw.slice(0, indent).includes("\t")) throw new WorkflowError(`${label}: tabs are not supported in YAML indentation.`);
    lines.push({ indent, content: raw.slice(indent).trimEnd() });
  });
  if (!lines.length) return {};
  const ctx = { lines, i: 0 };
  const value = parseNode(ctx, lines[0].indent);
  if (ctx.i < lines.length) throw new WorkflowError(`${label}: unexpected content "${lines[ctx.i].content}".`);
  return value;
}

function isSeq(content) { return content === "-" || content.startsWith("- "); }

function splitKey(content) {
  const m = content.match(/^([A-Za-z_][\w-]*):(?:\s+(.*))?$/);
  if (!m) return null;
  return { key: m[1], val: (m[2] ?? "").trim() };
}

function parseScalar(val, label = "YAML") {
  const s = val.trim();
  if (s === "") return "";
  if (s.startsWith("[")) {
    try { return JSON.parse(s); } catch { throw new WorkflowError(`${label}: invalid inline list ${s}`); }
  }
  if (s.startsWith("{")) {
    try { return JSON.parse(s); } catch { throw new WorkflowError(`${label}: invalid inline map ${s}`); }
  }
  if (s.startsWith('"')) {
    try { return JSON.parse(s); } catch { throw new WorkflowError(`${label}: invalid double-quoted string ${s}`); }
  }
  if (s.startsWith("'")) {
    if (!s.endsWith("'") || s.length < 2) throw new WorkflowError(`${label}: invalid single-quoted string ${s}`);
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (s === "true") return true;
  if (s === "false") return false;
  if (s === "null" || s === "~") return null;
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s);
  return s;
}

function parseNode(ctx, indent) {
  return isSeq(ctx.lines[ctx.i].content) ? parseSeq(ctx, indent) : parseMap(ctx, indent, {});
}

function parseMap(ctx, indent, target) {
  while (ctx.i < ctx.lines.length) {
    const line = ctx.lines[ctx.i];
    if (line.indent < indent) break;
    if (line.indent > indent) throw new WorkflowError(`YAML: unexpected indentation near "${line.content}".`);
    if (isSeq(line.content)) break;
    const kv = splitKey(line.content);
    if (!kv) throw new WorkflowError(`YAML: invalid line "${line.content}".`);
    ctx.i += 1;
    if (kv.val === "") {
      if (ctx.i < ctx.lines.length && ctx.lines[ctx.i].indent > indent) target[kv.key] = parseNode(ctx, ctx.lines[ctx.i].indent);
      else target[kv.key] = null;
    } else target[kv.key] = parseScalar(kv.val);
  }
  return target;
}

function parseSeq(ctx, indent) {
  const arr = [];
  while (ctx.i < ctx.lines.length) {
    const line = ctx.lines[ctx.i];
    if (line.indent < indent) break;
    if (line.indent > indent) throw new WorkflowError(`YAML: unexpected indentation near "${line.content}".`);
    if (!isSeq(line.content)) break;
    const rest = line.content === "-" ? "" : line.content.slice(2).trim();
    ctx.i += 1;
    if (rest === "") {
      arr.push(ctx.i < ctx.lines.length && ctx.lines[ctx.i].indent > indent ? parseNode(ctx, ctx.lines[ctx.i].indent) : null);
      continue;
    }
    const kv = splitKey(rest);
    if (kv) {
      const obj = {};
      if (kv.val === "") {
        obj[kv.key] = ctx.i < ctx.lines.length && ctx.lines[ctx.i].indent > indent ? parseNode(ctx, ctx.lines[ctx.i].indent) : null;
      } else obj[kv.key] = parseScalar(kv.val);
      if (ctx.i < ctx.lines.length && ctx.lines[ctx.i].indent > indent) parseMap(ctx, ctx.lines[ctx.i].indent, obj);
      arr.push(obj);
    } else arr.push(parseScalar(rest));
  }
  return arr;
}

function plainSafe(s) {
  if (s === "" || s.trim() !== s) return false;
  if (/[\n\r\t]/.test(s)) return false;
  if (/^[-?:,[\]{}#&*!|>'"%@`]/.test(s)) return false;
  if (s.includes(": ") || s.includes(" #")) return false;
  if (/[*?]/.test(s)) return false;
  if (/^(?:true|false|null|~|yes|no|on|off)$/i.test(s)) return false;
  return true;
}

function formatScalar(v) {
  if (v === null) return "null";
  if (typeof v === "boolean" || typeof v === "number") return String(v);
  if (typeof v === "string") return plainSafe(v) ? v : JSON.stringify(v);
  throw new WorkflowError("Cannot serialize non-scalar YAML value.");
}

function isPlainObject(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
function isPrimitive(v) { return v === null || ["string", "number", "boolean"].includes(typeof v); }
function inlineScalarArray(arr) {
  return `[${arr.map((v) => (typeof v === "string" ? JSON.stringify(v) : formatScalar(v))).join(", ")}]`;
}

function emitKeyValue(pad, key, value, lines, opts) {
  if (Array.isArray(value)) {
    if (!value.length) { lines.push(`${pad}${key}: []`); return; }
    if (value.every(isPrimitive) && opts.inlineArrays) { lines.push(`${pad}${key}: ${inlineScalarArray(value)}`); return; }
    lines.push(`${pad}${key}:`);
    emitSequence(value, pad.length + 2, lines, opts);
    return;
  }
  if (isPlainObject(value)) {
    lines.push(`${pad}${key}:`);
    emitMap(value, pad.length + 2, lines, opts);
    return;
  }
  lines.push(`${pad}${key}: ${formatScalar(value)}`);
}

function emitSequence(arr, indent, lines, opts) {
  const pad = " ".repeat(indent);
  for (const item of arr) {
    if (isPlainObject(item)) {
      const entries = Object.entries(item);
      if (!entries.length) { lines.push(`${pad}- {}`); continue; }
      const [firstKey, firstVal] = entries[0];
      if (isPrimitive(firstVal)) lines.push(`${pad}- ${firstKey}: ${formatScalar(firstVal)}`);
      else if (Array.isArray(firstVal) && firstVal.every(isPrimitive) && opts.inlineArrays) lines.push(`${pad}- ${firstKey}: ${inlineScalarArray(firstVal)}`);
      else {
        lines.push(`${pad}-`);
        emitKeyValue(" ".repeat(indent + 4), firstKey, firstVal, lines, opts);
      }
      for (const [k, v] of entries.slice(1)) emitKeyValue(" ".repeat(indent + 2), k, v, lines, opts);
    } else if (Array.isArray(item)) {
      lines.push(`${pad}- ${inlineScalarArray(item)}`);
    } else {
      lines.push(`${pad}- ${formatScalar(item)}`);
    }
  }
}

function emitMap(obj, indent, lines, opts) {
  const pad = " ".repeat(indent);
  for (const [key, value] of Object.entries(obj)) emitKeyValue(pad, key, value, lines, opts);
}

/** Serialize a map/list/scalar tree to block-style YAML accepted by OpenCode, Claude, Cursor and Gemini. */
export function stringifyYaml(obj, { inlineArrays = true } = {}) {
  if (!isPlainObject(obj)) throw new WorkflowError("stringifyYaml expects an object.");
  const lines = [];
  emitMap(obj, 0, lines, { inlineArrays });
  return lines.join("\n") + "\n";
}
