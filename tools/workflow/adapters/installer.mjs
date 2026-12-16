import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fail, ensureDir, writeJson } from "../lib/utils.mjs";
import { ADAPTERS, ADAPTER_IDS, getAdapter } from "./registry.mjs";
import { loadCanonical, resolveCanonicalRoot } from "./canonical.mjs";
import { extractManagedBlock, normalizeInner, upsertManagedBlock } from "./markers.mjs";
import { byPath } from "./format.mjs";

export const MANIFEST_REL = ".workflow/adapters.json";
const MANIFEST_SCHEMA = 1;

const sha256 = (text) => crypto.createHash("sha256").update(text, "utf8").digest("hex");
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function manifestFile(root) { return path.join(root, MANIFEST_REL); }

export function loadManifest(root) {
  const file = manifestFile(root);
  if (!fs.existsSync(file)) return { schemaVersion: MANIFEST_SCHEMA, adapters: [], files: {} };
  let data;
  try { data = JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (e) { fail(`Invalid ${MANIFEST_REL}: ${e.message}`); }
  if (!isPlainObject(data) || data.schemaVersion !== MANIFEST_SCHEMA) fail(`Unsupported ${MANIFEST_REL} format (expected schemaVersion ${MANIFEST_SCHEMA}).`);
  const adapters = Array.isArray(data.adapters) ? [...new Set(data.adapters)].sort() : [];
  const files = isPlainObject(data.files) ? data.files : {};
  return { schemaVersion: MANIFEST_SCHEMA, adapters, files };
}

function serializableManifest(manifest) {
  const adapters = [...new Set(manifest.adapters)].sort();
  const files = {};
  for (const p of Object.keys(manifest.files).sort()) {
    const e = manifest.files[p];
    const entry = { kind: e.kind };
    if (e.block) entry.block = e.block;
    entry.adapters = [...new Set(e.adapters ?? [])].sort();
    if (e.sha256) entry.sha256 = e.sha256;
    files[p] = entry;
  }
  return { schemaVersion: MANIFEST_SCHEMA, adapters, files };
}

function writeManifestIfChanged(root, manifest) {
  const next = JSON.stringify(serializableManifest(manifest), null, 2) + "\n";
  let prev = null;
  try { prev = fs.readFileSync(manifestFile(root), "utf8"); } catch { /* first write */ }
  if (prev === next) return false;
  writeJson(manifestFile(root), serializableManifest(manifest));
  return true;
}

export function resolveAdapterIds(input) {
  const raw = Array.isArray(input) ? input : input ? [input] : [];
  const ids = [];
  for (const item of raw) {
    if (item === "all") {
      for (const adapterId of ADAPTER_IDS) if (!ids.includes(adapterId)) ids.push(adapterId);
      continue;
    }
    if (!getAdapter(item)) fail(`Unknown adapter "${item}". Valid adapters: ${ADAPTER_IDS.join(", ")} (or "all").`);
    if (!ids.includes(item)) ids.push(item);
  }
  return ids.sort();
}

function loadCanonicalFor(root, opts = {}) {
  const canonicalRoot = opts.canonicalRoot ?? resolveCanonicalRoot(root, opts.kitRoot ?? null);
  return loadCanonical(canonicalRoot);
}

export function listAdapters(root) {
  const manifest = loadManifest(root);
  return ADAPTERS.map((adapter) => ({
    id: adapter.id,
    displayName: adapter.displayName,
    description: adapter.description,
    installed: manifest.adapters.includes(adapter.id),
    capabilities: adapter.capabilities,
  }));
}

export function detectAdapters(root) {
  const manifest = loadManifest(root);
  let entries = [];
  try { entries = fs.readdirSync(root, { withFileTypes: true }).map((e) => e.name).sort(); } catch { /* missing root */ }
  const detected = ADAPTERS.filter((adapter) => {
    try { return adapter.detect(entries) === true; } catch { return false; }
  }).map((adapter) => adapter.id);
  return { detected, installed: [...manifest.adapters].sort() };
}

/** Render and combine outputs from several adapters, rejecting conflicting shared paths. */
export function renderCombined(canonical, adapterIds) {
  const map = new Map();
  for (const adapterId of [...adapterIds].sort()) {
    const adapter = getAdapter(adapterId);
    if (!adapter) fail(`Unknown adapter "${adapterId}".`);
    const outputs = adapter.render(canonical);
    if (!Array.isArray(outputs)) fail(`Adapter "${adapterId}" render() must return an array.`);
    const seen = new Set();
    for (const o of outputs) {
      if (!o || typeof o.path !== "string" || typeof o.content !== "string" || !["generated", "managed-block", "json-merge"].includes(o.kind)) {
        fail(`Adapter "${adapterId}" returned an invalid output entry.`);
      }
      const rel = o.path.replace(/\\/g, "/");
      if (rel.startsWith("/") || rel.split("/").includes("..") || /^[A-Za-z]:/.test(rel)) {
        fail(`Adapter "${adapterId}" returned an unsafe output path "${o.path}".`);
      }
      if (seen.has(rel)) fail(`Adapter "${adapterId}" rendered duplicate path "${rel}".`);
      seen.add(rel);
      if (o.kind === "managed-block" && (typeof o.block !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(o.block))) {
        fail(`Adapter "${adapterId}" managed-block output "${rel}" needs a valid block name.`);
      }
      if (o.kind === "json-merge") {
        try { JSON.parse(o.content); } catch { fail(`Adapter "${adapterId}" rendered invalid JSON for "${rel}".`); }
      }
      const content = o.kind === "managed-block" ? normalizeInner(o.content) : o.content;
      const prev = map.get(rel);
      if (prev) {
        if (prev.kind !== o.kind || prev.block !== o.block || prev.content !== content) {
          fail(`Adapters "${prev.adapters.join(", ")}" and "${adapterId}" render conflicting content for "${rel}".`);
        }
        if (!prev.adapters.includes(adapterId)) prev.adapters.push(adapterId);
      } else {
        map.set(rel, { path: rel, kind: o.kind, block: o.block, content, adapters: [adapterId] });
      }
    }
  }
  for (const payload of map.values()) payload.adapters.sort();
  return map;
}

function deepMerge(base, overlay) {
  if (!isPlainObject(base) || !isPlainObject(overlay)) return overlay;
  const out = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    out[key] = isPlainObject(value) && isPlainObject(out[key]) ? deepMerge(out[key], value) : value;
  }
  return out;
}

