import { mdMarker } from "./markers.mjs";
import { fillArgs, renderMarkdownWithFrontmatter, renderMarkdownWithoutFrontmatter, renderSkillOutputs, sortOutputs, PLAIN_ARGS_HINT } from "./format.mjs";

export const id = "cursor";
export const displayName = "Cursor";
export const description = "Cursor project subagents, skills, commands, and AGENTS.md instructions (main chat adopts orchestrator).";

export const capabilities = {
  agents: "specialists",
  commands: "native",
  skills: "native",
  instructionsFiles: ["AGENTS.md"],
  enforcement: {
    pathScopedWrites: "prompt",
    readOnlyAgents: "native",
    delegationDeny: "prompt",
    userQuestions: "prompt",
  },
};

export function detect(paths) {
  return paths.includes(".cursor");
}

export function render(canonical) {
  const marker = mdMarker(id);
  const out = [];
  for (const agent of canonical.agents) {
    if (agent.role !== "specialist") continue;
    const fields = { name: agent.id, description: agent.description };
    if (agent.write === "none") fields.readonly = true;
    out.push({
      path: `.cursor/agents/${agent.id}.md`,
      kind: "generated",
      content: renderMarkdownWithFrontmatter(fields, agent.body, marker),
    });
  }
  for (const cmd of canonical.commands) {
    out.push({
      path: `.cursor/commands/${cmd.name}.md`,
      kind: "generated",
      content: renderMarkdownWithoutFrontmatter(fillArgs(cmd.body, PLAIN_ARGS_HINT), marker),
    });
  }
  for (const skill of canonical.skills) out.push(...renderSkillOutputs(skill, ".cursor/skills", marker));
  out.push({ path: "AGENTS.md", kind: "managed-block", block: "instructions", content: canonical.instructions });
  return sortOutputs(out);
}
