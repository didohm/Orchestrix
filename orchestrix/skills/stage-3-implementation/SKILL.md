---
name: stage-3-implementation
description: Use when the workflow is in Stage 3 (Project Implementation). Executes the task plan wave by wave with parallel specialist subagents, an independent review loop, real verification evidence, and integration checks.
---

# Stage 3 — Project Implementation

Enter only after Stage 2 passed. `wf status` shows Stage 3 and `wf task list` shows the locked waves. You coordinate and review; specialist agents write the product code.

## Operating loop (repeat until every task is done)

1. **Find the ready set.** List tasks in the earliest incomplete wave whose dependencies are all `done`. All tasks in the same ready set have disjoint write scopes and can run concurrently.
2. **Write a brief per ready task** at `.workflow/briefs/<id>.md` containing:
   - Goal and task id, the user-approved spec path (`docs/workflow/01-discovery.md`), architecture path, design paths, plan path.
   - Exact task text: description, dependencies, interfaces consumed/produced, acceptance criteria, verify commands.
   - Allowed write scope (`writes` list) and deliverables. State: "Edit only these paths; report BLOCKED if something outside must change."
   - Relevant coding standards from `AGENTS.md`, `references/quality-bar.md`, and the plan.
3. **Dispatch all ready tasks in parallel.** In the same assistant turn, launch the assigned specialist for each ready task (`frontend-engineer`, `backend-engineer`, `database-engineer`, `qa-engineer`, `product-architect`, etc.). Each dispatch says: read `AGENTS.md` and your brief first; do not launch subagents; implement, test, commit nothing outside scope, and return the required status report. Record `wf task start <id>` before/with dispatch. Continue when reports arrive; keep working on briefs/reviews for completed tasks instead of idling.
4. **Handle each implementer report:**
   - `BLOCKED` / `NEEDS_CONTEXT`: clarify or provide the missing interface. If blocked by an earlier task's bug, route the fix to that task's owning engineer. If the plan itself is wrong, record `wf log "<ruling>"`; use `wf task block` if unresolved, and only `wf reopen 2` for a genuine replan.
   - `DONE` / `DONE_WITH_CONCERNS`: inspect the actual diff/files. Confirm changes stay in the write scope and run the task's verify commands yourself (use shell; do not wrap task-level checks in `wf verify` unless they are stage-level checks). If work is incomplete, send it back to the same agent before submitting.
   - On acceptable implementation: `wf task submit <id> --evidence "<what tests/commands ran and their real result>"`.
5. **Review every task independently.** Dispatch `code-auditor` with: task brief path, changed files, acceptance criteria and contracts, and the evidence. It returns `APPROVE`/`REJECT` with spec-compliance and quality verdicts.
   - Approve: `wf task approve <id> --note "<review verdict and key checks>"`.
   - Reject: `wf task reject <id> --note "<concrete required changes>"` and resume the same implementer agent with the findings. Re-submit and re-review. After 3 rejected rounds, record a ruling and either take over the fix via `debug-engineer` with a narrower brief or escalate to the user if truly blocked.
6. **Integrate at the end of each wave.** Run the relevant test suite/build and a quick import/compile check. Fix integration breakage through the owning specialist before starting the next wave. Never start a dependent task before its dependencies are `done`.

Do not dispatch two write tasks with overlapping paths concurrently, even if they look quick. Reviewers are read-only and can run in parallel.

## Technical standards during implementation

- **TDD for behavior:** failing test → run to see it fail → minimal implementation → run to see it pass. Pure configuration/boilerplate may be verified by build/type checks instead.
- TypeScript strict mode if TypeScript is used; avoid `any` unless justified. Follow existing project conventions and the approved stack; no unapproved dependencies.
- Input validation at every boundary, secure defaults (parameterized queries, hashed passwords, HttpOnly cookies, safe headers, no client-exposed secrets), accessible semantic UI with all interactive states, responsive behavior per the design system.
- Secrets only through environment variables, `.env` untracked, `.env.example` with names/placeholders. Never print real secrets in logs or reports.
- Add a README with install/run/test/build commands and a `.gitignore` appropriate to the stack. Keep generated artifacts out of source control.

## Stage 3 exit (gate)

After all tasks are approved:

1. Run full integration verification and record **real** runs:
   ```bash
   node tools/workflow/cli.mjs verify test "<test command>"
   node tools/workflow/cli.mjs verify build "<build command>"
   ```
   If TypeScript/lint is part of the stack, also run and record `typecheck`/`lint` (encouraged, not a gate blocker). Fix failures through specialists and re-run; never record by hand.
2. Fill `docs/workflow/03-implementation-report.md` from the template: summary, every task id with evidence, requirements traceability, verification ids/commands/results, deviations/rulings, known limitations. Remove all `wf:fill` markers.
3. Run `wf gate`. All checks must pass: every task `done` with evidence and review note, report complete and referencing every task id, passing `test` and `build` recorded in Stage 3.
4. Run `wf advance`, then load `stage-4-debug-audit` and continue autonomously.

## Rules

- The orchestrator never writes product code; delegate to the right specialist.
- Never mark a task done without reviewer approval, never fabricate verification output, never edit gate code or `.workflow/state.json` directly.
- Real failures are progress: record them, fix root causes, re-run.
