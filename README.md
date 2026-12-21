# 🧩 Orchestrix

[![Stars](https://img.shields.io/github/stars/didohm/Orchestrix?style=flat-square&color=6E40C9)](https://github.com/didohm/Orchestrix/stargazers) [![Last Commit](https://img.shields.io/github/last-commit/didohm/Orchestrix?style=flat-square&color=6E40C9)](https://github.com/didohm/Orchestrix/commits) ![Node](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=node.js&logoColor=white) ![Zero Dependencies](https://img.shields.io/badge/dependencies-zero-6E40C9?style=flat-square)

**Orchestrix** is a platform-independent, quality-driven **five-stage AI development workflow** with specialist agents, skills, slash commands, gated stage documents, real verification evidence, an independent code audit, a secret/vulnerability audit, and a zero-dependency CLI that makes skipping stages impossible.

The workflow is defined once in canonical platform-neutral sources under `orchestrix/` and rendered into native formats by adapters for **OpenCode**, **Claude Code**, **Cursor**, **Gemini CLI**, **Codex**, and any Agent Skills-compatible tool (`generic`). Switch or combine AI tools without rewriting the workflow, and keep the gates, state machine, and evidence rules identical everywhere.

Inspired by [obra/superpowers](https://github.com/obra/superpowers) (brainstorming before code, task decomposition with ownership, subagent-driven development with independent review, systematic root-cause debugging).

```
Stage 1  Interactive Discovery      → structured interview + written spec + EXPLICIT user approval
Stage 2  Multi-Agent Development    → architecture + design system + task DAG with waves, owners, contracts
Stage 3  Project Implementation     → parallel specialist waves + independent review loop + real test/build runs
Stage 4  Debugging & Code Audit     → run the app, fix defects at root cause, full audit, complete project tree
Stage 5  Security Audit             → secrets/config scan + OWASP review + remediation + detailed report
         FINAL_REPORT.md generated automatically on completion
```

Every transition is enforced by `wf gate` / `wf advance`. No stage can be skipped, no gate can be hand-waved, and no claim is accepted without command evidence.

## Quick start

This project is already initialized and has all five dedicated adapters installed. To start or resume, say **“continue”** in your AI tool (on platforms without a primary-agent file, the main chat adopts the `orchestrator` role), or run:

```bash
node tools/workflow/cli.mjs status
```

Typical commands: `/workflow` to resume, `/discover`, `/implement`, `/gate`, `/advance` — or the matching command skills under `.agents/skills/` on tools without native slash commands.

To adopt Orchestrix in a brand-new folder, copy the kit (`orchestrix/`, `tools/workflow/`, `package.json`), initialize the workflow, and install the adapters you use:

```bash
node tools/workflow/cli.mjs init "My Project"
node tools/workflow/cli.mjs adapter detect
node tools/workflow/cli.mjs adapter install opencode      # or: claude-code cursor gemini-cli codex generic, or "all"
node tools/workflow/cli.mjs adapter check
```

`init` creates `.workflow/state.json` and the seven stage-document templates (`docs/workflow/01`–`05`, `docs/ARCHITECTURE.md`, `docs/design/DESIGN_SYSTEM.md`). All commands accept `--root <dir>` to operate on another project folder; canonical sources are read from that folder's `orchestrix/` when present, otherwise from the Orchestrix kit containing the CLI.

## What is in the box

| Path | Purpose |
| --- | --- |
| `orchestrix/agents/` | Canonical 10 agents: `orchestrator` (primary) + `product-architect`, `ui-ux-designer`, `database-engineer`, `backend-engineer`, `frontend-engineer`, `qa-engineer`, `debug-engineer`, `code-auditor` (read-only), `security-auditor` (read-only). |
| `orchestrix/skills/` | Canonical `using-workflow` + one skill per stage, with references: CLI reference, quality bar, task schema. |
| `orchestrix/commands/` | Canonical `/workflow`, `/discover`, `/multi-agent-plan`, `/implement`, `/debug-audit`, `/security-audit`, `/gate`, `/advance` prompts using `{{args}}`. |
| `orchestrix/instructions/AGENTS.md` | Canonical portable working agreement rendered into platform instruction files. |
| `tools/workflow/adapters/` | Adapter registry, canonical loader, YAML/TOML helpers, managed-block and ownership engine, and the six platform adapters. |
| `tools/workflow/cli.mjs` + `lib/` | The `wf` CLI (Node ESM, zero dependencies): state machine, artifact gates, task DAG validation, verification runner, findings registry, security scanner, project-tree generator, final-report builder. |
| `tools/workflow/templates/` | Stage document contracts (required headings + placeholders the gate rejects). |
| `tools/workflow/test/` | Automated tests: workflow engine, validation, canonical assets, adapter generation/sync/drift/collision, and an end-to-end run through all five stages. |
| `.workflow/` | Runtime state (`state.json`), adapter ownership manifest (`adapters.json`), verification logs (`logs/`), briefs, scan output. |
| `docs/ADAPTERS.md` | Adapter architecture, canonical schemas, emitted platform files, and honest enforcement limits per platform. |
| `docs/workflow/` | Stage deliverables `01-discovery.md` … `05-security-audit.md`, `PROJECT_TREE.md`, `FINAL_REPORT.md`. |
| Generated platform files | `.opencode/`, `opencode.json`, `.claude/`, `CLAUDE.md`, `.cursor/`, `.gemini/`, `GEMINI.md`, `.codex/`, `.agents/`, `AGENTS.md` — rendered by adapters, never hand-edited. |

## Platforms and adapters

| Adapter | Native bindings | Notes |
| --- | --- | --- |
| `opencode` | `.opencode/agents/*.md` (primary orchestrator + 9 subagents), `.opencode/commands/*.md` (`$ARGUMENTS`), `.opencode/skills/**`, `AGENTS.md`, `opencode.json` | Full native enforcement: path-scoped writes (`docs/**`), read-only auditors, delegation control, and user questions. |
| `claude-code` | `.claude/agents/*.md` (all 10 agents), `.claude/commands/*.md` (`$ARGUMENTS`), `.claude/skills/**`, `CLAUDE.md` (imports `@AGENTS.md` in a managed block), `AGENTS.md` | Native read-only auditors and delegation denial via `disallowedTools`; path-scoped writes are prompt-level. |
| `cursor` | `.cursor/agents/*.md` (9 specialists), `.cursor/commands/*.md`, `.cursor/skills/**`, `AGENTS.md` | Main chat adopts the orchestrator role; `readonly: true` auditors; write-scope and delegation rules are prompt-level. |
| `gemini-cli` | `.gemini/agents/*.md` (9 local specialists), `.gemini/commands/*.toml` (`{{args}}`), `.gemini/skills/**`, `GEMINI.md` | Main chat adopts orchestrator; auditors get a read-only tool allowlist; subagents cannot nest delegation or ask the user. |
| `codex` | `.codex/agents/*.toml` (9 specialists), `.agents/skills/**` (6 skills + 8 command-skills), `AGENTS.md` | Main chat adopts orchestrator; custom agents inherit the parent sandbox, so scope and read-only rules are prompt-level. |
| `generic` | `.agents/skills/**` (6 skills + 8 command-skills), `AGENTS.md` | Works with any Agent Skills-compatible tool; no native agents or delegation — roles are adopted from `AGENTS.md`. |

Generated files carry a “generated” marker, instruction files use managed blocks so existing user content survives, and ownership lives in `.workflow/adapters.json`. `wf adapter install` refuses to overwrite unowned whole files unless `--force` is passed; `wf adapter sync` is deterministic and idempotent; `wf adapter check` reports missing, drifted, invalid, or unowned outputs. Full details and enforcement caveats: `docs/ADAPTERS.md`.

## How the workflow operates

### Stage 1 — Interactive Discovery
The orchestrator interviews the user in structured rounds covering all 10 required areas: purpose, brand name, colors, pages, features, design style (minimalist/modern/etc.), dashboard requirements, responsiveness, target audience, and technical preferences. Answers are stored in state, reflected back, and expanded into `docs/workflow/01-discovery.md`. **No application code, scaffolding, or dependency installs happen before the user explicitly approves the spec**, recorded with `wf discover approve --by ... --evidence "<user's approval>"`. Changing an answer invalidates approval. The Stage 1 gate requires all 10 concrete answers, a complete placeholder-free spec, and recorded approval.

### Stage 2 — Multi-Agent Development
`product-architect`, `ui-ux-designer` (and `database-engineer` / `qa-engineer` when relevant) work **in parallel** on docs and proposals only — no product code. The orchestrator consolidates `docs/ARCHITECTURE.md`, `docs/design/DESIGN_SYSTEM.md` (+ `PAGE_SPECS.md`), `docs/workflow/02-multi-agent-plan.md`, and `.workflow/tasks.json`, then runs `wf plan import`. The importer validates: allowed specialist owner, acyclic dependencies, computed execution waves, non-empty acceptance criteria and verify commands, and **no overlapping write scopes inside the same wave**. The gate also requires every task id to be documented in the plan. The plan locks once Stage 2 passes (`wf reopen 2 --reason ...` to replan).

### Stage 3 — Project Implementation
Tasks run wave by wave. Independent tasks in the same wave are dispatched concurrently to their specialist agents, each with a brief (goal, exact write scope, interfaces, acceptance criteria, verify commands, quality bar). Each implementation must be test-first, stay in scope, and report real command results. Workflow per task: `wf task start` → implementer report → orchestrator checks → `wf task submit --evidence` → **fresh independent `code-auditor` review** → `wf task approve` or `wf task reject --note` (returns to the implementer; repeat). Waves integrate before the next wave starts. Exit requires every task `done` with evidence and review note, a complete report referencing every task id, and passing `test` and `build` runs actually executed through `wf verify`.

### Stage 4 — Debugging & Code Audit
The app is actually run: build, test, start the server, wait for readiness, exercise a repeatable smoke/e2e journey, and probe key error paths. Defects are tracked as `AUD-###` findings and fixed by `debug-engineer` (or the owning specialist) using a four-phase root-cause process with a failing regression test first. A read-only `code-auditor` then audits the full codebase for bugs, risks, improvements, test gaps, accessibility, responsiveness, performance, and dead code. `wf tree --write` regenerates the complete `docs/workflow/PROJECT_TREE.md`. Exit requires: complete `04-debug-audit.md` mentioning every `AUD-###` id, a fresh tree, passing `test` + `build` + `smoke`/`e2e` runs in Stage 4, and no open or risk-accepted critical/high audit findings.

### Stage 5 — Security Audit
`wf security scan` scans every project text file for exposed API keys, tokens, private keys, JWTs, credentialed connection URLs, hardcoded secrets, literal secret env assignments, disabled TLS verification, wildcard-CORS-with-credentials, and `.env` tracking/ignore problems — **never printing or storing matched values**, and never reading real `.env` contents. Hits get stable `SCAN-<8hex>` ids; false positives are triaged with a note, real issues become `SEC-###` findings. The read-only `security-auditor` performs an independent OWASP-focused review (secrets, authn/sessions, access control/IDOR, injection/XSS/CSRF/SSRF, config/headers/CORS, data exposure, dependency health, rate limiting). Critical/high findings must be fixed or proven false positive; medium/low are fixed or documented with accepted risk. After re-verification (`test`, `smoke`/`e2e`) and a clean rescan, `05-security-audit.md` documents every finding and triaged hit. Advancing generates `docs/workflow/FINAL_REPORT.md` and completes the workflow.

## CLI reference (short form)

```bash
wf status [--json]         # stage, counts, blockers, next action
wf gate                    # evaluate the current gate (exit 1 if blocked)
wf advance                 # pass gate + start next stage (never skips)
wf reopen <1-5> --reason "<why>"
wf log "<decision>"
wf discover show | set <field> "<answer>" | import <file.json> | approve --by "<who>" --evidence "<quote>"
wf plan import <tasks.json> | wf task list
wf task start|submit|approve|reject|block <id> [--evidence|--note "..."]
wf verify <test|build|lint|typecheck|e2e|smoke|security|other> "<command>"
wf finding add|import|resolve|list ...
wf tree [--write] [--max-depth N]
wf security scan | triage <SCAN-id> --note "<why>" | status
wf adapter list [--json] | detect [--json] | install <id...|all> [--force] | sync [<id...>] [--force] | check [--json]
```

Run it as `node tools/workflow/cli.mjs <command>` or `npm run wf -- <command>`. Full workflow details: `orchestrix/skills/using-workflow/references/cli-reference.md`. Adapter details: `docs/ADAPTERS.md`.

## Security design of the tooling

- **State file is the source of truth**; gates re-evaluate from disk on every `gate`/`advance` (Stage 5 re-scans the project fresh each time).
- **Verification records cannot be faked through the CLI**: `wf verify` executes the command, captures its true exit code, duration, output tail, and a full log, and binds the record to the stage in which it ran.
- **Scanner never stores or emits secrets**: hits contain rule id, severity, file, line, a fixed human description, and a SHA-1-derived fingerprint/id. Files >1.5 MB, binaries, lockfiles, and ignored folders are skipped.
- **Document gates** reject leftover `wf:fill` markers, template tokens, `TBD`/`TODO`/`PLACEHOLDER`, missing required headings, and thin content.
- **Critical/high findings cannot be accepted as risk** — they must be fixed or demonstrated false positives.
- **Adapters are deterministic and ownership-checked**: generated files are marked, unowned collisions are refused unless forced, managed blocks preserve user content, and `.workflow/adapters.json` tracks ownership without timestamps or secrets.

## Testing Orchestrix

```bash
npm run workflow:test      # full suite
npm run workflow:check     # canonical assets + adapters + assets fast checks
node tools/workflow/cli.mjs adapter check
```

Covers: full five-stage happy path (including impossible moves rejected at every gate), discovery validation and approval invalidation, task DAG/wave/scope-conflict validation, reopen semantics, verification exit codes/logs, findings rules, secret scanner detection + redaction + placeholder handling + `.env` ignore logic, tree generation/freshness, canonical agent/command/skill/instruction contracts, adapter rendering for all six targets (parseable YAML/TOML/JSON, content parity, permissions/read-only mapping, no foreign-platform paths), deterministic idempotent sync in temporary project roots, drift detection, collision refusal with `--force` override, managed-block preservation/merge, config JSON merge, ownership manifest, and a clean self-scan of the kit.

## Notes

- Requirements: Node.js ≥ 20 and any supported AI tool (or a generic Agent Skills-compatible tool). No npm dependencies are required at runtime.
- Model selection is intentionally left to each platform's configuration (agents inherit the user's default model).
- `.gitignore` keeps `.env*`, logs, briefs, scratch proposals, dependencies, and build output out of version control while tracking `.workflow/state.json` and `.workflow/adapters.json` so progress and ownership are visible.
- The project is not a git repository yet; initialize git when you are ready and commit the kit (never `.env` or real credentials).


---

## 👤 Author

**Boumedien Himich** — AI Full-Stack Developer · [Portfolio](https://dido.framer.ai) · [GitHub](https://github.com/didohm)

*Focus. Discipline. Execution.*
