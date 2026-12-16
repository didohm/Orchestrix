---
name: stage-2-multi-agent-planning
description: Use when the workflow is in Stage 2 (Multi-Agent Development). Turns the approved discovery spec into architecture, a design system, a delegated task DAG with ownership and contracts, and imports the validated plan.
---

# Stage 2 — Multi-Agent Development Planning

Enter only when Stage 1 has passed (`wf status` shows Stage 2 in progress). In this stage the team turns an approved specification into a parallel execution plan. No product code is written yet.

## Step 1 — Dispatch design work in parallel

Write short briefs under `.workflow/briefs/` if helpful, then launch independent specialists **in one turn** so they run concurrently:

- **`product-architect`** → writes `docs/ARCHITECTURE.md` and returns a task decomposition proposal (components, data model, interfaces, runtime, quality attributes).
- **`ui-ux-designer`** → writes `docs/design/DESIGN_SYSTEM.md` and `docs/design/PAGE_SPECS.md`, returns frontend task suggestions.
- **`database-engineer`** (only if persistence, auth, or stored state is in scope) → reads the discovery spec and proposes schema, migrations, seed data, and data-layer tasks in its final message. Do not let it write app code in Stage 2.
- **`qa-engineer`** (optional when the test strategy is non-trivial) → proposes the test matrix and smoke/e2e journey in its final message.

Give each specialist: the path `docs/workflow/01-discovery.md`, its deliverable paths, the write boundary (`docs/**` only, except orchestrator writes), and a request to return task proposals in the [task schema](references/task-schema.md). Wait for all reports; do not let parallel writers touch the same file.

## Step 2 — Consolidate the plan

Read the returned reports and docs. As orchestrator, write:

1. **`docs/workflow/02-multi-agent-plan.md`** from the template — all required headings with concrete content:
   - Architecture Summary, Agent Roster & Ownership, Task Breakdown, Interface Contracts, Parallel Execution Waves, Coding Standards, Test Strategy, Integration & Review Gates, Requirement Traceability.
   - The Task Breakdown and waves must match the imported tasks exactly; every task id must appear in the document.
2. **`.workflow/tasks.json`** — the consolidated task list (`{ "tasks": [ ... ] }`). Resolve overlaps between proposals, remove duplicate or vague tasks, and add missing "vertical" integration/QA tasks.

### Task rules (machine-validated by `wf plan import`)

- Required fields per task: `id`, `title`, `description`, `agent`, `dependencies`, `writes`, `acceptance`, `verify`. Recommended: `deliverables`, `interfaces`.
- `agent` must be one of: `product-architect`, `ui-ux-designer`, `database-engineer`, `backend-engineer`, `frontend-engineer`, `qa-engineer`, `debug-engineer`.
- `writes` are clean project-relative files or directories ending in `/**`. No `..`, no absolute paths, no wildcards in the middle.
- Dependencies must exist and be acyclic. Waves are computed automatically: wave = 1 + max(dependency waves).
- **No overlapping write scopes inside the same wave.** If two tasks touch the same path, add a dependency to sequence them or split ownership cleanly.
- Every task has measurable `acceptance` criteria and at least one runnable `verify` command. No `TBD`/`TODO`/"handle edge cases".
- Right-size: the smallest unit one specialist can finish and a reviewer can meaningfully accept or reject. Fold setup into the deliverable that needs it.

### Coverage checklist

Before importing, confirm tasks cover: every page; every must-have feature; dashboard (or explicit non-goal); responsive states; accessibility; design tokens/UI; data model & seed; API/validation; auth/permissions if in scope; automated tests; smoke/e2e journey; README/run instructions; and a final integration/QA task. Map each requirement to task ids in the traceability section.

## Step 3 — Import, gate, advance

```bash
node tools/workflow/cli.mjs plan import .workflow/tasks.json
node tools/workflow/cli.mjs task list
node tools/workflow/cli.mjs gate
node tools/workflow/cli.mjs advance
```

- If `plan import` fails, fix the exact validation error; never weaken task criteria to pass.
- `wf gate` must show all green: architecture, design system, valid tasks, every task id in the plan, plan document complete.
- On pass, `advance` locks the task list. If a real plan defect appears later, use `wf reopen 2 --reason "<why>"`, re-import, and re-gate.
- After advancing, load `stage-3-implementation` and start Wave 1 autonomously.

## Anti-patterns

- Sequentializing everything into one giant task (no parallelism) or creating overlapping parallel tasks (conflicts).
- Tasks owned by "orchestrator" or "team" instead of a named specialist agent.
- Planning features the user did not approve (scope creep) or omitting verification commands.
- Letting design specialists write application code during Stage 2.
