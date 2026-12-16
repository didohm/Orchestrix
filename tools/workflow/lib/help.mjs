export const HELP = `Orchestrix (wf) — five gated stages across any agent platform, never skipped

USAGE
  wf <command> [options]        (also: npm run wf -- <command>)

GLOBAL
  --root <dir>                  Operate on another project root (default: this project)
  --help, --version

ADAPTERS (canonical sources in orchestrix/, ownership in .workflow/adapters.json)
  adapter list [--json]              Show supported adapters, capabilities, and install state
  adapter detect [--json]            Detect platform markers and installed adapters
  adapter install <id...|all> [--force]   Generate platform files and record ownership
  adapter sync [<id...>] [--force]   Re-render installed adapters after canonical changes
  adapter check [--json]             Verify generated files match canonical sources
                                     ids: opencode, claude-code, cursor, gemini-cli, codex, generic

STAGE COMMANDS
  init "<name>" [--force]       Initialize .workflow/state.json and stage document templates
  status [--json]               Show stage progress, gate readiness, blockers, and next action
  gate                          Evaluate the current stage gate and record the result
  advance                       Pass the current gate and move to the next stage (never skips)
  reopen <stage> --reason "<why>"   Reopen an earlier stage; later stages reset to pending
  log "<message>"               Append a decision/ruling note to workflow history

STAGE 1 — INTERACTIVE DISCOVERY
  discover show
  discover set <field> "<answer>"      purpose, brand-name, colors, pages, features,
                                       design-style, dashboard, responsiveness,
                                       target-audience, technical-preferences
  discover import <answers.json>
  discover approve --by "<who>" --evidence "<explicit user approval>"

STAGE 2 — MULTI-AGENT DEVELOPMENT
  plan import <tasks.json>      Validate task DAG, write scopes, agents, waves; lock at gate pass
  task list                     Show tasks grouped by execution wave

STAGE 3 — PROJECT IMPLEMENTATION
  task start <id>               todo/blocked -> in_progress (dependencies must be done)
  task submit <id> --evidence "<tests run and results>"
  task approve <id> --note "<review verdict>"    review -> done
  task reject <id> --note "<required changes>"   review -> in_progress
  task block <id> --note "<blocker>"
  verify <kind> "<command>"     Execute a real command; record exit code + log.
                                kinds: test, build, lint, typecheck, e2e, smoke, security, other

STAGE 4 — DEBUGGING & CODE AUDIT
  finding add --stage 4 --severity <critical|high|medium|low> --category <cat>
              --title "<t>" --location "<file:line>" --description "<d>" --recommendation "<r>"
  finding import <findings.json> [--stage 4|5]
  finding resolve <id> --status <fixed|false-positive|accepted-risk> --note "<evidence>"
  finding list [--stage 4|5]
  tree --write [--max-depth N]  Generate docs/workflow/PROJECT_TREE.md (--write) or print tree

STAGE 5 — SECURITY AUDIT
  security scan                 Secret/config scan (values redacted); writes .workflow/security-scan.json
  security triage <SCAN-id> --note "<why false positive>"

EXAMPLES
  wf discover set brand-name "Acme"
  wf plan import .workflow/tasks.json
  wf verify test "npm test"
  wf finding import .workflow/audit-findings.json
  wf tree --write
  wf security scan
`;
