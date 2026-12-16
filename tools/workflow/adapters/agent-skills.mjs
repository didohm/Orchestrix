import { WorkflowError } from "../lib/utils.mjs";
import { mdMarker } from "./markers.mjs";
import { fillArgs, cleanBody, renderMarkdownWithFrontmatter, renderSkillOutputs, sortOutputs, PLAIN_ARGS_HINT } from "./format.mjs";

/**
 * Build the Agent Skills tree shared by the Codex and generic adapters.
 * Uses a neutral marker so both adapters render byte-identical files.
 */
export function renderAgentSkills(canonical) {
  const marker = mdMarker(null);
  const out = [];
  const skillNames = new Set();
  for (const skill of canonical.skills) {
    if (skillNames.has(skill.name)) throw new WorkflowError(`Duplicate skill name "${skill.name}".`);
    skillNames.add(skill.name);
    out.push(...renderSkillOutputs(skill, ".agents/skills", marker));
  }
  for (const cmd of canonical.commands) {
    if (skillNames.has(cmd.name)) {
      throw new WorkflowError(`Command "${cmd.name}" collides with a skill of the same name and cannot be exposed as a skill.`);
    }
    const body = fillArgs(cmd.body, PLAIN_ARGS_HINT);
    out.push({
      path: `.agents/skills/${cmd.name}/SKILL.md`,
      kind: "generated",
      content: renderMarkdownWithFrontmatter({ name: cmd.name, description: cmd.description }, body, marker),
    });
  }
  return sortOutputs(out);
}

export { cleanBody };
