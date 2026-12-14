import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { getDb } from "@/db";
import { account, session as sessionTable, user as userTable } from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import { updateUserSchema } from "@/lib/validation";
import { sanitizeText, validatePasswordStrength } from "@/lib/security";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiPermission(request, "users:manage", "users");
  if (!guard.ok) return guard.response;

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Datos de actualización inválidos." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    // Prevent admin self-lockout
    if (id === guard.user.id && (d.isActive === false || (d.role && d.role !== "ADMIN"))) {
      return NextResponse.json(
        { error: "No puede desactivar ni cambiar el rol de su propia cuenta administradora." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(userTable)
      .where(eq(userTable.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Usuario no encontrado." }, { status: 404 });
    }

    if (d.newPassword) {
      const pwdCheck = validatePasswordStrength(d.newPassword);
      if (!pwdCheck.valid) {
        return NextResponse.json({ error: pwdCheck.errors.join(" ") }, { status: 400 });
      }
      const newHash = await hashPassword(d.newPassword);
      await db
        .update(account)
        .set({ password: newHash, updatedAt: new Date() })
        .where(and(eq(account.userId, id), eq(account.providerId, "credential")));
    }

    const [updated] = await db
      .update(userTable)
      .set({
        name: d.name !== undefined ? sanitizeText(d.name, 100) : existing.name,
        role: d.role ?? existing.role,
        isActive: d.isActive ?? existing.isActive,
        documentId:
          d.documentId !== undefined
            ? sanitizeText(d.documentId, 30) || null
            : existing.documentId,
        phone: d.phone !== undefined ? sanitizeText(d.phone, 25) || null : existing.phone,
        updatedAt: new Date(),
      })
      .where(eq(userTable.id, id))
      .returning({
        id: userTable.id,
        name: userTable.name,
        email: userTable.email,
        role: userTable.role,
        isActive: userTable.isActive,
        documentId: userTable.documentId,
        phone: userTable.phone,
        createdAt: userTable.createdAt,
      });

    // Revoke all active sessions immediately when user is deactivated or role changes (OWASP A07)
    if (d.isActive === false || (d.role && d.role !== existing.role) || d.newPassword) {
      await db.delete(sessionTable).where(eq(sessionTable.userId, id));
    }

    await recordAuditLog({
      actor: guard.user,
      action: "USER_UPDATED",
      resourceType: "user",
      resourceId: id,
      request,
      metadata: {
        previousRole: existing.role,
        newRole: updated.role,
        isActive: updated.isActive,
        passwordChanged: Boolean(d.newPassword),
      },
    });

    return NextResponse.json({ user: updated });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo actualizar el usuario.");
  }
}
