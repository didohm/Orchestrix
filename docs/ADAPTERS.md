# Orchestrix Adapters

Orchestrix keeps the workflow platform-independent: the five stages, gates, agents, skills, commands, and CLI live once as **canonical sources**, and small **adapters** render them into each AI tool's native format.

- Canonical sources: `orchestrix/` (`agents/`, `skills/`, `commands/`, `instructions/`).
- Core workflow logic: `tools/workflow/lib/` owns state, gates, tasks, verifications, findings, scans, and reports. It never reads or writes platform-specific files.
- Adapter layer: `tools/workflow/adapters/` owns all platform formats, path layouts, markers, and ownership tracking.
- Ownership manifest: `.workflow/adapters.json` records which adapters own which generated files.
- Generated files are **one-way outputs**: never edit them by hand. Edit `orchestrix/` and run `wf adapter sync`.

## Quick start

```bash
node tools/workflow/cli.mjs adapter list
node tools/workflow/cli.mjs adapter detect
node tools/workflow/cli.mjs adapter install opencode
node tools/workflow/cli.mjs adapter install claude-code cursor gemini-cli codex
node tools/workflow/cli.mjs adapter check
node tools/workflow/cli.mjs adapter sync
```

Operate on another project folder with `--root <dir>`. Canonical sources are taken from that folder's `orchestrix/` when present, otherwise from the Orchestrix kit that contains the CLI. Place flags such as `--force` after the positional adapter ids.

| Command | Behavior |
| --- | --- |
| `wf adapter list [--json]` | Lists supported adapters, capabilities, enforcement levels, and install state. |
| `wf adapter detect [--json]` | Inspects root markers (`.opencode`, `opencode.json`, `.claude`, `.cursor`, `.gemini`, `.codex`, `AGENTS.md`, …) and reports detected and installed adapters. The `generic` adapter is detected when `AGENTS.md` exists or no dedicated marker is present. |
| `wf adapter install <id...\|all> [--force]` | Renders the requested adapters (keeping previously installed adapters in sync), merges managed blocks/config keys, writes the ownership manifest, and refuses to overwrite unmanaged whole files unless `--force` is given. |
| `wf adapter sync [<id...>] [--force]` | Re-renders installed adapters (or the named subset) from current canonical sources. Deterministic and idempotent: a second sync with no canonical changes writes nothing. |
| `wf adapter check [--json]` | Read-only drift check. Reports `missing`, `drift`, `invalid`, or `unowned` generated outputs; exits `1` when any issue is found. |

In this repository the five dedicated adapters (`opencode`, `claude-code`, `cursor`, `gemini-cli`, `codex`) are pre-installed. `generic` is available for any other Agent Skills-compatible tool.

## Canonical formats

### Agents — `orchestrix/agents/<id>.md`

```yaml
---
id: product-architect
role: specialist            # primary | specialist
description: ...
color: "#60a5fa"
delegation: deny            # allow | deny — may this agent spawn subagents?
askUser: deny               # allow | deny — may this agent ask the user questions?
write: ["docs/**"]          # inherit | none | list of allowed write globs
---
```

Exactly one agent must have `role: primary` (`orchestrator`). Ten agents ship: `orchestrator`, `product-architect`, `ui-ux-designer`, `database-engineer`, `backend-engineer`, `frontend-engineer`, `qa-engineer`, `debug-engineer`, `code-auditor` (read-only), and `security-auditor` (read-only). `product-architect` and `ui-ux-designer` are limited to `docs/**`; the two auditors are read-only (`write: none`); all specialists deny delegation and user questions.

### Commands — `orchestrix/commands/<name>.md`

```yaml
---
name: discover
description: Start or continue Stage 1 — structured interactive discovery interview and approval gate
agent: orchestrator
---

...prompt body using {{args}} wherever the user's invocation arguments belong...
```

Eight commands ship: `workflow`, `discover`, `multi-agent-plan`, `implement`, `debug-audit`, `security-audit`, `gate`, `advance`. Adapters translate `{{args}}` to the platform's argument mechanism (or to a plain-language instruction when the target has no templating).

### Skills — `orchestrix/skills/<name>/SKILL.md`

Agent Skills standard layout (`name`, `description`, supporting `references/` files). Six skills ship: `using-workflow` plus one per stage, with `using-workflow/references/cli-reference.md`, `using-workflow/references/quality-bar.md`, and `stage-2-multi-agent-planning/references/task-schema.md`.

### Instructions — `orchestrix/instructions/AGENTS.md`

Portable working agreement consumed by every platform. On platforms that have no dedicated primary-agent file, the main chat session adopts the `orchestrator` role. All generated instruction files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) carry this content in a managed block.

## Supported adapters

