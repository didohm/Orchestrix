---
name: stage-5-security-audit
description: Use when the workflow is in Stage 5 (Security Audit). Scans the entire project for exposed API keys, secrets, credentials, insecure configurations and vulnerabilities, fixes them, produces a detailed redacted report with recommended fixes, and completes the workflow.
---

# Stage 5 — Security Audit

Enter only after Stage 4 passed. This is the final gate: the whole project is scanned for exposed secrets and insecure configuration, reviewed independently for vulnerabilities, remediated, re-verified, and documented. **Never print, paste, or store raw secret values** — use `SCAN-xxx`/`SEC-xxx` ids, file:line references, and redacted descriptions.

## Step 1 — Automated secret & configuration scan

```bash
node tools/workflow/cli.mjs security scan
```

- Scans every project text file (excluding `.git`, `.workflow`, `node_modules`, build outputs, lockfiles, binaries) for private keys, cloud/API tokens, JWTs, credentialed database URLs, hardcoded credential assignments, literal secret environment assignments, disabled TLS verification, wildcard-CORS-with-credentials.
- Real `.env` files are **never read**; they are flagged only when tracked by git or not covered by `.gitignore`.
- Each hit has a stable `SCAN-<8hex>` id, severity, rule, file:line, and redacted preview. Results are stored in `.workflow/state.json` and `.workflow/security-scan.json`.
- If the scan exits non-zero (code 2), there are unresolved hits. For each hit decide:
  - **Real secret or risky config** → remove it from source, load it from an environment variable not committed to git, add `.env` (and variants) to `.gitignore`, keep `.env.example` with placeholder values only, and record a `SEC-xxx` finding if it is a code/config issue (`wf finding add --stage 5 ...`). Rotate any credential that was ever committed or shared — code removal alone does not revoke it; note rotation as an owner action in Residual Risk.
  - **Genuine false positive** (documentation example, test fixture assembled at runtime, etc.) → triage with a specific note:
    ```bash
    node tools/workflow/cli.mjs security triage <SCAN-id> --note "<why this is not a secret>"
    ```
- Fix real hits first, then rescan. A finding that remains after remediation would be a lie — re-run `wf security scan` until only triaged false positives remain.

## Step 2 — Independent security review

Dispatch the read-only **`security-auditor`** subagent with: paths to `AGENTS.md`, discovery spec, architecture, plan, implementation report, debug/audit report, `.workflow/security-scan.json`, manifests/lockfiles, and the source tree. Ask it to perform the full audit per its output contract: threat model, secrets, auth/sessions, authorization/IDOR, input/output handling (injection, XSS, CSRF, SSRF, path traversal, uploads), configuration (headers, CORS, TLS, debug/errors, cookies), data exposure/privacy, dependency review, and abuse/rate limiting.

Do not let it open real `.env` files or print values. Save its findings array to `.workflow/security-findings.json` and import:

```bash
node tools/workflow/cli.mjs finding import .workflow/security-findings.json --stage 5
```

Also consider running the ecosystem dependency audit if available (`npm audit --audit-level=high`, `pip-audit`, etc.) and record real results. Report unavailable checks honestly as limitations.

## Step 3 — Remediate

- **Critical / high** findings must be fixed (or proven false positive with evidence) — they cannot be `accepted-risk`. Route fixes to the owning specialist or `debug-engineer`; fixes must stay within the codebase and add regression tests where behavior changes.
- Medium findings: fix when feasible; otherwise `accepted-risk` with a concrete, honest note. Low findings: document with a plan.
- After each fix and re-verification:
  ```bash
  node tools/workflow/cli.mjs finding resolve <SEC-id> --status fixed --note "<what changed + evidence>"
  ```
- Re-run the scanner after fixes (`wf security scan`) to confirm secrets are gone. If a previously committed secret is still present in git history, note that history rewrite and credential rotation are required owner follow-ups.

## Step 4 — Re-verify and report

1. Run and record post-fix verifications (these must pass in Stage 5):
   ```bash
   node tools/workflow/cli.mjs verify test "<test command>"
   node tools/workflow/cli.mjs verify smoke "<smoke or e2e command>"
   ```
   Also record `build`/`security`/`lint` where useful (encouraged, not required).
2. Fill `docs/workflow/05-security-audit.md` from the template — keep every required heading, remove all `wf:fill` markers. It must include:
   - Executive summary and overall risk rating; finding counts by severity/status.
   - Scope, tools actually run, and limitations.
   - Threat model (assets, actors, trust boundaries, abuse cases).
   - **Findings** section documenting **every `SEC-###` id and every triaged `SCAN-###` id** with severity, category, location, redacted evidence, impact, remediation, status. Never include raw secrets.
   - Secrets & credentials handling, `.gitignore` coverage, `.env.example` names only, rotation guidance.
   - Dependency & configuration review.
   - Prioritized Recommended Fixes for all findings, including deferred medium/low.
   - Remediation Status and post-fix scan/verification results.
   - Residual Risk and owner follow-ups.
3. Run `wf gate`. It re-scans the project fresh and requires: complete report, all finding/triaged-scan ids documented, zero unresolved scan hits, no open/risk-accepted critical/high security findings, and passing test + smoke/e2e records in Stage 5.
4. Run `wf advance`. This marks the workflow **complete**, records history, and generates `docs/workflow/FINAL_REPORT.md`.

## Step 5 — Deliver

Present a concise final summary to the user: overall security risk, critical/high issues fixed, scan result, verification evidence, residual risks/owner actions (rotation, hosting hardening), and links to:

- `docs/workflow/FINAL_REPORT.md`
- `docs/workflow/05-security-audit.md`
- `docs/workflow/PROJECT_TREE.md`

If a critical/high finding cannot be fixed within the project (for example an external credential that must be rotated by the owner), state it clearly as a blocking residual risk; the automated gate requires the finding itself to be closed, so use `false-positive` only for provably non-issues and never mislabel a live risk as fixed.

## Severity guide

- **critical** — live secret exposed, auth bypass, remote code execution, sensitive data breach.
- **high** — exploitable vulnerability with meaningful impact, XSS/stored injection, IDOR, insecure TLS/CORS, committed `.env`.
- **medium** — weakness requiring specific conditions or defense-in-depth gap.
- **low** — hardening improvement or informational issue.
