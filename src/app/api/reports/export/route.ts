import { NextResponse } from "next/server";
import { desc, gte } from "drizzle-orm";
import { getDb } from "@/db";
import { parkingSessions } from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import { escapeCsvCell } from "@/lib/security";

export async function GET(request: Request) {
  const guard = await requireApiPermission(request, "reports:export", "reports");
  if (!guard.ok) return guard.response;

  try {
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const daysParam = Number(searchParams.get("days") ?? "30");
    const days = Number.isFinite(daysParam) ? Math.min(Math.max(1, Math.round(daysParam)), 365) : 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const rows = await db
      .select()
      .from(parkingSessions)
      .where(gte(parkingSessions.entryTime, since))
      .orderBy(desc(parkingSessions.entryTime))
      .limit(1000);

    const headers = [
      "Tiquete",
      "Placa",
      "Tipo Vehículo",
      "Marca",
      "Color",
      "Cascos",
      "Ingreso",
      "Salida",
      "Minutos",
      "Subtotal COP",
      "Descuento COP",
      "Total COP",
      "Método Pago",
      "Estado",
      "Notas",
    ];

    const lines = [
      headers.map(escapeCsvCell).join(","),
      ...rows.map((r) =>
        [
          r.ticketCode,
          r.plate,
          r.vehicleType === "CAR" ? "Carro" : "Moto",
          r.vehicleBrand ?? "",
          r.vehicleColor ?? "",
          r.helmetCount,
          new Date(r.entryTime).toISOString(),
          r.exitTime ? new Date(r.exitTime).toISOString() : "",
          r.durationMinutes ?? "",
          r.subtotal,
          r.discountAmount,
          r.totalAmount,
          r.paymentMethod ?? "",
          r.status,
          r.notes ?? "",
        ]
          .map(escapeCsvCell)
          .join(",")
      ),
    ];

    const csv = `\uFEFF${lines.join("\r\n")}`;

    await recordAuditLog({
      actor: guard.user,
      action: "REPORT_CSV_EXPORTED",
      resourceType: "report",
      request,
      metadata: { days, rowsCount: rows.length },
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="parkmix-reporte-${days}d.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo exportar el reporte CSV.");
  }
}
