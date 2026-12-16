import fs from "node:fs";
import path from "node:path";
import { TREE_EXCLUDED } from "./constants.mjs";
import { ARTIFACTS } from "./artifacts.mjs";
import { ensureDir, nowIso } from "./utils.mjs";

const IGNORED_FILES = new Set([".DS_Store", "Thumbs.db"]);
const IGNORED_DIRS = new Set(TREE_EXCLUDED);

function walk(root, dir, prefix, depth, maxDepth, lines, stats) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  entries = entries.filter((e) => !IGNORED_FILES.has(e.name) && !(e.isDirectory() && IGNORED_DIRS.has(e.name)));
  entries.sort((a, b) => (Number(b.isDirectory()) - Number(a.isDirectory())) || a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  entries.forEach((entry, i) => {
    const last = i === entries.length - 1;
    const connector = last ? "└── " : "├── ";
    const isDir = entry.isDirectory();
    const abs = path.join(dir, entry.name);
    if (isDir) stats.directories += 1; else stats.files += 1;
    lines.push(`${prefix}${connector}${entry.name}${isDir ? "/" : ""}`);
    if (isDir) {
      if (depth >= maxDepth) { lines.push(`${prefix}${last ? "    " : "│   "}└── …`); return; }
      walk(root, abs, prefix + (last ? "    " : "│   "), depth + 1, maxDepth, lines, stats);
    }
  });
}

export function buildTreeText(root, { projectName = "Project", maxDepth = 20 } = {}) {
  const lines = [".", ];
  const stats = { files: 0, directories: 0 };
  walk(root, root, "", 1, maxDepth, lines, stats);
  const body = lines.join("\n");
  const generatedAt = nowIso();
  const md = [
    "<!-- generated-by: wf tree -->",
    `# Project Tree — ${projectName}`,
    "",
    `Generated at: ${generatedAt}`,
    "",
    `Summary: ${stats.directories} directories, ${stats.files} files.`,
    `Excluded (generated/dependency/VCS folders): ${TREE_EXCLUDED.join(", ")}.`,
    "",
    "```text",
    body,
    "```",
    "",
  ].join("\n");
  return { text: body, markdown: md, stats, generatedAt };
}

export function writeTreeReport(root, projectName, options = {}) {
  const rel = ARTIFACTS.projectTree.path;
  const file = path.join(root, rel);
  ensureDir(path.dirname(file));
  if (!fs.existsSync(file)) fs.writeFileSync(file, ARTIFACTS.projectTree.marker + "\n", "utf8");
  const built = buildTreeText(root, { projectName, ...options });
  fs.writeFileSync(file, built.markdown, "utf8");
  return { ...built, path: rel };
}
