import { DISCOVERY_FIELDS, STAGES } from "./constants.mjs";
import { ARTIFACTS } from "./artifacts.mjs";
import { findingsFor, DOMAIN } from "./findings.mjs";
import { writeText, nowIso } from "./utils.mjs";

const cell = (v) => String(v ?? "—").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim() || "—";
const dateOnly = (iso) => (iso ? iso.slice(0, 10) : "—");

function findingsTable(list) {
  if (!list.length) return "_No findings recorded._\n";
  const rows = ["| ID | Severity | Category | Status | Title | Location |", "| --- | --- | --- | --- | --- | --- |"];
  for (const f of list) rows.push(`| ${f.id} | ${cell(f.severity)} | ${cell(f.category)} | ${cell(f.status)} | ${cell(f.title)} | \`${cell(f.location)}\` |`);
  return rows.join("\n") + "\n";
}

export function buildFinalReport(state) {
  const d = state.discovery.answers;
  const audit = findingsFor(state, 4);
  const security = findingsFor(state, 5);
  const scan = state.security.scan;
  const triaged = Object.values(state.security.triaged ?? {});
  const L = [];
  L.push(`# Final Delivery Report — ${state.project.name}`, "");
  L.push(`Completed at: ${nowIso()}`, "");
  L.push("All five workflow stages passed their automated gates. This report is assembled from `.workflow/state.json`; the detailed evidence lives in the linked stage documents.", "");
  L.push("## Stage Outcomes", "", "| Stage | Name | Status | Passed at | Key artifact |", "| --- | --- | --- | --- | --- |");
  const artifacts = ["docs/workflow/01-discovery.md", "docs/workflow/02-multi-agent-plan.md", "docs/workflow/03-implementation-report.md", "docs/workflow/04-debug-audit.md", "docs/workflow/05-security-audit.md"];
  for (const s of STAGES) {
    const st = state.stages[s.number - 1];
    L.push(`| ${s.number} | ${s.name} | ${cell(st.status)} | ${dateOnly(st.passedAt)} | [${artifacts[s.number - 1].split("/").pop()}](${artifacts[s.number - 1].replace("docs/workflow/", "")}) |`);
  }
  L.push("", `Project tree: [PROJECT_TREE.md](PROJECT_TREE.md) · Architecture: [ARCHITECTURE.md](../ARCHITECTURE.md) · Design system: [DESIGN_SYSTEM.md](../design/DESIGN_SYSTEM.md)`, "");
  L.push("## Agreed Requirements", "");
  for (const f of DISCOVERY_FIELDS) L.push(`- **${f.label}:** ${cell(d[f.key])}`);
  L.push("", "## Implementation Tasks", "");
  if (!state.tasks.length) L.push("_No tasks recorded._");
  else {
    L.push("| ID | Wave | Agent | Title | Status | Review rounds |", "| --- | --- | --- | --- | --- | --- |");
    for (const t of state.tasks) L.push(`| ${t.id} | ${t.wave} | ${t.agent} | ${cell(t.title)} | ${t.status} | ${t.reviewRounds} |`);
  }
  L.push("", "## Verification Runs", "");
  if (!state.verifications.length) L.push("_No verification runs recorded._");
  else {
    L.push("| ID | Stage | Kind | Result | Command | When |", "| --- | --- | --- | --- | --- | --- |");
    for (const v of state.verifications) L.push(`| ${v.id} | ${v.stage} | ${v.kind} | ${v.passed ? "PASS" : "FAIL"} (exit ${v.exitCode}) | \`${cell(v.command)}\` | ${dateOnly(v.startedAt)} |`);
  }
  L.push("", "## Debugging & Code Audit Findings", "", findingsTable(audit));
  L.push("## Security Findings", "", findingsTable(security));
  L.push("## Secrets & Configuration Scan", "");
  if (scan) {
    L.push(`- Last recorded scan: ${scan.scannedAt} (Stage ${scan.stage}); files scanned: ${scan.filesScanned}; hits: ${scan.hits.length}.`);
    L.push(`- Automated gate scan reruns the same rules on the final codebase and blocks on any unresolved hit.`);
    for (const h of scan.hits) L.push(`- ${h.id} [${h.severity}] ${h.rule} at \`${h.file}${h.line ? ":" + h.line : ""}\` — ${h.preview}${state.security.triaged?.[h.fingerprint] ? " (triaged false positive)" : " (needs attention if still present)"}`);
    if (triaged.length) L.push(`- Triaged false positives: ${triaged.map((t) => `${t.id} (${t.file}): ${t.note}`).join("; ")}`);
  } else L.push("- No standalone scan record was stored; the Stage 5 gate performed a fresh scan before completion.");
  L.push("", "## Residual Risks & Follow-ups", "");
  const open = state.findings.filter((f) => !["fixed", "false-positive"].includes(f.status));
  if (!open.length) L.push("No documented residual findings; critical and high findings are closed.");
  else for (const f of open) L.push(`- **${f.id} (${f.severity}, ${f.status})** ${f.title} — ${f.resolutionNote ?? f.recommendation} (${f.location})`);
  L.push("", "## Recommended Next Steps", "", "- Keep dependencies patched and rerun the security scan in CI on every pull request.", "- Protect `.env` files and rotate credentials outside version control; never commit live secrets.", "- Review documented low/medium improvements before scaling the product.", "");
  return L.join("\n");
}

export function writeFinalReport(root, state) {
  const text = buildFinalReport(state);
  writeText(`${root}/${ARTIFACTS.finalReport.path}`, text);
  return ARTIFACTS.finalReport.path;
}
