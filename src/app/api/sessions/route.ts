import { NextResponse } from "next/server";
import { and, desc, eq, gt, ilike, lte, or } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import {
  cashShifts,
  monthlySubscriptions,
  parkingSessions,
  parkingSpots,
  tariffs,
  user as userTable,
} from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import {
  calculateParkingFee,
  generateTicketCode,
  isSpotCompatible,
  validatePlateForVehicle,
  type SpotAllowedType,
} from "@/lib/parking-domain";
import { entrySessionSchema } from "@/lib/validation";
import { sanitizeText } from "@/lib/security";

export async function GET(request: Request) {
  const guard = await requireApiPermission(request, "sessions:read", "sessions");
  if (!guard.ok) return guard.response;

  try {
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status") ?? "ACTIVE";
    const vehicleParam = searchParams.get("vehicleType");
    const search = sanitizeText(searchParams.get("q") ?? "", 30);

    const conditions = [];
    if (statusParam !== "ALL" && ["ACTIVE", "COMPLETED", "VOIDED"].includes(statusParam)) {
      conditions.push(eq(parkingSessions.status, statusParam));
    }
    if (vehicleParam === "CAR" || vehicleParam === "MOTORCYCLE") {
      conditions.push(eq(parkingSessions.vehicleType, vehicleParam));
    }
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          ilike(parkingSessions.plate, pattern),
          ilike(parkingSessions.ticketCode, pattern)
        )!
      );
    }

    const [rows, allSpots, activeTariffs, users] = await Promise.all([
      db
        .select()
        .from(parkingSessions)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(parkingSessions.entryTime))
        .limit(120),
      db.select().from(parkingSpots),
      db.select().from(tariffs).where(eq(tariffs.isActive, true)),
      db.select({ id: userTable.id, name: userTable.name }).from(userTable),
    ]);

    const spotMap = new Map(allSpots.map((s) => [s.id, s]));
    const tariffMap = new Map(activeTariffs.map((t) => [t.vehicleType, t]));
    const userMap = new Map(users.map((u) => [u.id, u.name]));
    const now = new Date();

    const items = rows.map((row) => {
      const spot = spotMap.get(row.spotId);
      const t = tariffMap.get(row.vehicleType);
      let liveQuote = null;
      if (row.status === "ACTIVE" && t) {
        liveQuote = calculateParkingFee({
          entryTime: new Date(row.entryTime),
          exitTime: now,
          hasActiveSubscription: Boolean(row.subscriptionId),
          tariff: {
            minuteRate: t.minuteRate,
            hourRate: t.hourRate,
            fractionMinutes: t.fractionMinutes,
            dailyMaxRate: t.dailyMaxRate,
            nightFlatRate: t.nightFlatRate,
            nightStartHour: t.nightStartHour,
            nightEndHour: t.nightEndHour,
            graceMinutes: t.graceMinutes,
            billingMode: t.billingMode as "MINUTE" | "FRACTION" | "HOUR",
          },
        });
      }

      return {
        ...row,
        spotCode: spot?.code ?? "N/A",
        spotZone: spot?.zone ?? "",
        spotAllowedType: spot?.allowedVehicleType ?? "",
        entryOperatorName: userMap.get(row.entryOperatorId) ?? "Operador",
        exitOperatorName: row.exitOperatorId ? (userMap.get(row.exitOperatorId) ?? "Operador") : null,
        liveQuote,
      };
    });

    return NextResponse.json({ sessions: items });
  } catch (err) {
    return safeErrorResponse(err, "Error al consultar ingresos y salidas.");
  }
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  const guard = await requireApiPermission(request, "sessions:entry", "sessions");
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json().catch(() => null);
    const parsed = entrySessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Datos de ingreso inválidos.",
          details: parsed.error.issues.map((i) => i.message),
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const plateCheck = validatePlateForVehicle(input.plate, input.vehicleType);
    if (!plateCheck.valid) {
      return NextResponse.json({ error: plateCheck.message }, { status: 400 });
    }

    const helmetCount = input.vehicleType === "MOTORCYCLE" ? input.helmetCount : 0;
    const db = getDb();
    const now = new Date();

    // Prevent duplicate active vehicle entry
    const [existingActive] = await db
      .select({ id: parkingSessions.id, ticketCode: parkingSessions.ticketCode })
      .from(parkingSessions)
      .where(
        and(
          eq(parkingSessions.plate, plateCheck.normalized),
          eq(parkingSessions.status, "ACTIVE")
        )
      )
      .limit(1);

    if (existingActive) {
      return NextResponse.json(
        {
          error: `El vehículo ${plateCheck.normalized} ya se encuentra activo dentro del parqueadero (${existingActive.ticketCode}).`,
        },
        { status: 409 }
      );
    }

    // Check active subscription for this plate & vehicle type
    const [activeSub] = await db
      .select()
      .from(monthlySubscriptions)
      .where(
        and(
          eq(monthlySubscriptions.plate, plateCheck.normalized),
          eq(monthlySubscriptions.vehicleType, input.vehicleType),
          eq(monthlySubscriptions.status, "ACTIVE"),
          lte(monthlySubscriptions.startsAt, now),
          gt(monthlySubscriptions.endsAt, now)
        )
      )
      .limit(1);

    // Resolve spot: explicit choice -> subscription spot -> dedicated available spot -> mixed available spot
    let chosenSpot = null;
    if (input.spotId) {
      const [spot] = await db
        .select()
        .from(parkingSpots)
        .where(eq(parkingSpots.id, input.spotId))
        .limit(1);

      if (!spot) {
        return NextResponse.json({ error: "La celda seleccionada no existe." }, { status: 404 });
      }
      if (spot.status !== "AVAILABLE") {
        return NextResponse.json(
          { error: `La celda ${spot.code} no está disponible (estado: ${spot.status}).` },
          { status: 409 }
        );
      }
      if (!isSpotCompatible(spot.allowedVehicleType as SpotAllowedType, input.vehicleType)) {
        return NextResponse.json(
          {
            error: `La celda ${spot.code} (${spot.allowedVehicleType}) no es compatible con este tipo de vehículo (${input.vehicleType}).`,
          },
          { status: 400 }
        );
      }
      chosenSpot = spot;
    } else {
      const availableSpots = await db
        .select()
        .from(parkingSpots)
        .where(eq(parkingSpots.status, "AVAILABLE"));

      if (activeSub?.spotId) {
        chosenSpot = availableSpots.find((s) => s.id === activeSub.spotId) ?? null;
      }
      if (!chosenSpot) {
        chosenSpot =
          availableSpots.find((s) => s.allowedVehicleType === input.vehicleType) ??
          availableSpots.find((s) => s.allowedVehicleType === "MIXED") ??
          null;
      }

      if (!chosenSpot) {
        return NextResponse.json(
          {
            error: `No hay celdas disponibles para ${input.vehicleType === "CAR" ? "carros" : "motos"} en este momento.`,
          },
          { status: 409 }
        );
      }
    }

    // Active tariff for vehicle type
    const [activeTariff] = await db
      .select()
      .from(tariffs)
      .where(
        and(
          eq(tariffs.vehicleType, input.vehicleType),
          eq(tariffs.isActive, true)
        )
      )
      .limit(1);

    if (!activeTariff) {
      return NextResponse.json(
        { error: "No existe una tarifa activa configurada para este tipo de vehículo." },
        { status: 422 }
      );
    }

    // Find current operator's open shift if any
    const [openShift] = await db
      .select({ id: cashShifts.id })
      .from(cashShifts)
      .where(
        and(
          eq(cashShifts.operatorId, guard.user.id),
          eq(cashShifts.status, "OPEN")
        )
      )
      .limit(1);

    const ticketCode = generateTicketCode(now);

    // Atomic batch: insert session (protected by partial unique indexes on plate & spot) + mark spot OCCUPIED
    const [insertedSession] = await db
      .insert(parkingSessions)
      .values({
        ticketCode,
        plate: plateCheck.normalized,
        vehicleType: input.vehicleType,
        vehicleBrand: sanitizeText(input.vehicleBrand, 60) || null,
        vehicleColor: sanitizeText(input.vehicleColor, 40) || null,
        helmetCount,
        spotId: chosenSpot.id,
        tariffId: activeTariff.id,
        subscriptionId: activeSub?.id ?? null,
        entryOperatorId: guard.user.id,
        shiftId: openShift?.id ?? null,
        entryTime: now,
        status: "ACTIVE",
        notes: sanitizeText(input.notes, 250) || null,
      })
      .returning();

    await db
      .update(parkingSpots)
      .set({ status: "OCCUPIED", updatedAt: now })
      .where(eq(parkingSpots.id, chosenSpot.id));

    await recordAuditLog({
      actor: guard.user,
      action: "PARKING_ENTRY_CREATED",
      resourceType: "parking_session",
      resourceId: insertedSession.id,
      request,
      metadata: {
        ticketCode,
        plate: plateCheck.normalized,
        vehicleType: input.vehicleType,
        spotCode: chosenSpot.code,
        helmetCount,
        hasSubscription: Boolean(activeSub),
      },
    });

    metric("parking.entry", 1, {
      vehicle_type: input.vehicleType,
      outcome: "success",
    });
    metric("parking.entry.duration_ms", performance.now() - startedAt);

    return NextResponse.json(
      {
        session: {
          ...insertedSession,
          spotCode: chosenSpot.code,
          spotZone: chosenSpot.zone,
          hasSubscription: Boolean(activeSub),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    metric("parking.entry", 1, { outcome: "error" });
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("parking_sessions_active_plate_uidx")) {
      return NextResponse.json(
        { error: "Esta placa ya tiene un ingreso activo en el parqueadero." },
        { status: 409 }
      );
    }
    if (msg.includes("parking_sessions_active_spot_uidx")) {
      return NextResponse.json(
        { error: "La celda acaba de ser ocupada por otro operador. Seleccione otra." },
        { status: 409 }
      );
    }
    return safeErrorResponse(err, "No se pudo registrar el ingreso del vehículo.");
  }
}
