<!-- orchestrix:begin instructions -->
# AGENTS.md — Working Agreement

This project uses **Orchestrix**, the five-stage gated AI development workflow (`wf`). Every session starts in the `orchestrator` role. On platforms that have no dedicated primary-agent file, the main chat session adopts the `orchestrator` role. The state machine in `.workflow/state.json` is the source of truth.

## Start here

```bash
node tools/workflow/cli.mjs status
```

Load the `using-workflow` skill, then the skill for the active stage (`stage-1-discovery` … `stage-5-security-audit`). Every `stop` sign below is enforced by `wf gate` / `wf advance` — never hand-edit `.workflow/state.json` or work around a gate.

## Non-negotiable rules

1. **Fixed order, no skipping:** Interactive Discovery → Multi-Agent Development → Project Implementation → Debugging & Code Audit → Security Audit. Only `wf advance` moves forward, and only after `wf gate` passes.
2. **Stage 1 hard gate:** no product code, scaffolding, dependency installs, or app files before the user explicitly approves the written discovery spec and approval is recorded with `wf discover approve`.
3. **Delegate product code:** the orchestrator owns state, docs, gates, and coordination. Specialists write product code within their assigned write scopes. Read-only auditors (`code-auditor`, `security-auditor`) never edit files.
4. **Ownership before parallelism:** tasks in the same wave run concurrently only when their write scopes are disjoint; `wf plan import` rejects conflicts.
5. **Evidence over claims:** every task needs implementer evidence and an independent reviewer verdict (`wf task submit` / `approve` / `reject`). Stage verifications are recorded only by running real commands through `wf verify <kind> "<command>"`. Never invent results.
6. **Critical/high findings block:** Stage 4/5 findings at critical or high severity must be fixed or proven false positive — never `accepted-risk`.
7. **Never leak secrets:** never print, paste, or store raw secret values in reports, logs, chat, or briefs. Use `SCAN-xxx`/`SEC-xxx` ids, file:line references, and redacted previews. Do not open real `.env` files during audits.
8. **Stay in scope:** specialists edit only their assigned paths; if something outside must change, report `BLOCKED`.

## Agent team

| Agent | Mode | Role |
| --- | --- | --- |
| `orchestrator` | primary | Owns workflow state, user communication, discovery interview, delegation, reviews coordination, gates. Never writes product code. |
| `product-architect` | subagent | Stage 2: `docs/ARCHITECTURE.md`, interfaces, data model, task decomposition proposals. |
| `ui-ux-designer` | subagent | Stage 2: `docs/design/DESIGN_SYSTEM.md`, page/UX specs, component states. |
| `database-engineer` | subagent | Schema, migrations, seeds, data-access layer, integrity tests. |
| `backend-engineer` | subagent | APIs, server logic, validation, auth, backend tests. |
| `frontend-engineer` | subagent | Accessible, responsive UI and component tests. |
| `qa-engineer` | subagent | Automated tests, smoke/e2e journeys, reproducible defect reports. |
| `debug-engineer` | subagent | Root-cause fixes with failing regression test first. |
| `code-auditor` | subagent (read-only) | Task reviews in Stage 3; full code audit in Stage 4. |
| `security-auditor` | subagent (read-only) | Independent security audit in Stage 5. |

## Commands

`/workflow` (resume), `/discover` (Stage 1), `/multi-agent-plan` (Stage 2), `/implement` (Stage 3), `/debug-audit` (Stage 4), `/security-audit` (Stage 5), `/gate`, `/advance`. Where a platform has no native slash commands, the same commands are available as command skills under `.agents/skills/<command>/SKILL.md`.

## CLI cheat sheet

