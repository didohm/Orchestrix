---
name: stage-1-discovery
description: Use when the workflow is in Stage 1 (Interactive Discovery), or when the user describes a new project, feature set, brand, pages, dashboard, or technical preferences. Runs the structured interview and hard approval gate before any code is written.
---

# Stage 1 — Interactive Discovery

**Hard rule:** no product code, scaffolding, dependency installation, or app files until the user explicitly approves the written discovery specification and approval is recorded with `wf discover approve`. Reading the workspace is allowed. This is a conversation stage, not an implementation stage.

Run `node tools/workflow/cli.mjs status` first. If Stage 1 already passed, load `stage-2-multi-agent-planning` instead.

## Required areas (all 10 must be concrete)

| CLI field | What "clear" means |
| --- | --- |
| `purpose` | The product, the problem it solves, and what success looks like |
| `brandName` | The brand/product name (updates the project name) |
| `colors` | A palette direction with concrete colors/hex values and usage intent |
| `pages` | Every required page/screen and its purpose |
| `features` | Must-have features, nice-to-haves, and explicit non-goals |
| `designStyle` | Minimalist, modern, or a specific blend, plus any visual constraints |
| `dashboard` | Dashboard users, content/actions/states — or an explicit "no dashboard needed" |
| `responsiveness` | Required devices/breakpoints and mobile-specific behavior |
| `targetAudience` | Primary/secondary users, their context and technical comfort |
| `technicalPreferences` | Stack, hosting, storage, auth, integrations, constraints, test/build expectations |

Never accept `TBD`, `TODO`, "whatever you think" without turning it into a concrete proposal the user confirms. If the user gives permission to decide, propose specific defaults, record them, and ask them to confirm in the approval pass.

## Interview protocol

Ask in structured rounds, not one random question at a time and not a 10-part wall of text. If a structured question tool is available, use it; otherwise send numbered questions. Adapt to what the user already told you; skip anything already unambiguous.

**Round 1 — Product & brand**
1. Purpose: what are we building, what problem does it solve, and what does success look like?
2. Audience: who is the primary user, who else uses it, and on what devices?
3. Brand: what is the brand name and personality/voice?
4. Design style: minimalist, modern, or a blend — any references or anti-patterns to avoid?
5. Pages & features: which pages are needed, which capabilities are must-have, and what is explicitly out of scope?

**Round 2 — Experience & technical**
6. Colors: preferred palette/hex values, or should I propose a palette that fits the brand and style? (If proposing, give hex values, semantic roles, and contrast intent.)
7. Dashboard: is a dashboard needed? If yes, who uses it, what should it show/let them do, and what states matter? If no, state that explicitly.
8. Responsiveness: which breakpoints/devices must be supported, and what must change on mobile?
9. Technical preferences: stack, framework, storage/database, auth, hosting, integrations, and any hard constraints. If the user has no preference, propose a concrete lightweight stack and test/build commands.
10. Quality bar: any existing code/assets/brand guidelines, and target delivery expectations (tests, accessibility, performance).

Record answers as you go with `wf discover import .workflow/discovery.json` (preferred for batches) or `wf discover set <field> "<answer>"`. Changing an answer invalidates any earlier approval automatically.

## Playback and specification

1. Reflect the answers back in a concise summary: what the product is, for whom, the visual direction, pages/features, dashboard, responsiveness, and stack. Invite corrections on anything you filled in as a proposal.
2. Fill `docs/workflow/01-discovery.md` from `tools/workflow/templates/01-discovery.md`. Keep every required `##` heading, replace every `wf:fill` marker, remove guide comments, and use concrete values. Include non-goals, risks/assumptions, and the **Approval** section. Run `wf gate` to see any gaps — do not mark approval yet.
3. Present the spec for explicit approval: "Please confirm this specification is accurate and I may proceed to planning." Do not treat silence, a vague "looks nice", or your own confidence as approval.

## Recording approval and exiting

Only after the user explicitly approves:

```bash
node tools/workflow/cli.mjs discover approve --by "<user name or 'User'>" --evidence "User: <short verbatim approval>"
node tools/workflow/cli.mjs gate
node tools/workflow/cli.mjs advance
```

Then load `stage-2-multi-agent-planning` and continue. If the gate fails, fix the named gap and do not proceed.

## Boundaries

- Do not create source folders, `package.json`, apps, components, database files, or install packages in Stage 1.
- You may create `.workflow/discovery.json` as scratch input for `discover import`; workflow state and docs are the only deliverables.
- If the user asks to skip discovery or coding immediately, explain the hard gate briefly: Stage 1 must be approved before implementation; then continue the interview efficiently.
- If the scope is clearly several independent products, propose splitting them and run this workflow for one product at a time.
