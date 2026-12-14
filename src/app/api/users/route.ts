import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { getDb } from "@/db";
import { account, user as userTable } from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import { createUserSchema } from "@/lib/validation";
import { sanitizeText, validatePasswordStrength } from "@/lib/security";

export async function GET(request: Request) {
  const guard = await requireApiPermission(request, "users:read", "users");
  if (!guard.ok) return guard.response;

  try {
    const db = getDb();
    // Explicit column selection — never expose password hashes or internal tokens (OWASP A02)
    const users = await db
      .select({
        id: userTable.id,
        name: userTable.name,
        email: userTable.email,
        role: userTable.role,
        isActive: userTable.isActive,
        documentId: userTable.documentId,
        phone: userTable.phone,
        createdAt: userTable.createdAt,
      })
      .from(userTable)
      .orderBy(desc(userTable.createdAt));

    return NextResponse.json({ users });
  } catch (err) {
    return safeErrorResponse(err, "No se pudieron consultar los usuarios.");
  }
}

export async function POST(request: Request) {
  const guard = await requireApiPermission(request, "users:manage", "users");
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json().catch(() => null);
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Datos de usuario inválidos." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const pwdCheck = validatePasswordStrength(d.password);
    if (!pwdCheck.valid) {
      return NextResponse.json(
        { error: pwdCheck.errors.join(" ") },
        { status: 400 }
      );
    }

    const db = getDb();
    const [existing] = await db
      .select({ id: userTable.id })
      .from(userTable)
      .where(eq(userTable.email, d.email))
      .limit(1);

    if (existing) {
      return NextResponse.json(
        { error: "Ya existe un usuario registrado con ese correo electrónico." },
        { status: 409 }
      );
    }

    const newUserId = `usr_${crypto.randomBytes(10).toString("hex")}`;
    const passwordHash = await hashPassword(d.password);

    const [created] = await db
      .insert(userTable)
      .values({
        id: newUserId,
        name: sanitizeText(d.name, 100),
        email: d.email,
        emailVerified: true,
        role: d.role,
        isActive: true,
        documentId: sanitizeText(d.documentId, 30) || null,
        phone: sanitizeText(d.phone, 25) || null,
      })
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

    await db.insert(account).values({
      id: `acc_${crypto.randomBytes(10).toString("hex")}`,
      accountId: newUserId,
      providerId: "credential",
      userId: newUserId,
      password: passwordHash,
    });

    await recordAuditLog({
      actor: guard.user,
      action: "USER_CREATED",
      resourceType: "user",
      resourceId: created.id,
      request,
      metadata: { email: created.email, role: created.role },
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo crear el usuario.");
  }
}
