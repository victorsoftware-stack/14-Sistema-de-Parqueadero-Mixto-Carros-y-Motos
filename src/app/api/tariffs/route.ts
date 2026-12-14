import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import { tariffs } from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import { updateTariffSchema } from "@/lib/validation";
import { sanitizeText } from "@/lib/security";

export async function GET(request: Request) {
  const guard = await requireApiPermission(request, "tariffs:read", "tariffs");
  if (!guard.ok) return guard.response;

  try {
    const db = getDb();
    const list = await db
      .select()
      .from(tariffs)
      .where(eq(tariffs.isActive, true))
      .orderBy(asc(tariffs.vehicleType));

    return NextResponse.json({ tariffs: list });
  } catch (err) {
    return safeErrorResponse(err, "No se pudieron consultar las tarifas.");
  }
}

export async function PATCH(request: Request) {
  const guard = await requireApiPermission(request, "tariffs:manage", "tariffs");
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json().catch(() => null);
    const parsed = updateTariffSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Datos de tarifa inválidos." },
        { status: 400 }
      );
    }

    const db = getDb();
    const d = parsed.data;
    const [existing] = await db
      .select()
      .from(tariffs)
      .where(eq(tariffs.id, d.id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Tarifa no encontrada." }, { status: 404 });
    }

    const [updated] = await db
      .update(tariffs)
      .set({
        name: sanitizeText(d.name, 80),
        minuteRate: d.minuteRate,
        hourRate: d.hourRate,
        fractionMinutes: d.fractionMinutes,
        dailyMaxRate: d.dailyMaxRate,
        nightFlatRate: d.nightFlatRate,
        nightStartHour: d.nightStartHour,
        nightEndHour: d.nightEndHour,
        monthlyRate: d.monthlyRate,
        graceMinutes: d.graceMinutes,
        billingMode: d.billingMode,
        updatedBy: guard.user.id,
        updatedAt: new Date(),
      })
      .where(eq(tariffs.id, d.id))
      .returning();

    await recordAuditLog({
      actor: guard.user,
      action: "TARIFF_UPDATED",
      resourceType: "tariff",
      resourceId: updated.id,
      request,
      metadata: {
        vehicleType: updated.vehicleType,
        previousMinuteRate: existing.minuteRate,
        newMinuteRate: updated.minuteRate,
        previousHourRate: existing.hourRate,
        newHourRate: updated.hourRate,
        billingMode: updated.billingMode,
      },
    });

    metric("tariffs.updated", 1, { vehicle_type: updated.vehicleType });

    return NextResponse.json({ tariff: updated });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo actualizar la tarifa.");
  }
}
