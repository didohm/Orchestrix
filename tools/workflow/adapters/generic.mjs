import { renderAgentSkills } from "./agent-skills.mjs";
import { sortOutputs } from "./format.mjs";

export const id = "generic";
export const displayName = "Generic (Agent Skills + AGENTS.md)";
export const description = "Portable Agent Skills plus AGENTS.md role adoption for any agentic tool without a dedicated adapter.";

export const capabilities = {
  agents: "none",
  commands: "skills",
  skills: "agentskills",
  instructionsFiles: ["AGENTS.md"],
  enforcement: {
    pathScopedWrites: "prompt",
    readOnlyAgents: "prompt",
    delegationDeny: "prompt",
    userQuestions: "prompt",
  },
};

const DEDICATED_MARKERS = [
  ".opencode", "opencode.json", ".claude", "CLAUDE.md",
  ".cursor", ".gemini", "GEMINI.md", ".codex",
];

export function detect(paths) {
  if (paths.includes("AGENTS.md")) return true;
  return !DEDICATED_MARKERS.some((marker) => paths.includes(marker));
}

export function render(canonical) {
  const out = [];
  out.push(...renderAgentSkills(canonical));
  out.push({ path: "AGENTS.md", kind: "managed-block", block: "instructions", content: canonical.instructions });
  return sortOutputs(out);
}
