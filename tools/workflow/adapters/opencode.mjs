import { mdMarker } from "./markers.mjs";
import { fillArgs, renderMarkdownWithFrontmatter, renderSkillOutputs, sortOutputs } from "./format.mjs";

export const id = "opencode";
export const displayName = "OpenCode";
export const description = "OpenCode V2 agents, skills, commands, AGENTS.md, and opencode.json defaults.";

export const capabilities = {
  agents: "orchestrator+specialists",
  commands: "native",
  skills: "native",
  instructionsFiles: ["AGENTS.md"],
  enforcement: {
    pathScopedWrites: "native",
    readOnlyAgents: "native",
    delegationDeny: "native",
    userQuestions: "native",
  },
};

export function detect(paths) {
  return paths.includes(".opencode") || paths.includes("opencode.json");
}

/** Derive OpenCode V2 least-privilege permission rules from the canonical agent policy. */
export function permissionsFor(agent) {
  const rules = [];
  if (agent.write === "none") {
    rules.push({ action: "edit", resource: "*", effect: "deny" });
  } else if (Array.isArray(agent.write)) {
    rules.push({ action: "edit", resource: "*", effect: "deny" });
    for (const resource of agent.write) rules.push({ action: "edit", resource, effect: "allow" });
  }
  if (agent.askUser === "allow") rules.push({ action: "question", resource: "*", effect: "allow" });
  rules.push({ action: "subagent", resource: "*", effect: agent.delegation === "allow" ? "allow" : "deny" });
  if (agent.askUser === "deny") rules.push({ action: "question", resource: "*", effect: "deny" });
  return rules;
}

export function render(canonical) {
  const marker = mdMarker(id);
  const out = [];
  for (const agent of canonical.agents) {
    const fields = {
      description: agent.description,
      mode: agent.role === "primary" ? "primary" : "subagent",
      color: agent.color,
      permissions: permissionsFor(agent),
    };
    out.push({
      path: `.opencode/agents/${agent.id}.md`,
      kind: "generated",
      content: renderMarkdownWithFrontmatter(fields, agent.body, marker),
    });
  }
  for (const cmd of canonical.commands) {
    const fields = { description: cmd.description, agent: cmd.agent };
    out.push({
      path: `.opencode/commands/${cmd.name}.md`,
      kind: "generated",
      content: renderMarkdownWithFrontmatter(fields, fillArgs(cmd.body, "$ARGUMENTS"), marker),
    });
  }
  for (const skill of canonical.skills) out.push(...renderSkillOutputs(skill, ".opencode/skills", marker));
  out.push({ path: "AGENTS.md", kind: "managed-block", block: "instructions", content: canonical.instructions });
  const config = {
    $schema: "https://opencode.ai/config.json",
    default_agent: "orchestrator",
    experimental: { todo: true },
  };
  out.push({ path: "opencode.json", kind: "json-merge", content: JSON.stringify(config, null, 2) + "\n" });
  return sortOutputs(out);
}
