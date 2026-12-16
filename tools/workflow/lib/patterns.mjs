/** Detection rules. Hits are always reported with a redacted preview, never the matched value. */
export const SECRET_RULES = [
  { id: "private-key-block", severity: "critical", category: "secret", preview: "Private key block", re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { id: "aws-access-key-id", severity: "critical", category: "secret", preview: "AWS access key id", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { id: "github-token", severity: "critical", category: "secret", preview: "GitHub token", re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/ },
  { id: "anthropic-key", severity: "critical", category: "secret", preview: "Anthropic API key", re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/ },
  { id: "stripe-live-key", severity: "critical", category: "secret", preview: "Stripe live key", re: /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b/ },
  { id: "openai-key", severity: "critical", category: "secret", preview: "OpenAI-style secret key", re: /\bsk-(?!(?:ant-|live_|test_))[A-Za-z0-9_-]{24,}\b/ },
  { id: "slack-token", severity: "critical", category: "secret", preview: "Slack token", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { id: "google-api-key", severity: "critical", category: "secret", preview: "Google API key", re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { id: "sendgrid-key", severity: "critical", category: "secret", preview: "SendGrid API key", re: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/ },
  { id: "jwt-token", severity: "high", category: "secret", preview: "Hardcoded JWT", re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/ },
  { id: "url-embedded-credentials", severity: "critical", category: "secret", preview: "Credentials embedded in connection URL", re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^:\s'"`]+:[^@\s'"`]+@[^\s'"`]+/i },
  { id: "generic-quoted-secret", severity: "high", category: "secret", preview: "Hardcoded credential assignment", re: /\b(?:api[_-]?key|apikey|secret(?:[_-]?key)?|client[_-]?secret|access[_-]?token|auth[_-]?token|password|passwd|private[_-]?key)\b\s*[:=]\s*['"]([^'"\s]{8,})['"]/i, generic: true },
  { id: "bearer-token", severity: "high", category: "secret", preview: "Hardcoded bearer token", re: /\bAuthorization\b\s*[:=]\s*['"]Bearer\s+[A-Za-z0-9._~+/-]{20,}['"]/i },
  { id: "env-secret-assignment", severity: "high", category: "secret", preview: "Literal secret in environment assignment", re: /^\s*(?:export\s+)?[A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|APIKEY|PRIVATE_KEY|ACCESS_KEY)[A-Z0-9_]*\s*=\s*(.+?)\s*$/, envLine: true },
];

export const CONFIG_RULES = [
  { id: "tls-verification-disabled", severity: "high", category: "config", preview: "TLS certificate verification disabled", re: /NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0\b/ },
  { id: "tls-reject-unauthorized-false", severity: "high", category: "config", preview: "TLS verification disabled in client options", re: /\brejectUnauthorized\s*:\s*false\b/ },
  { id: "cors-wildcard-credentials", severity: "high", category: "config", preview: "Wildcard CORS origin combined with credentials", re: /\borigin\s*:\s*['"]\*['"][^}]{0,160}\bcredentials\s*:\s*true\b/ },
];

const PLACEHOLDER_VALUE = /^(?:process\.env|import\.meta\.env|os\.environ|env\.|your|my|example|sample|dummy|fake|changeme|change_me|replace|redacted|placeholder|xxx|\$\{|\$[A-Z_]|<|\*+|\.{3})/i;
export function isPlaceholderValue(value) {
  const v = String(value ?? "").trim().replace(/^['"]|['"]$/g, "");
  if (!v) return true;
  if (PLACEHOLDER_VALUE.test(v)) return true;
  if (/[\\[\](){}*+?|]/.test(v) && !/^[A-Za-z0-9+/=_-]+$/.test(v)) return true;
  return false;
}

export function shouldSkipFile(rel, buffer, ignore) {
  if (ignore.has(rel)) return true;
  const base = rel.split("/").pop();
  if (/^(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|composer\.lock|poetry\.lock|Cargo\.lock)$/.test(base)) return true;
  if (/\.(?:min\.js|map|png|jpe?g|gif|webp|ico|pdf|zip|gz|woff2?|ttf|eot|mp4|mov|exe|dll|so|dylib|wasm)$/i.test(base)) return true;
  if (buffer.length > 1_500_000) return true;
  if (buffer.subarray(0, 8192).includes(0)) return true;
  return false;
}
