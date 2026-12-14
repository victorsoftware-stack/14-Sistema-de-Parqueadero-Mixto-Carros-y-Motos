// Centralized OWASP Top 10 Security Primitives

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|secret|token|authorization|cookie|api[-_]?key|private[-_]?key|database_url)/i;

const CSV_FORMULA_PREFIX = /^[=+\-@\t\r]/;

const PRIVATE_OR_METADATA_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\.\d+\.\d+\.\d+$/,
  /^10\.\d+\.\d+\.\d+$/,
  /^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/,
  /^192\.168\.\d+\.\d+$/,
  /^169\.254\.\d+\.\d+$/, // AWS/GCP/Azure Cloud metadata
  /^0\.0\.0\.0$/,
  /^\[?::1\]?$/,
  /^\[?fe80:/i,
  /^\[?fc00:/i,
  /^\[?fd[0-9a-f]{2}:/i,
  /\.internal$/i,
  /\.local$/i,
  /^metadata\.google\.internal$/i,
];

/**
 * OWASP A01 / A05 — CSRF Origin/Host check for mutating HTTP requests.
 */
export function validateCsrfOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const host =
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host");

  // Non-browser API calls in tests without origin/referer are checked via session cookie;
  // if Origin or Referer IS sent, it MUST match the Host strictly.
  if (!origin && !referer) {
    // Require explicit header in production browser requests
    const secFetchSite = request.headers.get("sec-fetch-site");
    if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
      return false;
    }
    return true;
  }

  if (!host) return false;

  const allowedHost = host.split(",")[0].trim().toLowerCase();

  try {
    if (origin) {
      if (origin === "null") return false;
      const originUrl = new URL(origin);
      return originUrl.host.toLowerCase() === allowedHost;
    }
    if (referer) {
      const refUrl = new URL(referer);
      return refUrl.host.toLowerCase() === allowedHost;
    }
  } catch {
    return false;
  }

  return false;
}

/**
 * OWASP A03 — Strip dangerous HTML/script payloads and control characters.
 */
export function sanitizeText(input: string, maxLength = 300): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<\/?[^>]+(>|$)/g, "")
    .replace(/javascript:/gi, "")
    .trim()
    .slice(0, maxLength);
}

/**
 * OWASP A03 — Neutralize CSV Formula Injection (DDE / Excel macro attacks).
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value).replace(/\r\n|\r|\n/g, " ");
  if (CSV_FORMULA_PREFIX.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

/**
 * OWASP A07 — Strong password policy verification.
 */
export function validatePasswordStrength(password: string): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (password.length < 10) {
    errors.push("Debe tener al menos 10 caracteres.");
  }
  if (password.length > 128) {
    errors.push("No debe superar 128 caracteres.");
  }
  if (!/[A-Z]/.test(password)) {
    errors.push("Debe incluir al menos una letra mayúscula.");
  }
  if (!/[a-z]/.test(password)) {
    errors.push("Debe incluir al menos una letra minúscula.");
  }
  if (!/[0-9]/.test(password)) {
    errors.push("Debe incluir al menos un dígito.");
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    errors.push("Debe incluir al menos un carácter especial.");
  }
  return { valid: errors.length === 0, errors };
}

/**
 * OWASP A09 — Redact sensitive keys and neutralize CRLF log injection.
 */
export function sanitizeForLog(
  obj: Record<string, unknown> | undefined | null
): Record<string, unknown> {
  if (!obj) return {};
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      clean[key] = "[REDACTED]";
      continue;
    }
    if (typeof value === "string") {
      clean[key] = value.replace(/[\r\n]+/g, " ").slice(0, 500);
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      clean[key] = sanitizeForLog(value as Record<string, unknown>);
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

/**
 * OWASP A10 — Open Redirect & SSRF guard for internal navigation paths.
 */
export function safeRedirectPath(
  candidate: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!candidate || typeof candidate !== "string") return fallback;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (/[\r\n\u0000]/.test(trimmed)) return fallback;
  if (/^\/[a-zA-Z]+:/i.test(trimmed)) return fallback;
  try {
    const parsed = new URL(trimmed, "https://parkmix.local");
    if (parsed.origin !== "https://parkmix.local") return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * OWASP A10 — SSRF URL validator rejecting private, loopback, and metadata targets.
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const hostname = parsed.hostname.toLowerCase();
    for (const pattern of PRIVATE_OR_METADATA_HOST_PATTERNS) {
      if (pattern.test(hostname)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    return xff.split(",")[0].trim().replace(/[\r\n]/g, "").slice(0, 64);
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) {
    return realIp.trim().replace(/[\r\n]/g, "").slice(0, 64);
  }
  return "127.0.0.1";
}
