---
name: advance
description: Pass the current stage gate and advance to the next stage (refuses if any gate check fails)
agent: orchestrator
---

Run `node tools/workflow/cli.mjs advance`.

If it refuses, show the failed gate checks and complete them in the proper way for the current stage before retrying. If it succeeds, load the skill for the new current stage and continue working autonomously without asking the user to re-confirm, unless a genuine blocker or destructive action requires them.

Additional context from the user: {{args}}
