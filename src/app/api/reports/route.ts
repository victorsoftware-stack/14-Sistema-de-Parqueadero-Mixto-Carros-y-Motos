import { NextResponse } from "next/server";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { parkingSessions } from "@/db/schema";
import { requireApiPermission, safeErrorResponse } from "@/lib/session";

export async function GET(request: Request) {
  const guard = await requireApiPermission(request, "reports:view", "reports");
  if (!guard.ok) return guard.response;

  try {
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const daysParam = Number(searchParams.get("days") ?? "30");
    const days = Number.isFinite(daysParam) ? Math.min(Math.max(1, Math.round(daysParam)), 365) : 30;

    const now = new Date();
    const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

    const sessions = await db
      .select()
      .from(parkingSessions)
      .where(
        and(
          gte(parkingSessions.entryTime, since),
          lte(parkingSessions.entryTime, now)
        )
      )
      .orderBy(desc(parkingSessions.entryTime))
      .limit(500);

    const completed = sessions.filter((s) => s.status === "COMPLETED");
    const voided = sessions.filter((s) => s.status === "VOIDED");
    const active = sessions.filter((s) => s.status === "ACTIVE");

    const byVehicle = {
      CAR: {
        count: completed.filter((s) => s.vehicleType === "CAR").length,
        revenue: completed
          .filter((s) => s.vehicleType === "CAR")
          .reduce((a, b) => a + b.totalAmount, 0),
        avgMinutes: 0,
      },
      MOTORCYCLE: {
        count: completed.filter((s) => s.vehicleType === "MOTORCYCLE").length,
        revenue: completed
          .filter((s) => s.vehicleType === "MOTORCYCLE")
          .reduce((a, b) => a + b.totalAmount, 0),
        avgMinutes: 0,
      },
    };

    const carDurations = completed
      .filter((s) => s.vehicleType === "CAR" && s.durationMinutes !== null)
      .map((s) => s.durationMinutes!);
    const motoDurations = completed
      .filter((s) => s.vehicleType === "MOTORCYCLE" && s.durationMinutes !== null)
      .map((s) => s.durationMinutes!);

    byVehicle.CAR.avgMinutes =
      carDurations.length > 0
        ? Math.round(carDurations.reduce((a, b) => a + b, 0) / carDurations.length)
        : 0;
    byVehicle.MOTORCYCLE.avgMinutes =
      motoDurations.length > 0
        ? Math.round(motoDurations.reduce((a, b) => a + b, 0) / motoDurations.length)
        : 0;

    const byPayment: Record<string, { count: number; total: number }> = {
      CASH: { count: 0, total: 0 },
      CARD: { count: 0, total: 0 },
      TRANSFER: { count: 0, total: 0 },
      SUBSCRIPTION: { count: 0, total: 0 },
      COURTESY: { count: 0, total: 0 },
    };

    for (const s of completed) {
      const m = s.paymentMethod ?? "CASH";
      if (!byPayment[m]) byPayment[m] = { count: 0, total: 0 };
      byPayment[m].count += 1;
      byPayment[m].total += s.totalAmount;
    }

    const totalRevenue = completed.reduce((acc, s) => acc + s.totalAmount, 0);
    const totalDiscounts = completed.reduce((acc, s) => acc + s.discountAmount, 0);

    return NextResponse.json({
      periodDays: days,
      summary: {
        totalRevenue,
        totalDiscounts,
        completedCount: completed.length,
        activeCount: active.length,
        voidedCount: voided.length,
      },
      byVehicle,
      byPayment,
      recentCompleted: completed.slice(0, 30),
    });
  } catch (err) {
    return safeErrorResponse(err, "No se pudieron generar los reportes.");
  }
}
