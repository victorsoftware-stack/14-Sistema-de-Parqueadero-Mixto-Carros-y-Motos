import { NextResponse } from "next/server";
import { and, desc, eq, gte } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import {
  cashShifts,
  monthlySubscriptions,
  parkingConfig,
  parkingSessions,
  parkingSpots,
  tariffs,
} from "@/db/schema";
import { requireApiPermission, safeErrorResponse } from "@/lib/session";
import { calculateParkingFee } from "@/lib/parking-domain";

export async function GET(request: Request) {
  const startedAt = performance.now();
  const guard = await requireApiPermission(request, "dashboard:view", "dashboard");
  if (!guard.ok) return guard.response;

  try {
    const db = getDb();
    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);

    const [allSpots, activeSessions, todayCompleted, activeTariffs, activeSubs, openShifts, [config]] =
      await Promise.all([
        db.select().from(parkingSpots),
        db
          .select()
          .from(parkingSessions)
          .where(eq(parkingSessions.status, "ACTIVE"))
          .orderBy(desc(parkingSessions.entryTime)),
        db
          .select()
          .from(parkingSessions)
          .where(
            and(
              eq(parkingSessions.status, "COMPLETED"),
              gte(parkingSessions.exitTime, startOfDay)
            )
          ),
        db.select().from(tariffs).where(eq(tariffs.isActive, true)),
        db
          .select()
          .from(monthlySubscriptions)
          .where(eq(monthlySubscriptions.status, "ACTIVE")),
        db
          .select()
          .from(cashShifts)
          .where(
            and(
              eq(cashShifts.operatorId, guard.user.id),
              eq(cashShifts.status, "OPEN")
            )
          )
          .limit(1),
        db.select().from(parkingConfig).where(eq(parkingConfig.id, 1)).limit(1),
      ]);

    const spotStats = {
      car: {
        total: allSpots.filter((s) => s.allowedVehicleType === "CAR").length,
        occupied: allSpots.filter((s) => s.allowedVehicleType === "CAR" && s.status === "OCCUPIED").length,
        available: allSpots.filter((s) => s.allowedVehicleType === "CAR" && s.status === "AVAILABLE").length,
        maintenance: allSpots.filter((s) => s.allowedVehicleType === "CAR" && s.status === "MAINTENANCE").length,
      },
      motorcycle: {
        total: allSpots.filter((s) => s.allowedVehicleType === "MOTORCYCLE").length,
        occupied: allSpots.filter((s) => s.allowedVehicleType === "MOTORCYCLE" && s.status === "OCCUPIED").length,
        available: allSpots.filter((s) => s.allowedVehicleType === "MOTORCYCLE" && s.status === "AVAILABLE").length,
        maintenance: allSpots.filter((s) => s.allowedVehicleType === "MOTORCYCLE" && s.status === "MAINTENANCE").length,
      },
      mixed: {
        total: allSpots.filter((s) => s.allowedVehicleType === "MIXED").length,
        occupied: allSpots.filter((s) => s.allowedVehicleType === "MIXED" && s.status === "OCCUPIED").length,
        available: allSpots.filter((s) => s.allowedVehicleType === "MIXED" && s.status === "AVAILABLE").length,
        maintenance: allSpots.filter((s) => s.allowedVehicleType === "MIXED" && s.status === "MAINTENANCE").length,
      },
    };

    const tariffByType = new Map(activeTariffs.map((t) => [t.vehicleType, t]));
    const spotById = new Map(allSpots.map((s) => [s.id, s]));

    const activeCars = activeSessions.filter((s) => s.vehicleType === "CAR").length;
    const activeMotos = activeSessions.filter((s) => s.vehicleType === "MOTORCYCLE").length;
    const activeHelmets = activeSessions.reduce((acc, s) => acc + (s.helmetCount ?? 0), 0);

    const todayRevenueTotal = todayCompleted.reduce((acc, s) => acc + s.totalAmount, 0);
    const todayRevenueCars = todayCompleted
      .filter((s) => s.vehicleType === "CAR")
      .reduce((acc, s) => acc + s.totalAmount, 0);
    const todayRevenueMotos = todayCompleted
      .filter((s) => s.vehicleType === "MOTORCYCLE")
      .reduce((acc, s) => acc + s.totalAmount, 0);

    const estimatedOpenRevenue = activeSessions.reduce((acc, s) => {
      const t = tariffByType.get(s.vehicleType);
      if (!t) return acc;
      const calc = calculateParkingFee({
        entryTime: new Date(s.entryTime),
        exitTime: now,
        hasActiveSubscription: Boolean(s.subscriptionId),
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
      return acc + calc.totalAmount;
    }, 0);

    const recentActive = activeSessions.slice(0, 8).map((s) => {
      const t = tariffByType.get(s.vehicleType);
      const spot = spotById.get(s.spotId);
      const calc = t
        ? calculateParkingFee({
            entryTime: new Date(s.entryTime),
            exitTime: now,
            hasActiveSubscription: Boolean(s.subscriptionId),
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
          })
        : null;

      return {
        id: s.id,
        ticketCode: s.ticketCode,
        plate: s.plate,
        vehicleType: s.vehicleType,
        vehicleBrand: s.vehicleBrand,
        vehicleColor: s.vehicleColor,
        helmetCount: s.helmetCount,
        spotCode: spot?.code ?? "N/A",
        spotZone: spot?.zone ?? "",
        entryTime: s.entryTime,
        hasSubscription: Boolean(s.subscriptionId),
        durationMinutes: calc?.durationMinutes ?? 0,
        estimatedTotal: calc?.totalAmount ?? 0,
      };
    });

    metric("dashboard.loaded", 1, { role: guard.user.role, outcome: "success" });
    metric("dashboard.duration_ms", performance.now() - startedAt);

    return NextResponse.json({
      config: config ?? null,
      spots: spotStats,
      totals: {
        totalSpots: allSpots.length,
        occupiedSpots: allSpots.filter((s) => s.status === "OCCUPIED").length,
        availableSpots: allSpots.filter((s) => s.status === "AVAILABLE").length,
        activeCars,
        activeMotos,
        activeHelmets,
        activeSubscriptions: activeSubs.filter((s) => new Date(s.endsAt) > now).length,
        todayCompletedCount: todayCompleted.length,
        todayRevenueTotal,
        todayRevenueCars,
        todayRevenueMotos,
        estimatedOpenRevenue,
      },
      tariffs: activeTariffs,
      openShift: openShifts[0] ?? null,
      recentActive,
    });
  } catch (err) {
    metric("dashboard.loaded", 1, { outcome: "error" });
    return safeErrorResponse(err, "No se pudo cargar el tablero operativo.");
  }
}
