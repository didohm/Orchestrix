# CLI Reference (`wf`)

Entry point: `node tools/workflow/cli.mjs` (also `npm run wf -- ...`). All commands accept `--root <dir>` before the command to target another project root. Exit codes: `0` success, `1` error/gate failure, `2` `security scan` with unresolved hits.

## State & stage control

| Command | What it does |
| --- | --- |
| `wf init "<name>" [--force]` | Creates `.workflow/state.json`, logs dir, and copies the 7 stage-doc templates. `--force` resets an existing workflow (asks nothing; only use with user permission). |
| `wf status [--json]` | Prints stage checklist, discovery/task/finding/verification counts, last gate result, and next action. `--json` dumps `{state, gate}`. |
| `wf gate` | Evaluates the current stage gate, stores the result in state, prints PASS/FAIL per check. Exit 1 on failure. |
| `wf advance` | Re-evaluates the gate; only if it passes marks the stage `passed`, starts the next stage, and (after Stage 5) writes `docs/workflow/FINAL_REPORT.md` and marks complete. Refuses and exits 1 otherwise. |
| `wf reopen <1-5> --reason "<why>"` | Reopens an earlier stage. The reopened stage becomes `in_progress`, later stages reset to `pending` with cleared gates, current stage becomes the reopened one. Reopening Stage 1 also clears discovery approval. Reopening Stage 2 or earlier clears nothing about tasks except unlocking them for 2 (tasks imported before remain). |
| `wf log "<message>"` | Appends a note/ruling to workflow history. |

## Stage 1 — Discovery

| Command | Notes |
| --- | --- |
| `wf discover show` | List fields and approval status. |
| `wf discover set <field> "<answer>"` | Field key or alias: `purpose`, `brand-name`, `colors`, `pages`, `features`, `design-style`, `dashboard`, `responsiveness`, `target-audience`, `technical-preferences`. Rejects short/placeholder answers. Any change invalidates approval. `brand-name` also updates the project name. |
| `wf discover import <file.json>` | Imports an object of field → answer (or `{ "answers": {...} }`); arrays are joined with commas. |
| `wf discover approve --by "<who>" --evidence "<quote>"` | Records explicit user approval. Requires all 10 concrete answers AND a complete, placeholder-free `docs/workflow/01-discovery.md`. |

Discovery field validation: rejects empty, too-short, or placeholder answers (`TBD`, `TODO`, `placeholder`, `lorem ipsum`, `N/A`, `whatever`, single-token filler like `yes`).

## Stage 2 — Multi-agent plan

| Command | Notes |
| --- | --- |
| `wf plan import <tasks.json>` | Validates and imports tasks, computes waves. Only allowed in Stage 2 and while `tasksLocked` is false. Details: [task schema](../stage-2-multi-agent-planning/references/task-schema.md). |
| `wf task list` | Prints tasks grouped by wave. |

## Stage 3 — Implementation

| Command | Notes |
| --- | --- |
| `wf task start <id>` | `todo`/`blocked` → `in_progress`; all dependencies must be `done`. |
| `wf task submit <id> --evidence "<tests + results>"` | `in_progress` → `review`. Evidence required (≥4 chars). |
| `wf task approve <id> --note "<verdict>"` | `review` → `done`. Requires independent reviewer verdict (≥3 chars). |
| `wf task reject <id> --note "<required changes>"` | `review` → `in_progress`, increments `reviewRounds`. |
| `wf task block <id> --note "<blocker>"` | Any non-done task → `blocked`. |
| `wf verify <kind> "<command>" [--timeout ms]` | Really executes `<command>` from the project root, stores true exit code, duration, output tail, and full log at `.workflow/logs/<id>-stage<N>-<kind>.log`. Kinds: `test`, `build`, `lint`, `typecheck`, `e2e`, `smoke`, `security`, `other`. |

## Stage 4 — Debugging & code audit

