import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { monthlySubscriptions, parkingSpots } from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import { createSubscriptionSchema } from "@/lib/validation";
import { validatePlateForVehicle } from "@/lib/parking-domain";
import { sanitizeText } from "@/lib/security";

export async function GET(request: Request) {
  const guard = await requireApiPermission(
    request,
    "subscriptions:read",
    "subscriptions"
  );
  if (!guard.ok) return guard.response;

  try {
    const db = getDb();
    const [subs, spots] = await Promise.all([
      db
        .select()
        .from(monthlySubscriptions)
        .orderBy(desc(monthlySubscriptions.createdAt)),
      db.select({ id: parkingSpots.id, code: parkingSpots.code }).from(parkingSpots),
    ]);

    const spotMap = new Map(spots.map((s) => [s.id, s.code]));

    return NextResponse.json({
      subscriptions: subs.map((s) => ({
        ...s,
        spotCode: s.spotId ? (spotMap.get(s.spotId) ?? null) : null,
      })),
    });
  } catch (err) {
    return safeErrorResponse(err, "No se pudieron consultar las mensualidades.");
  }
}

export async function POST(request: Request) {
  const guard = await requireApiPermission(
    request,
    "subscriptions:manage",
    "subscriptions"
  );
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json().catch(() => null);
    const parsed = createSubscriptionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Datos de mensualidad inválidos." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const plateCheck = validatePlateForVehicle(d.plate, d.vehicleType);
    if (!plateCheck.valid) {
      return NextResponse.json({ error: plateCheck.message }, { status: 400 });
    }

    const startsAt = new Date(d.startsAt);
    const endsAt = new Date(d.endsAt);
    if (endsAt <= startsAt) {
      return NextResponse.json(
        { error: "La fecha de vencimiento debe ser posterior a la fecha de inicio." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [created] = await db
      .insert(monthlySubscriptions)
      .values({
        plate: plateCheck.normalized,
        vehicleType: d.vehicleType,
        ownerName: sanitizeText(d.ownerName, 100),
        ownerDocument: sanitizeText(d.ownerDocument, 30),
        ownerPhone: sanitizeText(d.ownerPhone, 25),
        ownerEmail: d.ownerEmail ? sanitizeText(d.ownerEmail, 120) : null,
        spotId: d.spotId ?? null,
        startsAt,
        endsAt,
        monthlyFee: d.monthlyFee,
        status: "ACTIVE",
        notes: sanitizeText(d.notes, 250) || null,
        createdBy: guard.user.id,
      })
      .returning();

    await recordAuditLog({
      actor: guard.user,
      action: "SUBSCRIPTION_CREATED",
      resourceType: "monthly_subscription",
      resourceId: created.id,
      request,
      metadata: {
        plate: created.plate,
        vehicleType: created.vehicleType,
        monthlyFee: created.monthlyFee,
      },
    });

    return NextResponse.json({ subscription: created }, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo registrar la mensualidad.");
  }
}