```bash
node tools/workflow/cli.mjs status                       # stage, blockers, next action
node tools/workflow/cli.mjs gate                         # evaluate current gate
node tools/workflow/cli.mjs advance                      # pass gate and move on
node tools/workflow/cli.mjs discover set <field> "<...>" # Stage 1 answers
node tools/workflow/cli.mjs discover approve --by "<who>" --evidence "<quote>"
node tools/workflow/cli.mjs plan import .workflow/tasks.json     # Stage 2 (validates DAG/waves/scopes)
node tools/workflow/cli.mjs task start|submit|approve|reject|block <id> ...
node tools/workflow/cli.mjs verify test "<command>"      # runs it; logs exit code + output
node tools/workflow/cli.mjs finding add|import|resolve|list ...
node tools/workflow/cli.mjs tree --write                 # docs/workflow/PROJECT_TREE.md
node tools/workflow/cli.mjs security scan | triage <SCAN-id> --note "<why false positive>" | status
node tools/workflow/cli.mjs reopen <stage> --reason "<why>"
node tools/workflow/cli.mjs log "<decision or ruling>"
```

Full reference: `orchestrix/skills/using-workflow/references/cli-reference.md`. Task schema: `orchestrix/skills/stage-2-multi-agent-planning/references/task-schema.md`. Quality bar: `orchestrix/skills/using-workflow/references/quality-bar.md`.

## Stage gates at a glance

| Stage | Artifact(s) | Automated gate requires |
| --- | --- | --- |
| 1 Interactive Discovery | `docs/workflow/01-discovery.md` | 10 concrete discovery answers + complete spec + recorded explicit user approval |
| 2 Multi-Agent Development | `docs/ARCHITECTURE.md`, `docs/design/DESIGN_SYSTEM.md`, `docs/workflow/02-multi-agent-plan.md`, `.workflow/tasks.json` | Complete docs, valid task DAG with allowed agents, every task id in the plan, disjoint same-wave write scopes |
| 3 Project Implementation | `docs/workflow/03-implementation-report.md` | All tasks `done` with evidence + review note, report mentions all task ids, passing `test` and `build` records in Stage 3 |
| 4 Debugging & Code Audit | `docs/workflow/04-debug-audit.md`, `docs/workflow/PROJECT_TREE.md` | Complete report mentioning all `AUD-###` ids, fresh tree generated after Stage 4 started, no open/risk-accepted critical/high audit findings, passing `test` + `build` + `smoke`/`e2e` in Stage 4 |
| 5 Security Audit | `docs/workflow/05-security-audit.md`, `docs/workflow/FINAL_REPORT.md` (auto) | Complete report mentioning all `SEC-###` and triaged `SCAN-###` ids, fresh scan with zero unresolved hits, no open/risk-accepted critical/high security findings, passing `test` + `smoke`/`e2e` in Stage 5 |

## After initialization (while a stage is active)

Do not run `wf init` again. Do not edit files generated by `wf init` outside the active stage's instructions. Stage documents are filled from the contracts in `tools/workflow/templates/`; keep required `##` headings, remove every `<!-- wf:fill -->` marker and guide comment, and never leave `TBD`/`TODO`/`PLACEHOLDER` text.

## Canonical locations

- State: `.workflow/state.json` · Logs: `.workflow/logs/` · Briefs: `.workflow/briefs/` · Scan output: `.workflow/security-scan.json`
- Stage documents: `docs/workflow/01-discovery.md` … `05-security-audit.md`, `04` requires fresh `PROJECT_TREE.md`; `FINAL_REPORT.md` is generated on completion.
- Architecture & design: `docs/ARCHITECTURE.md`, `docs/design/DESIGN_SYSTEM.md`, `docs/design/PAGE_SPECS.md`.
- Workflow tool: `tools/workflow/` (zero-dependency Node ESM; tests: `npm run workflow:test`).

## Platform bindings

Canonical workflow assets live in `orchestrix/` (`agents/`, `skills/`, `commands/`, `instructions/`). Platform files such as `.opencode/`, `.claude/`, `.cursor/`, `.gemini/`, `.codex/`, `.agents/`, `CLAUDE.md`, `GEMINI.md`, and `opencode.json` are generated by `wf adapter` commands and are never edited by hand. Change the canonical source, then run `node tools/workflow/cli.mjs adapter sync`. Check for drift with `node tools/workflow/cli.mjs adapter check`. Platform capabilities and enforcement limits are documented in `docs/ADAPTERS.md` in the Orchestrix kit.
<!-- orchestrix:end instructions -->
