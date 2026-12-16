---
name: debug-audit
description: Execute Stage 4 — run the app, fix defects at root cause, audit code, and generate the project tree
agent: orchestrator
---

Load the `stage-4-debug-audit` skill and run `node tools/workflow/cli.mjs status`. Proceed only if Stage 4 is active; otherwise report what the current stage needs first.

Run the application and smoke/e2e journey, capture defects as `AUD-###` findings and fix them through `debug-engineer` or the owning specialist with regression tests, dispatch the read-only `code-auditor` for a full independent audit, resolve or document every finding, regenerate `docs/workflow/PROJECT_TREE.md` with `wf tree --write`, rerun and record passing test/build/smoke verifications, fill `docs/workflow/04-debug-audit.md`, then `wf gate` and `wf advance`. Critical/high findings must be fixed, not accepted as risk.

Additional context from the user: {{args}}
