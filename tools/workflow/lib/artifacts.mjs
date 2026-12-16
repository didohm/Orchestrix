/** Artifact contracts checked by stage gates. Headings are matched as level-2 Markdown headings. */
const h = (label) => ({ label, re: new RegExp("^##\\s+" + label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*$", "im") });

export const ARTIFACTS = Object.freeze({
  discovery: {
    path: "docs/workflow/01-discovery.md", minChars: 800,
    headings: ["Purpose & Vision", "Brand", "Visual Design", "Pages & Features", "Dashboard", "Responsiveness & Accessibility", "Target Audience", "Technical Preferences", "Non-Goals", "Risks & Assumptions", "Approval"].map(h),
  },
  architecture: {
    path: "docs/ARCHITECTURE.md", minChars: 600,
    headings: ["System Overview", "Components & Responsibilities", "Data Model", "Interfaces & Contracts", "Runtime & Deployment", "Quality Attributes"].map(h),
  },
  designSystem: {
    path: "docs/design/DESIGN_SYSTEM.md", minChars: 500,
    headings: ["Brand Direction", "Color Tokens", "Typography", "Spacing & Layout", "Components", "Responsive Breakpoints", "Accessibility"].map(h),
  },
  plan: {
    path: "docs/workflow/02-multi-agent-plan.md", minChars: 900,
    headings: ["Architecture Summary", "Agent Roster & Ownership", "Task Breakdown", "Interface Contracts", "Parallel Execution Waves", "Coding Standards", "Test Strategy", "Integration & Review Gates", "Requirement Traceability"].map(h),
  },
  implementation: {
    path: "docs/workflow/03-implementation-report.md", minChars: 600,
    headings: ["Summary", "Completed Tasks", "Requirements Traceability", "Verification Evidence", "Deviations & Rulings", "Known Limitations"].map(h),
  },
  debugAudit: {
    path: "docs/workflow/04-debug-audit.md", minChars: 800,
    headings: ["Runtime Verification", "Defects Found & Fixed", "Code Audit", "Risks", "Improvements", "Project Tree", "Final Verification"].map(h),
  },
  projectTree: { path: "docs/workflow/PROJECT_TREE.md", marker: "<!-- generated-by: wf tree -->" },
  securityAudit: {
    path: "docs/workflow/05-security-audit.md", minChars: 900,
    headings: ["Executive Summary", "Scope & Methodology", "Threat Model", "Findings", "Secrets & Credentials", "Dependency & Configuration Review", "Recommended Fixes", "Remediation Status", "Residual Risk"].map(h),
  },
  finalReport: { path: "docs/workflow/FINAL_REPORT.md" },
});

/** Files created by `wf init`. Each template is copied to the project root. */
export const TEMPLATES = [
  "docs/workflow/01-discovery.md",
  "docs/workflow/02-multi-agent-plan.md",
  "docs/workflow/03-implementation-report.md",
  "docs/workflow/04-debug-audit.md",
  "docs/workflow/05-security-audit.md",
  "docs/ARCHITECTURE.md",
  "docs/design/DESIGN_SYSTEM.md",
];

/** Verification kinds that must pass in each stage (any listed group must have at least one passing record). */
export const STAGE_VERIFICATION_RULES = Object.freeze({
  3: [{ label: "passing test run", kinds: ["test"] }, { label: "passing build run", kinds: ["build"] }],
  4: [{ label: "passing test run", kinds: ["test"] }, { label: "passing build run", kinds: ["build"] }, { label: "passing runtime smoke or e2e run", kinds: ["smoke", "e2e"] }],
  5: [{ label: "passing test run", kinds: ["test"] }, { label: "passing runtime smoke or e2e run", kinds: ["smoke", "e2e"] }],
});
