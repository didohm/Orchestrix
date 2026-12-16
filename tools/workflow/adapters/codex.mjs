import { tomlMarker } from "./markers.mjs";
import { cleanBody, sortOutputs } from "./format.mjs";
import { emitToml } from "./toml.mjs";
import { renderAgentSkills } from "./agent-skills.mjs";

export const id = "codex";
export const displayName = "Codex";
export const description = "Codex custom-agent TOML files, Agent Skills (including command skills), and AGENTS.md instructions (main chat adopts orchestrator).";

export const capabilities = {
  agents: "specialists",
  commands: "skills",
  skills: "native",
  instructionsFiles: ["AGENTS.md"],
  enforcement: {
    pathScopedWrites: "prompt",
    readOnlyAgents: "prompt",
    delegationDeny: "prompt",
    userQuestions: "prompt",
  },
};

export function detect(paths) {
  return paths.includes(".codex");
}

export function render(canonical) {
  const marker = tomlMarker(id);
  const out = [];
  for (const agent of canonical.agents) {
    if (agent.role !== "specialist") continue;
    const document = {
      name: agent.id,
      description: agent.description,
      developer_instructions: cleanBody(agent.body),
    };
    out.push({
      path: `.codex/agents/${agent.id}.toml`,
      kind: "generated",
      content: `${marker}\n${emitToml(document)}`,
    });
  }
  out.push(...renderAgentSkills(canonical));
  out.push({ path: "AGENTS.md", kind: "managed-block", block: "instructions", content: canonical.instructions });
  return sortOutputs(out);
}
