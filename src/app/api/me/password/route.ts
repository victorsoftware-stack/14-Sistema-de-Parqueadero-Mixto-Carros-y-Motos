import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import { account, session as sessionTable } from "@/db/schema";
import {
  getCurrentUser,
  recordAuditLog,
  safeErrorResponse,
} from "@/lib/session";
import { changeOwnPasswordSchema } from "@/lib/validation";
import { validateCsrfOrigin, validatePasswordStrength } from "@/lib/security";

export async function POST(request: Request) {
  if (!validateCsrfOrigin(request)) {
    return NextResponse.json(
      { error: "Origen de solicitud no permitido (protección CSRF)." },
      { status: 403 }
    );
  }

  const currentUser = await getCurrentUser(request.headers);
  if (!currentUser) {
    return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = changeOwnPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Datos de contraseña inválidos." },
        { status: 400 }
      );
    }

    const { currentPassword, newPassword } = parsed.data;
    if (currentPassword === newPassword) {
      return NextResponse.json(
        { error: "La nueva contraseña debe ser diferente a la actual." },
        { status: 400 }
      );
    }

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      return NextResponse.json({ error: strength.errors.join(" ") }, { status: 400 });
    }

    const db = getDb();
    const [credAccount] = await db
      .select()
      .from(account)
      .where(
        and(
          eq(account.userId, currentUser.id),
          eq(account.providerId, "credential")
        )
      )
      .limit(1);

    if (!credAccount?.password) {
      return NextResponse.json(
        { error: "Cuenta sin credenciales locales configuradas." },
        { status: 400 }
      );
    }

    const matches = await verifyPassword({
      hash: credAccount.password,
      password: currentPassword,
    });
    if (!matches) {
      await recordAuditLog({
        actor: currentUser,
        action: "PASSWORD_CHANGE_WRONG_CURRENT",
        resourceType: "user",
        resourceId: currentUser.id,
        status: "FAILURE",
        request,
      });
      return NextResponse.json(
        { error: "La contraseña actual es incorrecta." },
        { status: 400 }
      );
    }

    const newHash = await hashPassword(newPassword);
    await db
      .update(account)
      .set({ password: newHash, updatedAt: new Date() })
      .where(eq(account.id, credAccount.id));

    // Invalidate existing sessions on password rotation (OWASP A07)
    await db.delete(sessionTable).where(eq(sessionTable.userId, currentUser.id));

    await recordAuditLog({
      actor: currentUser,
      action: "OWN_PASSWORD_ROTATED",
      resourceType: "user",
      resourceId: currentUser.id,
      status: "SUCCESS",
      request,
    });

    metric("auth.password_rotated", 1, { role: currentUser.role });

    return NextResponse.json({
      rotated: true,
      message: "Contraseña actualizada. Por seguridad inicie sesión nuevamente.",
    });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo cambiar la contraseña.");
  }
}
