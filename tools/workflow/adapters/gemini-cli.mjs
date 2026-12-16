import { mdMarker, tomlMarker } from "./markers.mjs";
import { cleanBody, renderMarkdownWithFrontmatter, renderSkillOutputs, sortOutputs } from "./format.mjs";
import { emitToml } from "./toml.mjs";

export const id = "gemini-cli";
export const displayName = "Gemini CLI";
export const description = "Gemini CLI local subagents, skills, TOML commands, and GEMINI.md instructions (main chat adopts orchestrator).";

export const capabilities = {
  agents: "specialists",
  commands: "native",
  skills: "native",
  instructionsFiles: ["GEMINI.md"],
  enforcement: {
    pathScopedWrites: "prompt",
    readOnlyAgents: "native",
    delegationDeny: "native",
    userQuestions: "unavailable",
  },
};

/** Read-only tool allowlist for auditors: no file-write tools; shell stays available for read-only checks/tests. */
export const READONLY_TOOLS = Object.freeze([
  "read_file",
  "read_many_files",
  "grep_search",
  "glob",
  "list_directory",
  "run_shell_command",
  "web_fetch",
  "google_web_search",
]);

export function detect(paths) {
  return paths.includes(".gemini") || paths.includes("GEMINI.md");
}

export function render(canonical) {
  const marker = mdMarker(id);
  const out = [];
  for (const agent of canonical.agents) {
    if (agent.role !== "specialist") continue;
    const fields = { name: agent.id, description: agent.description };
    if (agent.write === "none") fields.tools = [...READONLY_TOOLS];
    out.push({
      path: `.gemini/agents/${agent.id}.md`,
      kind: "generated",
      content: renderMarkdownWithFrontmatter(fields, agent.body, marker),
    });
  }
  for (const cmd of canonical.commands) {
    const document = { description: cmd.description, prompt: cleanBody(cmd.body) };
    out.push({
      path: `.gemini/commands/${cmd.name}.toml`,
      kind: "generated",
      content: `${tomlMarker(id)}\n${emitToml(document)}`,
    });
  }
  for (const skill of canonical.skills) out.push(...renderSkillOutputs(skill, ".gemini/skills", marker));
  out.push({ path: "GEMINI.md", kind: "managed-block", block: "gemini-cli", content: canonical.instructions });
  return sortOutputs(out);
}
