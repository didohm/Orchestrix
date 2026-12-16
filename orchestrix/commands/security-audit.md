---
name: security-audit
description: Execute Stage 5 — scan for secrets and vulnerabilities, remediate, report, and complete the workflow
agent: orchestrator
---

Load the `stage-5-security-audit` skill and run `node tools/workflow/cli.mjs status`. Proceed only if Stage 5 is active; otherwise report what the current stage needs first.

Run `wf security scan`, fix or triage every hit, dispatch the read-only `security-auditor` for an independent review, import and remediate findings (critical/high must be fixed or proven false positive), rerun `wf verify test` and `wf verify smoke`/`e2e`, re-scan, fill `docs/workflow/05-security-audit.md` (redacted only — never include real secrets), then `wf gate` and `wf advance` to generate `docs/workflow/FINAL_REPORT.md`. Present the final delivery summary.

Additional context from the user: {{args}}
