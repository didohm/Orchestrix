---
name: implement
description: Execute Stage 3 — implement the task plan wave by wave with specialist subagents, reviews, and verification
agent: orchestrator
---

Load the `stage-3-implementation` skill and run `node tools/workflow/cli.mjs status`. Proceed only if Stage 3 is active; otherwise report what the current stage needs first.

Execute the locked task plan wave by wave: write briefs, dispatch ready specialists concurrently only where write scopes are disjoint, review each submitted task with `code-auditor`, approve or reject with notes, integrate each wave, record real `wf verify` runs for test and build, fill `docs/workflow/03-implementation-report.md`, then `wf gate` and `wf advance`. The orchestrator never writes product code itself.

Additional context from the user: {{args}}
