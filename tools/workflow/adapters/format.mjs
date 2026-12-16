import { stringifyYaml } from "./yaml.mjs";

export const PLAIN_ARGS_HINT = "the details the user supplied when invoking this command (if any)";

/** Replace canonical {{args}} placeholders with a platform-specific argument reference. */
export function fillArgs(body, replacement) {
  return String(body).replace(/\{\{args\}\}/g, replacement);
}

export function cleanBody(body) {
  const s = String(body).replace(/\r\n/g, "\n").replace(/^\n+/, "");
  return s.endsWith("\n") ? s : s + "\n";
}

export const byPath = (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
export function sortOutputs(list) { return list.sort(byPath); }

/** Emit a markdown file with YAML frontmatter, followed by the generated marker and body. */
export function renderMarkdownWithFrontmatter(fields, body, marker) {
  const fm = `---\n${stringifyYaml(fields)}---\n`;
  const b = String(body).replace(/\r\n/g, "\n");
  return `${fm}${marker}\n${b.startsWith("\n") ? b : "\n" + b}`;
}

/** Emit a markdown file without frontmatter, prefixed by the generated marker. */
export function renderMarkdownWithoutFrontmatter(body, marker) {
  const b = String(body).replace(/\r\n/g, "\n").replace(/^\n+/, "");
  return `${marker}\n\n${b.endsWith("\n") ? b : b + "\n"}`;
}

/** Render every file of a canonical skill beneath baseDir, marking each as generated. */
export function renderSkillOutputs(skill, baseDir, marker) {
  const out = [];
  for (const file of skill.files) {
    const rel = file.rel.replace(/\\/g, "/");
    const target = `${baseDir}/${skill.name}/${rel}`;
    if (rel === "SKILL.md") {
      out.push({ path: target, kind: "generated", content: renderMarkdownWithFrontmatter(skill.fields, skill.body, marker) });
    } else {
      out.push({ path: target, kind: "generated", content: renderMarkdownWithoutFrontmatter(file.content, marker) });
    }
  }
  return out;
}