function deepDiff(actual, expected, prefix = "") {
  const diffs = [];
  for (const [key, expectedVal] of Object.entries(expected)) {
    const keyPath = prefix ? `${prefix}.${key}` : key;
    if (isPlainObject(expectedVal)) {
      if (!isPlainObject(actual) || !isPlainObject(actual[key])) diffs.push(keyPath);
      else diffs.push(...deepDiff(actual[key], expectedVal, keyPath));
    } else if (!isPlainObject(actual) || JSON.stringify(actual[key]) !== JSON.stringify(expectedVal)) {
      diffs.push(keyPath);
    }
  }
  return diffs;
}

function planApply(root, canonical, manifest, installedIds, targetIds, { force = false } = {}) {
  const allPayloads = renderCombined(canonical, installedIds);
  const targetSet = new Set(targetIds);
  const selected = [...allPayloads.values()].filter((p) => p.adapters.some((a) => targetSet.has(a))).sort(byPath);

  const collisions = [];
  for (const p of selected) {
    if (p.kind !== "generated") continue;
    const abs = path.join(root, p.path);
    const owned = manifest.files[p.path]?.kind === "generated";
    if (fs.existsSync(abs) && !owned) collisions.push(p.path);
  }
  if (collisions.length && !force) {
    fail(`Refusing to overwrite unmanaged file(s): ${collisions.join(", ")}. Re-run with --force to overwrite them.`);
  }

  const writes = [];
  const unchanged = [];
  for (const p of selected) {
    const abs = path.join(root, p.path);
    if (p.kind === "generated") {
      const prev = fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
      if (prev === p.content) { unchanged.push(p.path); continue; }
      writes.push({ path: p.path, content: p.content, existed: prev !== null });
    } else if (p.kind === "managed-block") {
      const prev = fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
      const result = upsertManagedBlock(prev, p.block, p.content);
      if (prev !== null && result.text === prev) { unchanged.push(p.path); continue; }
      writes.push({ path: p.path, content: result.text, existed: prev !== null });
    } else if (p.kind === "json-merge") {
      const overlay = JSON.parse(p.content);
      const prev = fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
      if (prev === null) {
        writes.push({ path: p.path, content: JSON.stringify(overlay, null, 2) + "\n", existed: false });
        continue;
      }
      let current = null;
      let mergeable = true;
      try { current = JSON.parse(prev); } catch { mergeable = false; }
      if (!mergeable || !isPlainObject(current)) {
        if (!force) fail(`Cannot merge ${p.path}: existing file must be a valid JSON object. Fix it or re-run with --force to replace it.`);
        writes.push({ path: p.path, content: JSON.stringify(overlay, null, 2) + "\n", existed: true });
        continue;
      }
      const text = JSON.stringify(deepMerge(current, overlay), null, 2) + "\n";
      if (text === prev) { unchanged.push(p.path); continue; }
      writes.push({ path: p.path, content: text, existed: true });
    }
  }

  const nextFiles = {};
  for (const p of [...allPayloads.values()].sort(byPath)) {
    const entry = { kind: p.kind, adapters: [...p.adapters].sort(), sha256: sha256(p.content) };
    if (p.kind === "managed-block") entry.block = p.block;
    nextFiles[p.path] = entry;
  }

  const removals = [];
  for (const p of Object.keys(manifest.files).sort()) {
    if (nextFiles[p]) continue;
    const prev = manifest.files[p];
    if (prev?.kind !== "generated") continue;
    const owners = Array.isArray(prev.adapters) ? prev.adapters : [];
    if (!owners.every((a) => targetSet.has(a))) continue;
    const abs = path.join(root, p);
    if (fs.existsSync(abs)) removals.push(p);
  }

  return { writes, unchanged, removals, nextFiles, allPayloads };
}

