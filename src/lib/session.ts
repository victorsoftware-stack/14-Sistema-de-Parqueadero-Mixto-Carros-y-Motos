import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getAuth } from "@/lib/auth";
import { getDb } from "@/db";
import { auditLogs, user as userTable } from "@/db/schema";
import {
  hasPermission,
  isValidRole,
  type Permission,
  type Role,
} from "@/lib/rbac";
import {
  getClientIp,
  sanitizeForLog,
  validateCsrfOrigin,
} from "@/lib/security";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  documentId: string | null;
  phone: string | null;
}

/**
 * Resolves the authenticated user directly from Better Auth session + live DB active/role check
 * so revoked/disabled accounts are blocked immediately (OWASP A01 / A07).
 */
export async function getCurrentUser(
  requestHeaders?: Headers
): Promise<AuthenticatedUser | null> {
  try {
    const hdrs = requestHeaders ?? (await headers());
    const auth = getAuth();
    const sessionData = await auth.api.getSession({ headers: hdrs });

    if (!sessionData?.user?.id) {
      return null;
    }

    const db = getDb();
    const [dbUser] = await db
      .select({
        id: userTable.id,
        name: userTable.name,
        email: userTable.email,
        role: userTable.role,
        isActive: userTable.isActive,
        documentId: userTable.documentId,
        phone: userTable.phone,
      })
      .from(userTable)
      .where(eq(userTable.id, sessionData.user.id))
      .limit(1);

    if (!dbUser || !dbUser.isActive || !isValidRole(dbUser.role)) {
      return null;
    }

    return {
      ...dbUser,
      role: dbUser.role,
    };
  } catch {
    return null;
  }
}

export async function recordAuditLog(params: {
  actor?: Pick<AuthenticatedUser, "id" | "email" | "role"> | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  status?: "SUCCESS" | "DENIED" | "FAILURE";
  request?: Request;
  metadata?: Record<string, unknown>;
}) {
  try {
    const db = getDb();
    const ipAddress = params.request ? getClientIp(params.request) : null;
    const userAgent = params.request
      ? (params.request.headers.get("user-agent") ?? "").replace(/[\r\n]/g, " ").slice(0, 250)
      : null;

    await db.insert(auditLogs).values({
      actorId: params.actor?.id ?? null,
      actorEmail: params.actor?.email ?? null,
      actorRole: params.actor?.role ?? null,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId ?? null,
      status: params.status ?? "SUCCESS",
      ipAddress,
      userAgent,
      metadata: sanitizeForLog(params.metadata),
    });
  } catch (err) {
    // Never break the main business transaction if audit insert has a transient issue,
    // but log a safe structured error without leaking secrets.
    console.error("[audit_log_error]", err instanceof Error ? err.message : "unknown");
  }
}

export type GuardResult =
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: NextResponse };

/**
 * Enforces CSRF origin check (on mutating methods), live authentication, and RBAC permission.
 * Records denied access attempts to audit_logs (OWASP A01 + A09).
 */
export async function requireApiPermission(
  request: Request,
  permission: Permission,
  resourceType = "api"
): Promise<GuardResult> {
  if (!validateCsrfOrigin(request)) {
    metric("security.csrf_blocked", 1, { resource: resourceType });
    await recordAuditLog({
      action: "CSRF_ORIGIN_MISMATCH",
      resourceType,
      status: "DENIED",
      request,
      metadata: {
        method: request.method,
        origin: request.headers.get("origin") ?? "none",
      },
    });
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Origen de solicitud no permitido (protección CSRF)." },
        { status: 403 }
      ),
    };
  }

  const currentUser = await getCurrentUser(request.headers);
  if (!currentUser) {
    metric("security.unauthenticated", 1, { resource: resourceType });
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Sesión no válida o expirada. Inicie sesión nuevamente." },
        { status: 401 }
      ),
    };
  }

  if (!hasPermission(currentUser.role, permission)) {
    metric("security.rbac_denied", 1, {
      role: currentUser.role,
      permission,
    });
    await recordAuditLog({
      actor: currentUser,
      action: `RBAC_DENIED:${permission}`,
      resourceType,
      status: "DENIED",
      request,
      metadata: { requiredPermission: permission },
    });
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "Acceso denegado. Su rol no tiene permisos para realizar esta acción.",
          requiredPermission: permission,
        },
        { status: 403 }
      ),
    };
  }

  return { ok: true, user: currentUser };
}

/**
 * Safe error JSON response preventing internal stack trace / DB schema disclosure (OWASP A05).
 */
export function safeErrorResponse(
  error: unknown,
  fallbackMessage = "Error interno procesando la solicitud.",
  status = 500
): NextResponse {
  const rawMsg = error instanceof Error ? error.message : "unknown_error";
  const redactedMsg = rawMsg
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "postgresql://[REDACTED]")
    .replace(/[\r\n]+/g, " ")
    .slice(0, 240);
  console.error("[api_error]", redactedMsg);
  return NextResponse.json({ error: fallbackMessage }, { status });
}
