---
name: discover
description: Start or continue Stage 1 — structured interactive discovery interview and approval gate
agent: orchestrator
---

Load the `stage-1-discovery` skill and run `node tools/workflow/cli.mjs status`.

Run or continue the structured discovery interview for the user's project, covering all 10 required areas (purpose, brand name, colors, pages, features, design style, dashboard requirements, responsiveness, target audience, technical preferences) using clear, grouped questions. Record answers with `node tools/workflow/cli.mjs discover ...` as they are confirmed.

Do not create application code, scaffolding, or install dependencies. Once all areas are concrete, fill `docs/workflow/01-discovery.md`, present the specification to the user, and wait for explicit approval before recording `wf discover approve` and advancing.

Additional context from the user: {{args}}
