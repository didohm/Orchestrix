---
name: stage-4-debug-audit
description: Use when the workflow is in Stage 4 (Debugging & Code Audit). Runs the application, finds and fixes defects at root cause, performs an independent code audit, records risks/improvements, and generates the complete project tree.
---

# Stage 4 — Debugging & Code Audit

Enter only after Stage 3 passed. Stage 4 proves the application actually runs and holds up under independent inspection. Every check in this stage must be backed by command output or code evidence.

## Step 1 — Run the application and verify runtime

1. Read `README.md`, `package.json` (or equivalent manifest), and `docs/workflow/03-implementation-report.md` to find install/build/start/test/smoke commands.
2. Build and test: `wf verify test "<cmd>"` and `wf verify build "<cmd>"`. If the app needs a server, start it in the background (record URL/port and PID), wait for readiness by polling the port/health endpoint with a bounded timeout, then exercise the critical user journey with a repeatable smoke/e2e command:
   `wf verify smoke "<cmd>"` (or `e2e`). If no smoke script exists, have `qa-engineer` add one under the test scope (`tests/` / `scripts/` only) that exits non-zero on failure.
3. Probe error paths and key pages/endpoints (HTML renders, API responds, validation rejects bad input, auth/authorization if in scope, no console/server stack traces on normal flows). Inspect browser/server console logs for errors. Stop any server you started.
4. Every runtime defect goes into the registry:
   ```bash
   wf finding add --stage 4 --severity <critical|high|medium|low> --category bug \
     --title "<specific defect>" --location "<file:line>" --description "<symptom + impact>" --recommendation "<fix>"
   ```
   Diagnose before fixing: use `debug-engineer` with the four-phase root-cause process (reproduce → trace → single hypothesis → failing regression test → minimal fix → verify). Never hide failures with retries, timeouts, skipped tests, or weakened checks. After verifying a fix, run `wf finding resolve <id> --status fixed --note "<fix + regression evidence>"`.
5. If 3 fix attempts fail on the same issue, stop and reassess architecture with `debug-engineer`; log the decision with `wf log`.

## Step 2 — Independent code audit

1. Dispatch `code-auditor` (read-only) with paths to: discovery spec, `docs/ARCHITECTURE.md`, `docs/design/DESIGN_SYSTEM.md`, the plan, implementation report, source tree, test commands, and current `wf status`. Ask for a full audit per its output contract (spec completeness, correctness, error handling, validation, tests, accessibility, responsiveness, performance, maintainability, dead code, docs accuracy).
2. Save returned findings to `.workflow/audit-findings.json` and import them:
   `wf finding import .workflow/audit-findings.json --stage 4`
   Do not soften or delete findings to make the gate green. If a finding is wrong, resolve it as `false-positive` with a technical note citing evidence.
3. Remediate all **critical** and **high** findings through the owning specialist or `debug-engineer`, adding regression tests. Fix medium bugs where reasonable; medium improvements/risks may be `accepted-risk` with a clear note; low items may be documented with a plan. Resolve fixed items with `wf finding resolve <id> --status fixed --note "<what changed + verification>"`.
4. Quick wins among improvements may be implemented now; defer the rest explicitly in `04-debug-audit.md` under Improvements and Risks.

## Step 3 — Regenerate the complete project tree

After the final code change of this stage:

```bash
node tools/workflow/cli.mjs tree --write
```

This writes `docs/workflow/PROJECT_TREE.md` with a timestamp and excludes only generated/dependency/VCS folders (`.git`, `.workflow`, `node_modules`, build outputs). The gate rejects a stale tree, so run it again after any later edit.

## Step 4 — Final verification, report, gate

1. Rerun **after all fixes**: `wf verify test "<cmd>"`, `wf verify build "<cmd>"`, `wf verify smoke "<cmd>"` (or e2e). All must pass in Stage 4; the gate checks these three groups.
2. Fill `docs/workflow/04-debug-audit.md` from the template with every required section: how the app was run, runtime errors found/fixed, defects table with every `AUD-###` id, code-audit summary and verdict, remaining risks, improvements, link to `PROJECT_TREE.md`, and final verification ids/results. Every audit finding id must appear. Remove all `wf:fill` markers.
3. Run `wf gate`; it must be fully green (report, fresh tree, no open/risk-accepted critical/high audit findings, all finding ids documented, test + build + smoke/e2e passing in Stage 4).
4. Run `wf advance`, then load `stage-5-security-audit` and continue autonomously.

## Severity guide

- **critical** — crash, data loss, security breach, or core flow impossible.
- **high** — major feature broken, serious correctness/accessibility failure, or exploitable weakness.
- **medium** — edge-case bug or notable risk with a workaround.
- **low** — polish or optional improvement.

Only critical and high findings block the gate; do not relabel them to bypass review.