| Command | Notes |
| --- | --- |
| `wf finding add --stage 4 --severity <critical\|high\|medium\|low> --category <cat> --title "<t>" --location "<file:line>" --description "<d>" --recommendation "<r>"` | Auto-assigns `AUD-###`. Categories: `bug`, `risk`, `improvement` plus security categories. |
| `wf finding import <file.json> [--stage 4]` | Imports `[...]` or `{ "findings": [...] }`; accepts optional `id` (must match prefix). |
| `wf finding resolve <id> --status <fixed\|false-positive\|accepted-risk> --note "<evidence>"` | `critical` and `high` cannot be `accepted-risk`. Must resolve during the finding's own stage. |
| `wf finding list [--stage 4\|5]` | List findings. |
| `wf tree [--write] [--max-depth N]` | Prints or writes `docs/workflow/PROJECT_TREE.md` (with `<!-- generated-by: wf tree -->` marker and `Generated at: <ISO>` timestamp). Excludes `.git`, `.workflow`, `node_modules`, build/venv caches. Must be regenerated after the final code change of Stage 4. |

## Stage 5 — Security audit

| Command | Notes |
| --- | --- |
| `wf security scan` | Fresh secret/config scan. Never prints or stores matched values — only rule, severity, file:line, redacted preview, and stable `SCAN-<8hex>` id. Writes `.workflow/security-scan.json`; exit 2 if unresolved hits exist. |
| `wf security triage <SCAN-id> --note "<why false positive>"` | Marks a hit as false positive (keyed by fingerprint, so it survives line moves and rescans). Only allowed in Stage 5. |
| `wf security status` | Fresh scan showing OPEN vs TRIAGED without mutating state. |
| `wf finding ... --stage 5` | Track security findings as `SEC-###`. |

Scanner rules: private key blocks; AWS access key ids; GitHub tokens; Anthropic, OpenAI-style, Stripe live, Slack, Google, SendGrid keys; hardcoded JWTs; connection URLs with embedded credentials; quoted hardcoded credential assignments; hardcoded bearer tokens; literal secret env assignments; disabled TLS certificate verification (two rules: env flag or client option); wildcard CORS with credentials; secret-bearing `.env*` files tracked by git or missing from `.gitignore` (contents are never read). Placeholder values in `.env.example`/docs are ignored.

## What each gate checks

| Stage | Checks |
| --- | --- |
| 1 | All 10 discovery fields concrete; `01-discovery.md` complete (required headings, no placeholders, ≥800 meaningful chars); explicit recorded approval. |
| 2 | `ARCHITECTURE.md` and `DESIGN_SYSTEM.md` complete; tasks imported and valid (DAG, agent, unique ids, disjoint same-wave write scopes, non-empty criteria/verify); every task id mentioned in `02-multi-agent-plan.md`; plan doc complete. |
| 3 | Every task `done` with evidence and reviewer note; `03-implementation-report.md` complete and mentions every task id; passing `test` and `build` verification records made during Stage 3. |
| 4 | `04-debug-audit.md` complete and mentions every `AUD-###` id; fresh `PROJECT_TREE.md` (marker + timestamp after Stage 4 started); no unresolved/risk-accepted critical/high audit findings; passing `test`, `build`, and `smoke`/`e2e` records in Stage 4. |
| 5 | `05-security-audit.md` complete and mentions every `SEC-###` id and every triaged `SCAN-###` id; fresh internal scan has zero unresolved hits; no unresolved/risk-accepted critical/high security findings; passing `test` and `smoke`/`e2e` records in Stage 5. |

All "complete" doc checks reject leftover `wf:fill` markers, `{{ }}`, `[INSERT`, `[FILL`, `PLACEHOLDER`, `TBD`, `TODO` tokens, missing required `##` headings, and thin content (min meaningful character counts per artifact).

## Adapters (platform bindings)

Canonical agent, skill, command, and instruction sources live in `orchestrix/`. Platform files are generated from them and must never be edited by hand.

- `wf adapter list [--json]` — list adapters (`opencode`, `claude-code`, `cursor`, `gemini-cli`, `codex`, `generic`), their capabilities, enforcement limits, and install state.
- `wf adapter detect [--json]` — detect platform markers in the project and show installed adapters.
- `wf adapter install <id...|all> [--force]` — render platform files, merge managed blocks and config defaults, and record ownership in `.workflow/adapters.json`. Existing unowned generated files are refused unless `--force` is passed.
- `wf adapter sync [<id...>] [--force]` — re-render installed adapters after canonical changes. Sync is deterministic and idempotent.
- `wf adapter check [--json]` — read-only drift check; exit code 1 when a generated file is missing, modified, invalid, or no longer owned.

Edit `orchestrix/` sources, then run `wf adapter sync`. Check drift with `wf adapter check`. Platform capabilities and enforcement limitations are documented in `docs/ADAPTERS.md`.
