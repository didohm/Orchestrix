# Quality Bar & Review Rules

These rules apply to every specialist. Stage skills explain *what* to do; this file is the shared standard for *how good* the work must be. Inspired by evidence-driven, red/green/refactor and root-cause debugging practice.

## 1. Requirements and scope

- The approved `docs/workflow/01-discovery.md` is the contract. Nothing unapproved gets built; nothing approved is silently dropped. If reality forces a deviation, state it in the report and let the orchestrator record a ruling (`wf log`).
- Every finding, defect, or review note must point to a real `file:line` or command output. No invented issues, no invented fixes, no fabricated test results.
- Stay inside your assigned write scope. If a required change lies outside it, stop and report `BLOCKED` with the exact path and reason.

## 2. Implementation standards

- **Test-first for behavior:** write a failing test that captures the contract, watch it fail, implement the minimal change, watch it pass. Configuration/boilerplate may rely on build/type checks instead.
- **Simplicity first:** the smallest clear solution that meets the acceptance criteria. No speculative abstraction, no unrequested dependencies, no drive-by refactors.
- **Validation at boundaries:** validate external input (shape, type, range, required fields) where it enters the system; return consistent errors; never leak stack traces or internal messages to clients.
- **Security by default:** parameterized queries, hashed passwords with a slow algorithm, HttpOnly/SameSite/Secure cookies, server-side authorization on every protected route and object, safe headers, no wildcard CORS with credentials, no secrets in source/client bundles/logs. Secrets come from env vars; `.env` stays untracked; `.env.example` holds names with placeholder values only.
- **Accessibility:** semantic HTML, landmarks, labelled inputs, visible `:focus-visible` styles, keyboard-operable controls, ≥4.5:1 body-text contrast, non-color cues, reduced-motion support, 44px minimum touch targets.
- **Responsiveness:** honor the approved breakpoints in `docs/design/DESIGN_SYSTEM.md`; cover loading, empty, and error states.
- **Clean code:** naming matches domain and project conventions; no dead code, debug prints, or commented-out blocks; error handling is explicit, not swallowed.
- **Docs:** README explains install, run, test, build, environment variables (names only), and smoke verification accurately.

## 3. Verification rules

- Run the real command. Quote exact command, pass/fail counts, and exit code.
- Never weaken, skip, or delete a failing test to get green; never widen timeouts to hide races; never mock away the behavior under test.
- Stage-level verification goes through `wf verify <kind> "<command>"`, which records the true exit code and full log. Task-level checks may be run directly and quoted in `--evidence`.
- After fixing a defect: regression test first → minimal fix → full relevant suite + smoke path.

## 4. Review & defect handling

- Independent reviewer (`code-auditor`) gives separate verdicts for **spec compliance** and **code quality**, with `APPROVE` or `REJECT`. Any failed acceptance criterion or critical/high issue → `REJECT` with concrete required changes.
- Implementers address every rejection point, resubmit with fresh evidence, and are re-reviewed (new reviewer pass). After 3 rejected rounds, the orchestrator records a ruling and either re-briefs with `debug-engineer` or escalates.
- Debugging follows four phases: reproduce and trace to root cause → compare with working patterns → state one hypothesis and test it minimally → failing regression test, minimal fix, verify. After 3 failed fix attempts, escalate the architectural question instead of stacking patches.
- Severity: **critical** = crash/data loss/blocked core flow or breach; **high** = major feature broken, serious correctness/accessibility failure, or exploitable weakness; **medium** = edge case or notable risk with workaround; **low** = polish/optional improvement. Critical/high findings in Stages 4–5 must be fixed or proven false positive — never `accepted-risk`.

## 5. Reporting format

Specialists finish with the status header their agent file requires (`STATUS: DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED`), files changed, exact verification commands + real results, a concise summary, and concerns/follow-ups. Reviewers return `VERDICT: APPROVE | REJECT | AUDIT_COMPLETE` plus structured findings JSON with **no raw secrets**.
