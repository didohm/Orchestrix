import fs from "node:fs";
import path from "node:path";
import { fail } from "../lib/utils.mjs";
import { splitFrontmatter } from "./yaml.mjs";

function readText(file, rel) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch { fail(`Canonical asset not found: ${rel}`); }
  return text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
}

function listDir(dir, rel) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en")); }
  catch { fail(`Canonical directory not found: ${rel}`); }
}

function requireString(value, label) {
  if (typeof value !== "string" || !value.trim()) fail(`${label} must be a non-empty string.`);
  return value;
}

function parseAgent(rel, text) {
  const { fields, body } = splitFrontmatter(text, rel);
  const id = rel.replace(/^agents\//, "").replace(/\.md$/, "");
  if (fields.id !== id) fail(`${rel}: id "${fields.id}" must match filename "${id}".`);
  if (!["primary", "specialist"].includes(fields.role)) fail(`${rel}: role must be "primary" or "specialist".`);
  requireString(fields.description, `${rel}: description`);
  if (typeof fields.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(fields.color)) fail(`${rel}: color must be a #rrggbb hex value.`);
  if (!["allow", "deny"].includes(fields.delegation)) fail(`${rel}: delegation must be "allow" or "deny".`);
  if (!["allow", "deny"].includes(fields.askUser)) fail(`${rel}: askUser must be "allow" or "deny".`);
  let write = fields.write;
  if (typeof write === "string") {
    if (!["inherit", "none"].includes(write)) fail(`${rel}: write must be "inherit", "none", or a list of path globs.`);
  } else if (Array.isArray(write)) {
    if (!write.length || write.some((w) => typeof w !== "string" || !w.trim())) fail(`${rel}: write globs must be non-empty strings.`);
    write = [...write];
  } else fail(`${rel}: write must be "inherit", "none", or a list of path globs.`);
  if (!body.trim()) fail(`${rel}: agent body is empty.`);
  return { id, role: fields.role, description: fields.description, color: fields.color, delegation: fields.delegation, askUser: fields.askUser, write, body, sourcePath: `orchestrix/${rel}` };
}

function parseCommand(rel, text, agentIds) {
  const { fields, body } = splitFrontmatter(text, rel);
  const name = rel.replace(/^commands\//, "").replace(/\.md$/, "");
  if (fields.name !== name) fail(`${rel}: name "${fields.name}" must match filename "${name}".`);
  requireString(fields.description, `${rel}: description`);
  const agent = requireString(fields.agent, `${rel}: agent`);
  if (!agentIds.has(agent)) fail(`${rel}: agent "${agent}" is not defined in orchestrix/agents.`);
  if (!body.trim()) fail(`${rel}: command body is empty.`);
  if (body.includes("$ARGUMENTS")) fail(`${rel}: use the canonical {{args}} placeholder instead of $ARGUMENTS.`);
  return { name, description: fields.description, agent, body, sourcePath: `orchestrix/${rel}` };
}

function collectSkillFiles(skillDir, skillName, relPrefix, out) {
  for (const ent of fs.readdirSync(skillDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en"))) {
    const abs = path.join(skillDir, ent.name);
    const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
    if (ent.isDirectory()) collectSkillFiles(abs, skillName, rel, out);
    else if (ent.isFile()) out.push({ rel, content: readText(abs, `orchestrix/skills/${skillName}/${rel}`) });
  }
}

function parseSkill(dir, name) {
  const baseRel = `orchestrix/skills/${name}`;
  const skillFile = path.join(dir, "SKILL.md");
  if (!fs.existsSync(skillFile)) fail(`${baseRel}/SKILL.md is required.`);
  const text = readText(skillFile, `${baseRel}/SKILL.md`);
  const { fields, body } = splitFrontmatter(text, `${baseRel}/SKILL.md`);
  if (fields.name !== name) fail(`${baseRel}/SKILL.md: name "${fields.name}" must match directory "${name}".`);
  requireString(fields.description, `${baseRel}/SKILL.md: description`);
  if (!body.trim()) fail(`${baseRel}/SKILL.md: skill body is empty.`);
  const files = [];
  collectSkillFiles(dir, name, "", files);
  return { name, description: fields.description, fields, body, files };
}

/**
 * Load and validate the canonical platform-neutral sources.
 * `root` is the directory that contains agents/, skills/, commands/, instructions/.
 */
export function loadCanonical(root) {
  const base = path.resolve(root);
  if (!fs.existsSync(base)) fail(`Canonical root not found: ${base}`);
  const agentsDir = path.join(base, "agents");
  const commandsDir = path.join(base, "commands");
  const skillsDir = path.join(base, "skills");
  const instructionsFile = path.join(base, "instructions", "AGENTS.md");

  const agents = listDir(agentsDir, "orchestrix/agents")
    .filter((e) => e.isFile() && e.name.endsWith(".md"))
    .map((e) => parseAgent(`agents/${e.name}`, readText(path.join(agentsDir, e.name), `orchestrix/agents/${e.name}`)));
  if (!agents.length) fail("orchestrix/agents must contain at least one agent.");
  const primaries = agents.filter((a) => a.role === "primary");
  if (primaries.length !== 1) fail(`Canonical agents must define exactly one primary agent (found ${primaries.length}).`);
  const agentIds = new Set(agents.map((a) => a.id));

  const commands = listDir(commandsDir, "orchestrix/commands")
    .filter((e) => e.isFile() && e.name.endsWith(".md"))
    .map((e) => parseCommand(`commands/${e.name}`, readText(path.join(commandsDir, e.name), `orchestrix/commands/${e.name}`), agentIds));

  const skills = listDir(skillsDir, "orchestrix/skills")
    .filter((e) => e.isDirectory())
    .map((e) => parseSkill(path.join(skillsDir, e.name), e.name));

  if (!fs.existsSync(instructionsFile)) fail("Canonical instructions not found: orchestrix/instructions/AGENTS.md");
  let instructions = readText(instructionsFile, "orchestrix/instructions/AGENTS.md");
  if (!instructions.trim()) fail("orchestrix/instructions/AGENTS.md is empty.");
  if (!instructions.endsWith("\n")) instructions += "\n";

  return {
    root: base,
    agents: agents.sort((a, b) => a.id.localeCompare(b.id, "en")),
    commands: commands.sort((a, b) => a.name.localeCompare(b.name, "en")),
    skills: skills.sort((a, b) => a.name.localeCompare(b.name, "en")),
    instructions,
  };
}

/** Resolve which directory holds canonical sources for a target project root. */
export function resolveCanonicalRoot(targetRoot, kitRoot = null) {
  const local = path.join(targetRoot, "orchestrix");
  if (fs.existsSync(path.join(local, "agents"))) return local;
  if (kitRoot) {
    const fromKit = path.join(kitRoot, "orchestrix");
    if (fs.existsSync(path.join(fromKit, "agents"))) return fromKit;
  }
  fail(`Canonical sources not found: expected orchestrix/agents under ${targetRoot}${kitRoot ? " or the kit root" : ""}.`);
}
