import { mdMarker } from "./markers.mjs";
import { fillArgs, renderMarkdownWithFrontmatter, renderSkillOutputs, sortOutputs } from "./format.mjs";

export const id = "claude-code";
export const displayName = "Claude Code";
export const description = "Claude Code subagents, skills, commands, CLAUDE.md import, and AGENTS.md instructions.";

export const capabilities = {
  agents: "orchestrator+specialists",
  commands: "native",
  skills: "native",
  instructionsFiles: ["CLAUDE.md", "AGENTS.md"],
  enforcement: {
    pathScopedWrites: "prompt",
    readOnlyAgents: "native",
    delegationDeny: "native",
    userQuestions: "prompt",
  },
};

/** Claude Code agent colors accept only these named values. */
export const CLAUDE_COLORS = Object.freeze({
  red: "#ef4444",
  blue: "#3b82f6",
  green: "#22c55e",
  yellow: "#eab308",
  purple: "#a855f7",
  orange: "#f97316",
  pink: "#ec4899",
  cyan: "#06b6d4",
});

export function nearestClaudeColor(hex) {
  const m = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(String(hex));
  if (!m) throw new Error(`Invalid hex color "${hex}".`);
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16));
  let best = null;
  let bestDist = Infinity;
  for (const [name, value] of Object.entries(CLAUDE_COLORS)) {
    const [pr, pg, pb] = [value.slice(1, 3), value.slice(3, 5), value.slice(5, 7)].map((h) => parseInt(h, 16));
    const dist = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
    if (dist < bestDist) { best = name; bestDist = dist; }
  }
  return best;
}

export const CLAUDE_MEMORY_BLOCK = "@AGENTS.md\n\nThe Orchestrix workflow instructions above are imported from `AGENTS.md`. Generated `.claude/` files and this block are owned by the `claude-code` adapter; edit `orchestrix/` and run `wf adapter sync`.\n";

export function detect(paths) {
  return paths.includes(".claude") || paths.includes("CLAUDE.md");
}

export function render(canonical) {
  const marker = mdMarker(id);
  const out = [];
  for (const agent of canonical.agents) {
    const fields = {
      name: agent.id,
      description: agent.description,
      color: nearestClaudeColor(agent.color),
    };
    const disallowed = [];
    if (agent.delegation === "deny") disallowed.push("Agent");
    if (agent.write === "none") disallowed.push("Write", "Edit", "MultiEdit", "NotebookEdit");
    if (disallowed.length) fields.disallowedTools = disallowed.join(", ");
    out.push({
      path: `.claude/agents/${agent.id}.md`,
      kind: "generated",
      content: renderMarkdownWithFrontmatter(fields, agent.body, marker),
    });
  }
  for (const cmd of canonical.commands) {
    const fields = { description: cmd.description, agent: cmd.agent };
    out.push({
      path: `.claude/commands/${cmd.name}.md`,
      kind: "generated",
      content: renderMarkdownWithFrontmatter(fields, fillArgs(cmd.body, "$ARGUMENTS"), marker),
    });
  }
  for (const skill of canonical.skills) out.push(...renderSkillOutputs(skill, ".claude/skills", marker));
  out.push({ path: "AGENTS.md", kind: "managed-block", block: "instructions", content: canonical.instructions });
  out.push({ path: "CLAUDE.md", kind: "managed-block", block: "claude-code", content: CLAUDE_MEMORY_BLOCK });
  return sortOutputs(out);
}
