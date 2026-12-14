import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import { parkingSessions, parkingSpots } from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import { voidSessionSchema } from "@/lib/validation";
import { sanitizeText } from "@/lib/security";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiPermission(request, "sessions:void", "sessions");
  if (!guard.ok) return guard.response;

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = voidSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Motivo de anulación inválido." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(parkingSessions)
      .where(eq(parkingSessions.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Tiquete no encontrado." }, { status: 404 });
    }

    if (existing.status === "VOIDED") {
      return NextResponse.json(
        { error: "El tiquete ya fue anulado previamente." },
        { status: 409 }
      );
    }

    const now = new Date();
    const reason = sanitizeText(parsed.data.reason, 250);

    const [voided] = await db
      .update(parkingSessions)
      .set({
        status: "VOIDED",
        voidReason: reason,
        voidedBy: guard.user.id,
        voidedAt: now,
        totalAmount: 0,
      })
      .where(eq(parkingSessions.id, id))
      .returning();

    if (existing.status === "ACTIVE") {
      await db
        .update(parkingSpots)
        .set({ status: "AVAILABLE", updatedAt: now })
        .where(eq(parkingSpots.id, existing.spotId));
    }

    await recordAuditLog({
      actor: guard.user,
      action: "PARKING_SESSION_VOIDED",
      resourceType: "parking_session",
      resourceId: existing.id,
      request,
      metadata: {
        ticketCode: existing.ticketCode,
        plate: existing.plate,
        previousStatus: existing.status,
        reason,
      },
    });

    metric("parking.void", 1, { role: guard.user.role, outcome: "success" });

    return NextResponse.json({ session: voided });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo anular el tiquete.");
  }
}