function executeApply(root, { installedIds, targetIds, plan, manifest, mode }) {
  ensureDir(path.join(root, ".workflow"));
  const written = [];
  let created = 0;
  let updated = 0;
  for (const w of plan.writes.sort(byPath)) {
    const abs = path.join(root, w.path);
    ensureDir(path.dirname(abs));
    fs.writeFileSync(abs, w.content, "utf8");
    written.push(w.path);
    if (w.existed) updated += 1; else created += 1;
  }
  for (const rel of plan.removals) {
    try { fs.unlinkSync(path.join(root, rel)); } catch { /* already gone */ }
  }
  const manifestUpdated = writeManifestIfChanged(root, {
    schemaVersion: MANIFEST_SCHEMA,
    adapters: installedIds,
    files: plan.nextFiles,
  });
  return {
    mode,
    installed: [...installedIds].sort(),
    target: [...targetIds].sort(),
    written,
    created,
    updated,
    unchanged: plan.unchanged.length,
    removed: plan.removals,
    totalFiles: plan.allPayloads.size,
    manifestUpdated,
    manifestPath: MANIFEST_REL,
  };
}

export function installAdapters(root, { adapters = [], force = false, kitRoot = null, canonicalRoot = null } = {}) {
  const requested = resolveAdapterIds(adapters);
  if (!requested.length) fail(`Specify at least one adapter to install: ${ADAPTER_IDS.join(", ")} (or "all").`);
  const manifest = loadManifest(root);
  const installedIds = [...new Set([...manifest.adapters, ...requested])].sort();
  const canonical = loadCanonicalFor(root, { kitRoot, canonicalRoot });
  const plan = planApply(root, canonical, manifest, installedIds, requested, { force });
  return executeApply(root, { installedIds, targetIds: requested, plan, manifest, mode: "install" });
}