| Adapter | Emitted files | Agents | Commands | Skills | Instructions |
| --- | --- | --- | --- | --- | --- |
| `opencode` | `.opencode/agents/*.md`, `.opencode/commands/*.md`, `.opencode/skills/**`, `opencode.json` | `orchestrator` (primary) + 9 subagents | Native `/commands` with `$ARGUMENTS` | Native | `AGENTS.md` managed block; `opencode.json` JSON-merged (`$schema`, `default_agent`, `experimental.todo`) |
| `claude-code` | `.claude/agents/*.md`, `.claude/commands/*.md`, `.claude/skills/**`, `CLAUDE.md` | All 10 agents (orchestrator usable via `--agent orchestrator` or delegation) | Native `/commands` with `$ARGUMENTS` | Native | `AGENTS.md` block; `CLAUDE.md` block imports `@AGENTS.md` |
| `cursor` | `.cursor/agents/*.md`, `.cursor/commands/*.md`, `.cursor/skills/**` | 9 specialist subagents (main chat adopts orchestrator) | `.cursor/commands/*.md` prompt files | Native | `AGENTS.md` managed block |
| `gemini-cli` | `.gemini/agents/*.md`, `.gemini/commands/*.toml`, `.gemini/skills/**` | 9 local specialist subagents (main chat adopts orchestrator) | Native TOML commands using `{{args}}` | Native | `GEMINI.md` managed block (instructions inlined) |
| `codex` | `.codex/agents/*.toml`, `.agents/skills/**` | 9 specialist TOML agents (main chat adopts orchestrator) | 8 command-skills under `.agents/skills/<command>/SKILL.md` | Agent Skills under `.agents/skills/` | `AGENTS.md` managed block |
| `generic` | `.agents/skills/**` | None — role adoption from `AGENTS.md` | Command-skills under `.agents/skills/` | Agent Skills under `.agents/skills/` | `AGENTS.md` managed block |

Platform-specific details:

- **OpenCode V2** reproduces the native contract: agents omit `name`/`model`/`tools` and use `description`, `mode` (`primary`/`subagent`), hex `color`, and `permissions` rules derived from the canonical policy. Commands use `description`, `agent: orchestrator`, and `$ARGUMENTS`. `opencode.json` is merged as a JSON object so user keys survive; only the managed keys are checked for drift. This is the only adapter with native path-scoped write permissions.
- **Claude Code** agents use `name`, `description`, `color` (nearest allowed Claude color name — only named colors are accepted by Claude Code), and `disallowedTools`. Specialists disallow `Agent` to prevent nested delegation; read-only auditors additionally disallow `Write`, `Edit`, `MultiEdit`, and `NotebookEdit`. Claude Code strips `AskUserQuestion` from subagent tool pools, so specialists never prompt the user directly; the orchestrator/main session handles user interaction. Claude commands use `description` and `agent: orchestrator` with `$ARGUMENTS`.
- **Cursor** agents use `name`, `description`, and `readonly: true` for read-only auditors (which blocks file writes and state-changing shell commands). `.cursor/commands/*.md` are plain prompt markdown since Cursor commands have no documented frontmatter or argument placeholder; `{{args}}` is rendered as a plain-language instruction.
- **Gemini CLI** agents use `name`, `description`, and — for read-only auditors — a `tools` allowlist with read-only file/search tools plus `run_shell_command` for read-only checks and tests. Gemini local subagents cannot call other subagents, so delegation denial is structural; they also cannot ask the user. Commands are TOML files with `description` and a `prompt` field that preserves the native `{{args}}` placeholder.
- **Codex** agents are standalone TOML files with `name`, `description`, and `developer_instructions`. Command prompts are exposed as Agent Skills under `.agents/skills/<command>/SKILL.md` alongside the six workflow skills and their references, with `{{args}}` rendered as a plain-language instruction.
- **Generic** emits the same `.agents/skills/` tree as Codex (using a neutral shared marker so both adapters can own the same files) plus the `AGENTS.md` managed block.

## Enforcement limits

Adapter capabilities reflect what each platform can enforce natively. Prompt-level restrictions are still written into every agent definition, but native enforcement differs:

| Capability | OpenCode | Claude Code | Cursor | Gemini CLI | Codex | Generic |
| --- | --- | --- | --- | --- | --- | --- |
| Dedicated orchestrator agent file | Native | Native | No (main chat adopts role) | No (main chat adopts role) | No (main chat adopts role) | No (main chat adopts role) |
| Specialist subagents | Native | Native | Native | Native | Native | No |
| Path-scoped writes (`docs/**`) | Native | Prompt | Prompt | Prompt | Prompt | Prompt |
| Read-only auditors | Native (`edit` denied; shell remains available) | Native file-edit tools denied (`Write`, `Edit`, `MultiEdit`, `NotebookEdit`); `Bash` remains available | Native (`readonly: true`, including state-changing shell) | Native write-tool allowlist exclusion (`write_file`, `replace`); `run_shell_command` remains available | Prompt — custom agents inherit the parent sandbox/approval and cannot override it per agent | Prompt |
| Deny nested delegation | Native (`subagent` denied) | Native (`Agent` disallowed) | Prompt | Native (subagents cannot call other subagents) | Prompt | Prompt |
| Ask the user directly | Native (`question`) | Prompt (native `AskUserQuestion` is stripped in subagents; main session can ask) | Prompt | Not available in subagents | Prompt | Prompt |
| Native slash commands | Native | Native | Prompt files | Native | Command-skills | Command-skills |
| Native skills | Native | Native | Native | Native | Agent Skills | Agent Skills |

