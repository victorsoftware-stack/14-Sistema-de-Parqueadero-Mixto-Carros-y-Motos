import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { parkingConfig } from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import { updateConfigSchema } from "@/lib/validation";
import { sanitizeText } from "@/lib/security";

export async function GET(request: Request) {
  const guard = await requireApiPermission(request, "config:read", "config");
  if (!guard.ok) return guard.response;

  try {
    const db = getDb();
    const [config] = await db
      .select()
      .from(parkingConfig)
      .where(eq(parkingConfig.id, 1))
      .limit(1);

    return NextResponse.json({ config: config ?? null });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo leer la configuración.");
  }
}

export async function PATCH(request: Request) {
  const guard = await requireApiPermission(request, "config:manage", "config");
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json().catch(() => null);
    const parsed = updateConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Configuración inválida." },
        { status: 400 }
      );
    }

    const db = getDb();
    const d = parsed.data;
    const [updated] = await db
      .update(parkingConfig)
      .set({
        parkingName: sanitizeText(d.parkingName, 120),
        nit: sanitizeText(d.nit, 40),
        address: sanitizeText(d.address, 160),
        phone: sanitizeText(d.phone, 30),
        graceMinutes: d.graceMinutes,
        receiptFooter: sanitizeText(d.receiptFooter, 300),
        updatedBy: guard.user.id,
        updatedAt: new Date(),
      })
      .where(eq(parkingConfig.id, 1))
      .returning();

    await recordAuditLog({
      actor: guard.user,
      action: "CONFIG_UPDATED",
      resourceType: "parking_config",
      resourceId: "1",
      request,
      metadata: { parkingName: updated.parkingName, graceMinutes: updated.graceMinutes },
    });

    return NextResponse.json({ config: updated });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo actualizar la configuración.");
  }
}
