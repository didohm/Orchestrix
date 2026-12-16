/** Shared constants for Orchestrix, the five-stage gated AI development workflow. */
export const VERSION = "2.0.0";
export const SCHEMA_VERSION = 1;
export const STATE_REL = ".workflow/state.json";
export const SCAN_REL = ".workflow/security-scan.json";

export const STAGES = Object.freeze([
  { number: 1, id: "discovery", name: "Interactive Discovery", skill: "stage-1-discovery" },
  { number: 2, id: "multi-agent", name: "Multi-Agent Development", skill: "stage-2-multi-agent-planning" },
  { number: 3, id: "implementation", name: "Project Implementation", skill: "stage-3-implementation" },
  { number: 4, id: "debug-audit", name: "Debugging & Code Audit", skill: "stage-4-debug-audit" },
  { number: 5, id: "security-audit", name: "Security Audit", skill: "stage-5-security-audit" },
]);

export const DISCOVERY_FIELDS = Object.freeze([
  { key: "purpose", label: "Purpose & Vision", aliases: ["purpose", "project-purpose", "purpose-vision"], minLength: 12,
    question: "What is the product, what problem does it solve, and what does success look like?" },
  { key: "brandName", label: "Brand Name", aliases: ["brand-name", "brand", "name"], minLength: 2,
    question: "What is the brand or product name?" },
  { key: "colors", label: "Colors", aliases: ["colors", "color-palette", "colour", "colours"], minLength: 3,
    question: "Which colors or palette should the brand use (hex values or named colors)?" },
  { key: "pages", label: "Pages", aliases: ["pages", "routes", "screens"], minLength: 6,
    question: "Which pages or screens are required, and what is each one for?" },
  { key: "features", label: "Features", aliases: ["features", "functionality"], minLength: 8,
    question: "Which features are must-have, which are nice-to-have, and what is explicitly out of scope?" },
  { key: "designStyle", label: "Design Style", aliases: ["design-style", "style", "visual-style"], minLength: 3,
    question: "What design style should guide the interface (for example minimalist, modern, or a specific blend)?" },
  { key: "dashboard", label: "Dashboard Requirements", aliases: ["dashboard", "dashboard-requirements", "admin"], minLength: 6,
    question: "What should the dashboard show and let users do? If no dashboard is needed, say so explicitly." },
  { key: "responsiveness", label: "Responsiveness", aliases: ["responsiveness", "responsive", "devices", "breakpoints"], minLength: 3,
    question: "Which devices and breakpoints must be supported, and are there mobile-specific behaviors?" },
  { key: "targetAudience", label: "Target Audience", aliases: ["target-audience", "audience", "users"], minLength: 8,
    question: "Who is the primary audience, and who else will use it?" },
  { key: "technicalPreferences", label: "Technical Preferences", aliases: ["technical-preferences", "tech", "tech-stack", "stack", "technical"], minLength: 8,
    question: "Which stack, hosting, storage, integrations, and constraints do you prefer or require?" },
]);

export const TASK_AGENTS = Object.freeze([
  "product-architect", "ui-ux-designer", "database-engineer", "backend-engineer",
  "frontend-engineer", "qa-engineer", "debug-engineer",
]);

export const READONLY_AGENTS = Object.freeze(["code-auditor", "security-auditor"]);

export const FINDING_CATEGORIES = Object.freeze([
  "bug", "risk", "improvement", "secret", "config", "dependency", "auth",
  "input-validation", "access-control", "data-exposure", "crypto", "other",
]);

export const SEVERITIES = Object.freeze(["critical", "high", "medium", "low"]);
export const VERIFY_KINDS = Object.freeze(["test", "build", "lint", "typecheck", "e2e", "smoke", "security", "other"]);
export const TREE_EXCLUDED = Object.freeze([
  ".git", ".workflow", "node_modules", "dist", "build", "coverage", ".next", ".nuxt",
  ".output", ".svelte-kit", ".turbo", ".cache", ".parcel-cache", "out", ".venv", "venv",
  "__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache", "target",
]);
export const PLACEHOLDER_TOKENS = Object.freeze(["<!-- wf:fill", "{{", "}}", "[INSERT", "[FILL", "PLACEHOLDER"]);
export const PLACEHOLDER_REGEX = /\b(TBD|TODO)\b/;
