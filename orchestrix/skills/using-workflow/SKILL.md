---
name: using-workflow
description: Use at the start of every session in this project and whenever the user asks about workflow status, next steps, stage order, gates, resuming work, or how the five-stage process works.
---

# Using the Five-Stage Workflow

This project runs on a gated, evidence-driven delivery workflow. The state machine lives in `.workflow/state.json` and is enforced by `node tools/workflow/cli.mjs` (`wf`). Skills, subagents, and commands are the interface; the CLI is the source of truth.

## Bootstrap (every session)

1. Run `node tools/workflow/cli.mjs status`.
   - If it reports that the workflow is not initialized and the user wants to build something, run `node tools/workflow/cli.mjs init "<project name>"`.
2. Trust `.workflow/state.json` and real command output over memory after compaction or handoff.
3. Load the skill for the current stage and continue from its first incomplete requirement:
   - Stage 1: `stage-1-discovery`
   - Stage 2: `stage-2-multi-agent-planning`
   - Stage 3: `stage-3-implementation`
   - Stage 4: `stage-4-debug-audit`
   - Stage 5: `stage-5-security-audit`

## The five stages

| # | Stage | Goal | Gate requires |
| --- | --- | --- | --- |
| 1 | Interactive Discovery | Structured interview, written spec, explicit user approval | All 10 answers concrete, completed `01-discovery.md`, recorded user approval |
| 2 | Multi-Agent Development | Architecture, design system, delegated task DAG, ownership, contracts | Completed `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `02-multi-agent-plan.md`, valid tasks with no parallel write conflicts |
| 3 | Project Implementation | Parallel specialist waves, TDD, review loop, integration | Every task done with evidence and reviewer approval; passing test and build runs; completed `03-implementation-report.md` |
| 4 | Debugging & Code Audit | Run app, fix defects, audit code, risks/improvements, full tree | Completed `04-debug-audit.md`, fresh tree, passing test/build/smoke runs, no open/risk-accepted critical/high audit findings |
| 5 | Security Audit | Secret/config scan, independent security review, remediation | Completed `05-security-audit.md`, clean gate scan (or documented false positives), passing test and smoke/e2e, no open/risk-accepted critical/high security findings |

There is no skipping. `wf advance` re-evaluates the current gate, refuses on any failure, and is the only way to move forward. Stage 1 approval is the only approval that can be given for the whole run; after that, operate autonomously unless a genuine blocker appears.

## CLI quick reference

All commands: `node tools/workflow/cli.mjs <command>` (or `npm run wf -- <command>`).

- `init "<name>" [--force]` — create state + templates.
- `status [--json]` — stage, blockers, next action; `gate` evaluates the current gate; `advance` locks a passing stage and starts the next.
- `reopen <stage> --reason "<why>"` — roll back to an earlier stage when new facts invalidate it.
- `log "<message>"` — record a decision/ruling in history.
- `discover show | set <field> "<value>" | import <file.json> | approve --by "<who>" --evidence "<quote>"`.
- `plan import <tasks.json>` — validate/import tasks; `task list`.
- `task start|submit|approve|reject|block <id> ...` — Stage 3 review loop.
- `verify <kind> "<command>"` — run a real command, store true exit code + log; kinds: test, build, lint, typecheck, e2e, smoke, security, other.
- `finding add|import|resolve|list` — Stage 4/5 findings (`AUD-###`, `SEC-###`).
- `security scan | triage <SCAN-id> --note "<why>" | status`.
- `tree [--write] [--max-depth N]`.

## Hard rules

- Never edit `.workflow/state.json` or gate code by hand to bypass checks. If a gate fails, finish the work it names.
- Only the orchestrator runs state-changing `wf` commands. Subagents edit only their assigned files.
- Evidence must be real: run the command, quote the actual exit/result, never fabricate findings, reviews, or approvals.
- Do not print secrets. Reports use redacted file:line references.
- Critical/high findings in Stages 4–5 must be fixed (or proven false positive); they cannot be accepted as risk.
- If workflow artifacts are missing for the current stage, create them from the templates in `tools/workflow/templates/` rather than skipping the stage.

## Output conventions

Keep the user informed at stage boundaries: what passed, the evidence, and what happens next. Link `docs/workflow/FINAL_REPORT.md` and `docs/workflow/PROJECT_TREE.md` at completion. Detailed gate and quality rules live in `references/cli-reference.md` and `references/quality-bar.md`.
