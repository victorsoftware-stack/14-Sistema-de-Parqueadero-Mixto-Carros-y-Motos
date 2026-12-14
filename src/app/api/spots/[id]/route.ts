import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { parkingSessions, parkingSpots } from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import { hasPermission } from "@/lib/rbac";
import { updateSpotSchema } from "@/lib/validation";
import { sanitizeText } from "@/lib/security";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiPermission(
    request,
    "spots:toggle_maintenance",
    "spots"
  );
  if (!guard.ok) return guard.response;

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateSpotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Datos de actualización inválidos." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const touchesStructure =
      data.zone !== undefined ||
      data.floor !== undefined ||
      data.allowedVehicleType !== undefined;

    if (touchesStructure && !hasPermission(guard.user.role, "spots:manage")) {
      return NextResponse.json(
        { error: "Solo el Administrador puede modificar la estructura o tipo de celda." },
        { status: 403 }
      );
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(parkingSpots)
      .where(eq(parkingSpots.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Celda no encontrada." }, { status: 404 });
    }

    if (existing.status === "OCCUPIED" && data.status && data.status !== "OCCUPIED") {
      const [activeSession] = await db
        .select({ id: parkingSessions.id })
        .from(parkingSessions)
        .where(
          and(
            eq(parkingSessions.spotId, id),
            eq(parkingSessions.status, "ACTIVE")
          )
        )
        .limit(1);
      if (activeSession) {
        return NextResponse.json(
          { error: "No puede cambiar el estado de una celda con un vehículo activo." },
          { status: 409 }
        );
      }
    }

    if (data.status === "OCCUPIED" && existing.status !== "OCCUPIED") {
      return NextResponse.json(
        { error: "Las celdas se ocupan automáticamente mediante un registro de ingreso." },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(parkingSpots)
      .set({
        status: data.status ?? existing.status,
        zone: data.zone !== undefined ? sanitizeText(data.zone, 50) : existing.zone,
        floor: data.floor !== undefined ? sanitizeText(data.floor, 30) : existing.floor,
        allowedVehicleType: data.allowedVehicleType ?? existing.allowedVehicleType,
        notes: data.notes !== undefined ? sanitizeText(data.notes, 200) || null : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(parkingSpots.id, id))
      .returning();

    await recordAuditLog({
      actor: guard.user,
      action: "SPOT_UPDATED",
      resourceType: "parking_spot",
      resourceId: id,
      request,
      metadata: {
        code: updated.code,
        previousStatus: existing.status,
        newStatus: updated.status,
      },
    });

    return NextResponse.json({ spot: updated });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo actualizar la celda.");
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiPermission(request, "spots:manage", "spots");
  if (!guard.ok) return guard.response;

  try {
    const { id } = await context.params;
    const db = getDb();

    const [existing] = await db
      .select()
      .from(parkingSpots)
      .where(eq(parkingSpots.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Celda no encontrada." }, { status: 404 });
    }
    if (existing.status === "OCCUPIED") {
      return NextResponse.json(
        { error: "No puede eliminar una celda ocupada." },
        { status: 409 }
      );
    }

    const [hasHistory] = await db
      .select({ id: parkingSessions.id })
      .from(parkingSessions)
      .where(eq(parkingSessions.spotId, id))
      .limit(1);

    if (hasHistory) {
      return NextResponse.json(
        {
          error:
            "La celda tiene historial de tiquetes. Cámbiela a estado MANTENIMIENTO en lugar de eliminarla.",
        },
        { status: 409 }
      );
    }

    await db.delete(parkingSpots).where(eq(parkingSpots.id, id));

    await recordAuditLog({
      actor: guard.user,
      action: "SPOT_DELETED",
      resourceType: "parking_spot",
      resourceId: id,
      request,
      metadata: { code: existing.code },
    });

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo eliminar la celda.");
  }
}