export function syncAdapters(root, { adapters = [], force = false, kitRoot = null, canonicalRoot = null } = {}) {
  const manifest = loadManifest(root);
  if (!manifest.adapters.length) fail("No adapters are installed. Run `wf adapter install <id|all>` first.");
  let targetIds;
  if (adapters && adapters.length) {
    targetIds = resolveAdapterIds(adapters);
    for (const adapterId of targetIds) {
      if (!manifest.adapters.includes(adapterId)) fail(`Adapter "${adapterId}" is not installed. Run \`wf adapter install ${adapterId}\` first.`);
    }
  } else targetIds = [...manifest.adapters].sort();
  const canonical = loadCanonicalFor(root, { kitRoot, canonicalRoot });
  const plan = planApply(root, canonical, manifest, manifest.adapters, targetIds, { force });
  return executeApply(root, { installedIds: manifest.adapters, targetIds, plan, manifest, mode: "sync" });
}

export function checkAdapters(root, { kitRoot = null, canonicalRoot = null } = {}) {
  const manifest = loadManifest(root);
  const installed = [...manifest.adapters].sort();
  if (!installed.length) {
    return { ok: true, installed: [], filesChecked: 0, adapters: [], issues: [] };
  }
  const canonical = loadCanonicalFor(root, { kitRoot, canonicalRoot });
  const issues = [];
  const adapterResults = [];
  for (const adapterId of installed) {
    const adapter = getAdapter(adapterId);
    if (!adapter) {
      issues.push({ adapter: adapterId, path: MANIFEST_REL, problem: "invalid", detail: `unknown adapter "${adapterId}" is recorded in the manifest` });
      adapterResults.push({ id: adapterId, status: "drift", filesChecked: 0 });
      continue;
    }
    const outputs = [...adapter.render(canonical)].sort(byPath);
    let adapterIssues = 0;
    for (const out of outputs) {
      const rel = out.path.replace(/\\/g, "/");
      const abs = path.join(root, rel);
      const push = (problem, detail) => { issues.push({ adapter: adapterId, path: rel, problem, detail }); adapterIssues += 1; };
      const expectedContent = out.kind === "managed-block" ? normalizeInner(out.content) : out.content;
      let diskOk = true;
      if (!fs.existsSync(abs)) {
        push("missing", "file does not exist"); diskOk = false;
      } else if (out.kind === "generated") {
        const actual = fs.readFileSync(abs, "utf8");
        if (actual !== expectedContent) { push("drift", "content differs from generated output"); diskOk = false; }
      } else if (out.kind === "managed-block") {
        const actual = fs.readFileSync(abs, "utf8");
        try {
          const inner = extractManagedBlock(actual, out.block);
          if (inner === null) { push("drift", `managed block "${out.block}" is missing`); diskOk = false; }
          else if (inner !== expectedContent) { push("drift", `managed block "${out.block}" content differs`); diskOk = false; }
        } catch (e) { push("invalid", e.message); diskOk = false; }
      } else if (out.kind === "json-merge") {
        let parsed = null;
        let invalid = null;
        try { parsed = JSON.parse(fs.readFileSync(abs, "utf8")); } catch (e) { invalid = `invalid JSON: ${e.message}`; }
        if (invalid) { push("invalid", invalid); diskOk = false; }
        else if (!isPlainObject(parsed)) { push("invalid", "top-level JSON value must be an object"); diskOk = false; }
        else {
          const diffs = deepDiff(parsed, JSON.parse(expectedContent));
          if (diffs.length) { push("drift", `managed keys differ: ${diffs.join(", ")}`); diskOk = false; }
        }
      }
      if (diskOk) {
        const owned = manifest.files[rel];
        const ownedOk = owned && owned.kind === out.kind && (out.kind !== "managed-block" || owned.block === out.block) && Array.isArray(owned.adapters) && owned.adapters.includes(adapterId);
        if (!ownedOk) push("unowned", `manifest does not record ownership by adapter "${adapterId}"`);
      }
    }
    adapterResults.push({ id: adapterId, status: adapterIssues ? "drift" : "ok", filesChecked: outputs.length });
  }
  return {
    ok: issues.length === 0,
    installed,
    filesChecked: adapterResults.reduce((sum, a) => sum + a.filesChecked, 0),
    adapters: adapterResults,
    issues,
  };
}
