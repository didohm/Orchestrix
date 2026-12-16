/** Minimal TOML emit/parse helpers for Codex custom agents and Gemini CLI commands. */

export function tomlMultilineString(s) {
  const text = String(s);
  const unsafeControl = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text);
  if (!text.includes("'''") && !text.endsWith("'") && !unsafeControl) return `'''\n${text}'''`;
  return JSON.stringify(text);
}

export function tomlValue(value) {
  if (typeof value === "string") return value.includes("\n") ? tomlMultilineString(value) : JSON.stringify(value);
  if (typeof value === "boolean" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return `[${value.map(tomlValue).join(", ")}]`;
  throw new Error(`Unsupported TOML value type: ${typeof value}`);
}

/** Emit a flat TOML document with an optional leading comment block. */
export function emitToml(obj, { comment = "" } = {}) {
  const lines = [];
  if (comment) for (const line of String(comment).split("\n")) lines.push(`# ${line}`);
  for (const [key, value] of Object.entries(obj)) lines.push(`${key} = ${tomlValue(value)}`);
  return lines.join("\n") + "\n";
}

function decodeBasicEscape(text) {
  try { return JSON.parse(`"${text}"`); } catch { throw new Error(`Invalid TOML basic string escape: "${text}"`); }
}

function parseBasicMultiline(src, start) {
  // start points just after the opening """
  let i = start;
  let decoded = "";
  let rawRun = "";
  while (i < src.length) {
    const ch = src[i];
    if (rawRun.length && ch !== '"') { decoded += rawRun; rawRun = ""; }
    if (ch === '"') {
      rawRun += ch;
      if (rawRun.length === 3) {
        let content = decoded;
        if (content.startsWith("\r\n")) content = content.slice(2);
        else if (content.startsWith("\n")) content = content.slice(1);
        return { value: content, next: i + 1 };
      }
      i += 1;
      continue;
    }
    if (rawRun) { decoded += rawRun; rawRun = ""; }
    if (ch === "\\") {
      const next = src[i + 1];
      if (next === "\n") { i += 2; while (src[i] === " " || src[i] === "\t" || src[i] === "\n" || src[i] === "\r") i += 1; continue; }
      if (next === "\r" && src[i + 2] === "\n") { i += 3; while (src[i] === " " || src[i] === "\t" || src[i] === "\n" || src[i] === "\r") i += 1; continue; }
      if (next === "u") { decoded += decodeBasicEscape(src.slice(i + 1, i + 5)); i += 5; continue; }
      if (next === "U") { decoded += String.fromCodePoint(parseInt(src.slice(i + 2, i + 10), 16)); i += 10; continue; }
      const map = { b: "\b", t: "\t", n: "\n", f: "\f", r: "\r", '"': '"', "\\": "\\" };
      if (!(next in map)) throw new Error(`Invalid TOML escape \\${next}`);
      decoded += map[next];
      i += 2;
      continue;
    }
    decoded += ch;
    i += 1;
  }
  throw new Error("Unterminated TOML multi-line basic string.");
}

function parseLiteralMultiline(src, start) {
  const end = src.indexOf("'''", start);
  if (end < 0) throw new Error("Unterminated TOML multi-line literal string.");
  let content = src.slice(start, end);
  if (content.startsWith("\r\n")) content = content.slice(2);
  else if (content.startsWith("\n")) content = content.slice(1);
  return { value: content, next: end + 3 };
}

/** Parse the flat TOML subset emitted by the adapters (basic/literal strings, arrays, booleans, numbers). */
export function parseToml(input) {
  const src = String(input).replace(/^\uFEFF/, "");
  let i = 0;
  const n = src.length;
  const fail = (msg) => { throw new Error(`TOML parse error at offset ${i}: ${msg}`); };
  const skipInlineWs = () => { while (i < n && (src[i] === " " || src[i] === "\t")) i += 1; };
  const skipComment = () => { if (src[i] === "#") { while (i < n && src[i] !== "\n") i += 1; } };
  const skipAll = () => {
    for (;;) {
      while (i < n && /[ \t\r\n]/.test(src[i])) i += 1;
      if (src[i] === "#") { skipComment(); continue; }
      break;
    }
  };
  function parseString() {
    if (src.startsWith("'''", i)) { const r = parseLiteralMultiline(src, i + 3); i = r.next; return r.value; }
    if (src.startsWith('"""', i)) { const r = parseBasicMultiline(src, i + 3); i = r.next; return r.value; }
    if (src[i] === '"') {
      let j = i + 1;
      while (j < n) {
        if (src[j] === "\\") { j += 2; continue; }
        if (src[j] === '"') break;
        if (src[j] === "\n") fail("unterminated basic string");
        j += 1;
      }
      if (j >= n) fail("unterminated basic string");
      const raw = src.slice(i + 1, j);
      i = j + 1;
      try { return JSON.parse(`"${raw}"`); } catch { fail("invalid escape in basic string"); }
    }
    if (src[i] === "'") {
      const end = src.indexOf("'", i + 1);
      if (end < 0) fail("unterminated literal string");
      const value = src.slice(i + 1, end);
      i = end + 1;
      return value;
    }
    return null;
  }
  function parseValue() {
    skipInlineWs();
    if (src.startsWith("'''", i) || src.startsWith('"""', i) || src[i] === '"' || src[i] === "'") return parseString();
    if (src[i] === "[") {
      i += 1;
      const arr = [];
      for (;;) {
        skipAll();
        if (src[i] === "]") { i += 1; return arr; }
        if (i >= n) fail("unterminated array");
        arr.push(parseValue());
        skipAll();
        if (src[i] === ",") { i += 1; continue; }
        if (src[i] === "]") { i += 1; return arr; }
        fail("expected ',' or ']' in array");
      }
    }
    if (src.startsWith("true", i)) { i += 4; return true; }
    if (src.startsWith("false", i)) { i += 5; return false; }
    const num = src.slice(i).match(/^-?\d+(?:\.\d+)?/);
    if (num) { i += num[0].length; return Number(num[0]); }
    fail(`unsupported value starting with "${src.slice(i, i + 12)}"`);
  }
  const out = {};
  for (;;) {
    skipAll();
    if (i >= n) break;
    const keyMatch = src.slice(i).match(/^([A-Za-z0-9_-]+)/);
    if (!keyMatch) fail("expected a bare key");
    const key = keyMatch[1];
    i += key.length;
    skipInlineWs();
    if (src[i] !== "=") fail(`expected '=' after key "${key}"`);
    i += 1;
    const value = parseValue();
    out[key] = value;
    skipInlineWs();
    skipComment();
    if (i < n && src[i] === "\r") i += 1;
    if (i < n && src[i] === "\n") { i += 1; continue; }
    if (i < n) fail(`unexpected trailing content after "${key}"`);
  }
  return out;
}
