---
name: multi-agent-plan
description: Execute Stage 2 — architecture, design system, and multi-agent task plan with ownership and validation
agent: orchestrator
---

Load the `stage-2-multi-agent-planning` skill and run `node tools/workflow/cli.mjs status`. Proceed only if Stage 2 is active; if Stage 1 is still active, stop and say so.

Run the Stage 2 workflow: dispatch `product-architect` and `ui-ux-designer` (and `database-engineer` / `qa-engineer` if relevant) in parallel for docs and proposals only, consolidate `docs/ARCHITECTURE.md`, `docs/design/DESIGN_SYSTEM.md`, `docs/workflow/02-multi-agent-plan.md`, and `.workflow/tasks.json`, import with `wf plan import`, then `wf gate` and `wf advance`. Do not write product code in this stage.

Additional context from the user: {{args}}
