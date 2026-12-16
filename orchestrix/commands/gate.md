---
name: gate
description: Evaluate the current stage gate and report exactly what passes or blocks it
agent: orchestrator
---

Run `node tools/workflow/cli.mjs gate` and explain the result clearly: which checks passed, which failed and why, and the concrete next action for each failure.

Do not bypass, edit, or work around failed checks. If all checks pass, tell the user the stage is ready and run `node tools/workflow/cli.mjs advance` unless they asked only for a status check.

Additional context from the user: {{args}}
