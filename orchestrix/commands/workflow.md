---
name: workflow
description: Run or resume the five-stage gated workflow; shows status and continues from the current stage
agent: orchestrator
---

Load the `using-workflow` skill, then run `node tools/workflow/cli.mjs status` and follow its next action.

Context from the user: {{args}}

Rules:
- If the workflow is complete, summarize `docs/workflow/FINAL_REPORT.md` and stop.
- If Stage 1 is active and discovery is incomplete, continue the structured interview from the missing fields. Do not write application code before explicit approval is recorded.
- Otherwise load the skill for the current stage and continue autonomously from the first incomplete requirement.
