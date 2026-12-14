import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import {
  cashShifts,
  parkingSessions,
  parkingSpots,
  tariffs,
} from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import { hasPermission } from "@/lib/rbac";
import { calculateParkingFee } from "@/lib/parking-domain";
import { exitSessionSchema } from "@/lib/validation";
import { sanitizeText } from "@/lib/security";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = performance.now();
  const guard = await requireApiPermission(request, "sessions:exit", "sessions");
  if (!guard.ok) return guard.response;

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = exitSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Datos de salida inválidos.",
          details: parsed.error.issues.map((i) => i.message),
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const isCourtesy = input.paymentMethod === "COURTESY";
    const wantsDiscount = input.discountAmount > 0 || isCourtesy;

    // RBAC check for manual discounts or courtesy waivers (OWASP A01 / A04)
    if (wantsDiscount && !hasPermission(guard.user.role, "sessions:discount")) {
      await recordAuditLog({
        actor: guard.user,
        action: "RBAC_DENIED:sessions:discount",
        resourceType: "parking_session",
        resourceId: id,
        status: "DENIED",
        request,
        metadata: {
          discountAmount: input.discountAmount,
          paymentMethod: input.paymentMethod,
        },
      });
      return NextResponse.json(
        {
          error:
            "Solo un Administrador o Supervisor puede autorizar descuentos o cortesías.",
        },
        { status: 403 }
      );
    }

    if (wantsDiscount && sanitizeText(input.discountReason, 200).length < 4) {
      return NextResponse.json(
        { error: "Debe registrar un motivo válido para el descuento o cortesía." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [sessionRow] = await db
      .select()
      .from(parkingSessions)
      .where(eq(parkingSessions.id, id))
      .limit(1);

    if (!sessionRow) {
      return NextResponse.json({ error: "Tiquete no encontrado." }, { status: 404 });
    }

    // State integrity check (OWASP A08)
    if (sessionRow.status !== "ACTIVE") {
      return NextResponse.json(
        { error: `El tiquete ya fue procesado (estado actual: ${sessionRow.status}).` },
        { status: 409 }
      );
    }

    // Load tariff snapshot
    const [tariffRow] = sessionRow.tariffId
      ? await db
          .select()
          .from(tariffs)
          .where(eq(tariffs.id, sessionRow.tariffId))
          .limit(1)
      : await db
          .select()
          .from(tariffs)
          .where(
            and(
              eq(tariffs.vehicleType, sessionRow.vehicleType),
              eq(tariffs.isActive, true)
            )
          )
          .limit(1);

    if (!tariffRow) {
      return NextResponse.json(
        { error: "No se encontró tarifa asociada para liquidar el tiquete." },
        { status: 422 }
      );
    }

    const exitTime = new Date();
    const hasSub = Boolean(sessionRow.subscriptionId);

    // Authoritative server-side fee calculation (OWASP A04)
    let fee;
    try {
      fee = calculateParkingFee({
        entryTime: new Date(sessionRow.entryTime),
        exitTime,
        hasActiveSubscription: hasSub,
        discountAmount: input.discountAmount,
        isCourtesy,
        tariff: {
          minuteRate: tariffRow.minuteRate,
          hourRate: tariffRow.hourRate,
          fractionMinutes: tariffRow.fractionMinutes,
          dailyMaxRate: tariffRow.dailyMaxRate,
          nightFlatRate: tariffRow.nightFlatRate,
          nightStartHour: tariffRow.nightStartHour,
          nightEndHour: tariffRow.nightEndHour,
          graceMinutes: tariffRow.graceMinutes,
          billingMode: tariffRow.billingMode as "MINUTE" | "FRACTION" | "HOUR",
        },
      });
    } catch (e) {
      return NextResponse.json(
        { error: e instanceof Error ? e.message : "Descuento inválido." },
        { status: 400 }
      );
    }

    const finalPaymentMethod = hasSub
      ? "SUBSCRIPTION"
      : isCourtesy
      ? "COURTESY"
      : input.paymentMethod;

    let amountReceived = input.amountReceived ?? fee.totalAmount;
    let changeGiven = 0;

    if (finalPaymentMethod === "CASH") {
      if (amountReceived < fee.totalAmount) {
        return NextResponse.json(
          { error: "El monto recibido en efectivo es inferior al total a pagar." },
          { status: 400 }
        );
      }
      changeGiven = amountReceived - fee.totalAmount;
    } else {
      amountReceived = fee.totalAmount;
      changeGiven = 0;
    }

    // Resolve operator's active open shift to record cash collection
    const [openShift] = await db
      .select()
      .from(cashShifts)
      .where(
        and(
          eq(cashShifts.operatorId, guard.user.id),
          eq(cashShifts.status, "OPEN")
        )
      )
      .limit(1);

    const [updatedSession] = await db
      .update(parkingSessions)
      .set({
        exitOperatorId: guard.user.id,
        shiftId: openShift?.id ?? sessionRow.shiftId,
        exitTime,
        durationMinutes: fee.durationMinutes,
        subtotal: fee.subtotal,
        discountAmount: fee.discountAmount,
        discountReason: wantsDiscount ? sanitizeText(input.discountReason, 200) : null,
        totalAmount: fee.totalAmount,
        paymentMethod: finalPaymentMethod,
        amountReceived,
        changeGiven,
        status: "COMPLETED",
        notes: sanitizeText(input.notes, 250) || sessionRow.notes,
      })
      .where(and(eq(parkingSessions.id, id), eq(parkingSessions.status, "ACTIVE")))
      .returning();

    if (!updatedSession) {
      return NextResponse.json(
        { error: "El tiquete ya fue liquidado por otra operación." },
        { status: 409 }
      );
    }

    // Release parking spot
    await db
      .update(parkingSpots)
      .set({ status: "AVAILABLE", updatedAt: exitTime })
      .where(eq(parkingSpots.id, sessionRow.spotId));

    // Update operator's open cash shift atomically
    if (openShift) {
      const cashDelta = finalPaymentMethod === "CASH" ? fee.totalAmount : 0;
      const cardDelta = finalPaymentMethod === "CARD" ? fee.totalAmount : 0;
      const transferDelta = finalPaymentMethod === "TRANSFER" ? fee.totalAmount : 0;

      await db
        .update(cashShifts)
        .set({
          totalCash: sql`${cashShifts.totalCash} + ${cashDelta}`,
          expectedCash: sql`${cashShifts.expectedCash} + ${cashDelta}`,
          totalCard: sql`${cashShifts.totalCard} + ${cardDelta}`,
          totalTransfer: sql`${cashShifts.totalTransfer} + ${transferDelta}`,
          ticketsCount: sql`${cashShifts.ticketsCount} + 1`,
        })
        .where(eq(cashShifts.id, openShift.id));
    }

    await recordAuditLog({
      actor: guard.user,
      action: "PARKING_EXIT_COMPLETED",
      resourceType: "parking_session",
      resourceId: updatedSession.id,
      request,
      metadata: {
        ticketCode: updatedSession.ticketCode,
        plate: updatedSession.plate,
        vehicleType: updatedSession.vehicleType,
        durationMinutes: fee.durationMinutes,
        subtotal: fee.subtotal,
        discountAmount: fee.discountAmount,
        totalAmount: fee.totalAmount,
        paymentMethod: finalPaymentMethod,
      },
    });

    metric("parking.exit", 1, {
      vehicle_type: updatedSession.vehicleType,
      payment_method: finalPaymentMethod,
      outcome: "success",
    });
    metric("parking.exit.duration_ms", performance.now() - startedAt);

    return NextResponse.json({
      session: updatedSession,
      receipt: {
        ...fee,
        paymentMethod: finalPaymentMethod,
        amountReceived,
        changeGiven,
      },
    });
  } catch (err) {
    metric("parking.exit", 1, { outcome: "error" });
    return safeErrorResponse(err, "No se pudo procesar la salida del vehículo.");
  }
}
