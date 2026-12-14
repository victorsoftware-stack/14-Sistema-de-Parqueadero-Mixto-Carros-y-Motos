import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { parkingSessions, parkingSpots } from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import { createSpotSchema } from "@/lib/validation";
import { sanitizeText } from "@/lib/security";

export async function GET(request: Request) {
  const guard = await requireApiPermission(request, "spots:read", "spots");
  if (!guard.ok) return guard.response;

  try {
    const db = getDb();
    const [spots, activeSessions] = await Promise.all([
      db.select().from(parkingSpots).orderBy(asc(parkingSpots.code)),
      db
        .select({
          id: parkingSessions.id,
          spotId: parkingSessions.spotId,
          plate: parkingSessions.plate,
          vehicleType: parkingSessions.vehicleType,
          ticketCode: parkingSessions.ticketCode,
          entryTime: parkingSessions.entryTime,
          helmetCount: parkingSessions.helmetCount,
        })
        .from(parkingSessions)
        .where(eq(parkingSessions.status, "ACTIVE")),
    ]);

    const activeBySpot = new Map(activeSessions.map((s) => [s.spotId, s]));

    return NextResponse.json({
      spots: spots.map((spot) => ({
        ...spot,
        activeSession: activeBySpot.get(spot.id) ?? null,
      })),
    });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo consultar el mapa de celdas.");
  }
}

export async function POST(request: Request) {
  const guard = await requireApiPermission(request, "spots:manage", "spots");
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json().catch(() => null);
    const parsed = createSpotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Datos de celda inválidos." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [created] = await db
      .insert(parkingSpots)
      .values({
        code: parsed.data.code,
        zone: sanitizeText(parsed.data.zone, 50),
        floor: sanitizeText(parsed.data.floor, 30),
        allowedVehicleType: parsed.data.allowedVehicleType,
        status: "AVAILABLE",
        notes: sanitizeText(parsed.data.notes, 200) || null,
      })
      .returning();

    await recordAuditLog({
      actor: guard.user,
      action: "SPOT_CREATED",
      resourceType: "parking_spot",
      resourceId: created.id,
      request,
      metadata: {
        code: created.code,
        allowedVehicleType: created.allowedVehicleType,
      },
    });

    return NextResponse.json({ spot: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      return NextResponse.json(
        { error: "Ya existe una celda con ese código." },
        { status: 409 }
      );
    }
    return safeErrorResponse(err, "No se pudo crear la celda.");
  }
}
