# Task Schema & Import Validation

`wf plan import <file>` accepts either `[ ...tasks ]` or `{ "tasks": [ ...tasks ] }`. Each task:

| Field | Required | Rules |
| --- | --- | --- |
| `id` | yes | `^[A-Za-z][A-Za-z0-9_-]{0,31}$`, unique. Short ids like `T01`, `API-2` work well. |
| `title` | yes | Short imperative name. |
| `description` | yes | What to build/change, self-contained enough for one specialist. |
| `agent` | yes | One of `product-architect`, `ui-ux-designer`, `database-engineer`, `backend-engineer`, `frontend-engineer`, `qa-engineer`, `debug-engineer`. Never `orchestrator`, `code-auditor`, or `security-auditor`. |
| `dependencies` | recommended | Array of existing task ids; must be acyclic and not self-referencing. |
| `writes` | yes | Non-empty array of clean project-relative paths/directories. Trailing `/**` optional; `..`, absolute paths, drive letters, and non-trailing wildcards are rejected. |
| `deliverables` | recommended | Concrete output files/artifacts. |
| `interfaces` | optional | Contracts produced/consumed (API routes, shapes, component props, tables, env names). |
| `acceptance` | yes | Non-empty array of measurable, testable criteria. |
| `verify` | yes | Non-empty array of commands that prove the task works. |

## Waves and ownership

- Wave of a task = `1 + max(wave of each dependency)`; no dependencies → wave 1.
- Tasks in the same wave are meant to run **in parallel**.
- The importer rejects any two same-wave tasks whose write scopes overlap. Two scopes overlap when they are equal or one is an ancestor directory of the other (`src/app` overlaps `src/app/page.tsx`; `src/app` does not overlap `src/application`). Use `src/app/**` style for whole directories.
- To sequence work on the same files, make one task depend on the other (they then land in different waves) or split ownership.

## Example

```json
{
  "tasks": [
    {
      "id": "T01",
      "title": "Database schema and repository",
      "description": "Create the SQLite schema for projects and tasks, migration runner, seed script, and typed repository functions.",
      "agent": "database-engineer",
      "dependencies": [],
      "writes": ["db/**", "server/data/**"],
      "deliverables": ["db/schema.sql", "server/data/repository.ts"],
      "interfaces": "projects(id, name, status, due_date); tasks(id, project_id, title, done)",
      "acceptance": ["Migration creates all tables from an empty database", "Repository tests cover CRUD and validation errors"],
      "verify": ["npm test -- server/data"]
    },
    {
      "id": "T02",
      "title": "Design tokens and app shell",
      "description": "Implement the design tokens, global styles, responsive navigation shell, and focus-visible styles from the design system.",
      "agent": "frontend-engineer",
      "dependencies": [],
      "writes": ["src/styles/**", "src/components/layout/**"],
      "deliverables": ["src/styles/tokens.css", "src/components/layout/AppShell.tsx"],
      "interfaces": "CSS custom properties named --color-*, --space-*, --radius-* as specified in docs/design/DESIGN_SYSTEM.md",
      "acceptance": ["Tokens match DESIGN_SYSTEM.md values", "Shell collapses navigation below 768px with 44px touch targets"],
      "verify": ["npm test -- src/components/layout"]
    },
    {
      "id": "T03",
      "title": "Project API endpoints",
      "description": "Implement validated REST endpoints for projects and tasks on top of the repository.",
      "agent": "backend-engineer",
      "dependencies": ["T01"],
      "writes": ["server/api/**", "server/app.ts"],
      "deliverables": ["server/app.ts", "server/api/projects.ts"],
      "interfaces": "GET/POST /api/projects, GET/PATCH/DELETE /api/projects/:id, GET/POST /api/projects/:id/tasks",
      "acceptance": ["Invalid bodies return 400 with a consistent error shape", "Unknown ids return 404", "Endpoint tests pass"],
      "verify": ["npm test -- server/api"]
    },
    {
      "id": "T04",
      "title": "End-to-end smoke test",
      "description": "Add a repeatable smoke test that starts the app, creates a project through the UI/API, and sees it on the dashboard.",
      "agent": "qa-engineer",
      "dependencies": ["T02", "T03"],
      "writes": ["tests/**", "scripts/smoke.*"],
      "deliverables": ["tests/smoke.spec.ts"],
      "interfaces": "Uses seeded demo data; exits non-zero on failure",
      "acceptance": ["Smoke run passes against a production build", "Failure artifact prints failing step"],
      "verify": ["npm run smoke"]
    }
  ]
}
```

## Stage lifecycle

Imported tasks are created as `todo`. Only in Stage 3:

```
todo | blocked --(wf task start, deps done)--> in_progress
in_progress --(wf task submit --evidence)--> review
review --(wf task approve --note)--> done
review --(wf task reject --note)--> in_progress   (increments reviewRounds)
any non-done --(wf task block --note)--> blocked
```

After Stage 2 passes the plan is locked (`state.tasksLocked`); `wf reopen 2 --reason "..."` is required to replan.