Important nuances:

- "Read-only" means file-editing tools are denied natively where the platform offers that control. OpenCode, Claude Code, and Gemini CLI still allow a shell tool because auditors may run read-only commands and tests; a determined shell command could write files, so prompt instructions remain the backstop.
- Codex custom agents inherit the parent session's sandbox and approval policy; `.codex/agents/*.toml` cannot tighten them per agent. Read-only and write-scope rules for Codex are prompt-level.
- Claude Code's `Agent` tool restriction prevents specialists from spawning subagents; the orchestrator definition keeps delegation enabled.
- Where path-scoped writes are prompt-level, agents are instructed to report `BLOCKED` instead of editing outside their scope, and the orchestrator verifies changed files during review.

## Generated markers, managed blocks, and ownership

- Whole generated files carry a marker comment: `<!-- generated by Orchestrix adapter "<id>" — ... -->` after YAML frontmatter in markdown (or at the top for marker-only markdown), `# generated by Orchestrix adapter "<id>" — ...` in TOML. Shared `.agents/skills/**` files use a neutral `generated by Orchestrix` marker so `codex` and `generic` can own identical files.
- Managed blocks are wrapped in `<!-- orchestrix:begin <block> -->` and `<!-- orchestrix:end <block> -->`. Existing content in `AGENTS.md`, `CLAUDE.md`, or `GEMINI.md` is preserved; the block is replaced in place on sync. Block names: `instructions` (`AGENTS.md`, shared by `opencode`, `claude-code`, `cursor`, `codex`, `generic`), `claude-code` (`CLAUDE.md`), `gemini-cli` (`GEMINI.md`). Malformed markers abort install/sync instead of being overwritten.
- `opencode.json` is merged as JSON: existing keys are preserved, managed keys (`$schema`, `default_agent`, `experimental.todo`) are applied, and `check` verifies only those managed keys. Invalid JSON is refused unless `--force` is passed.
- `.workflow/adapters.json` is deterministic: sorted adapters and file paths, no timestamps, with `kind`, `block`, `adapters`, and `sha256` per file. Repeating install/sync with no changes rewrites nothing, including the manifest.
- **Collision protection:** whole-file `generated` outputs are only overwritten when the path is already owned in `.workflow/adapters.json`; an existing unowned file triggers an error listing collisions and requires `--force`. Managed blocks and JSON-merge configs merge into existing files and never require `--force` for normal adoption.
- **Stale cleanup:** during sync (or install of the owning adapters), whole generated files that are no longer rendered by any installed adapter are removed if all previous owners participated in the operation. Managed-block and JSON-merge files are never deleted automatically.

## Extending Orchestrix with a new adapter

Create `tools/workflow/adapters/<id>.mjs` exporting the adapter contract:

```js
export const id = "my-tool";
export const displayName = "My Tool";
export const description = "One-line summary of emitted files.";
export const capabilities = {
  agents: "specialists",              // orchestrator+specialists | specialists | none
  commands: "skills",                 // native | skills | none
  skills: "agentskills",              // native | agentskills | none
  instructionsFiles: ["AGENTS.md"],
  enforcement: {
    pathScopedWrites: "prompt",       // native | prompt
    readOnlyAgents: "prompt",         // native | prompt
    delegationDeny: "prompt",         // native | prompt
    userQuestions: "prompt",          // native | prompt | unavailable
  },
};

export function detect(paths) {
  return paths.includes(".my-tool");    // paths = root entry names
}

export function render(canonical) {
  // canonical = { root, agents, commands, skills, instructions }
  // return sorted [{ path, content, kind }]; kind = "generated" | "managed-block" | "json-merge"
  // managed-block entries also include `block: "<name>"`
  return [];
}
```

Register the module in `tools/workflow/adapters/registry.mjs` (the installer discovers everything through the registry), then add tests covering rendering, parsing of the native format, detection, idempotent sync, drift detection, and collision behavior. Adapters must only emit relative POSIX paths inside the project root and must never modify files themselves — the shared installer in `installer.mjs` performs all disk writes, ownership tracking, managed-block merging, collision refusal, and drift checks.

Keep the kit's own files free of literal secret-like test fixtures (assemble test strings at runtime) so `wf security scan` stays clean.
