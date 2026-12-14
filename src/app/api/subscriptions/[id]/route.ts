import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { monthlySubscriptions } from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import { updateSubscriptionSchema } from "@/lib/validation";
import { sanitizeText } from "@/lib/security";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiPermission(
    request,
    "subscriptions:manage",
    "subscriptions"
  );
  if (!guard.ok) return guard.response;

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateSubscriptionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Datos inválidos." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(monthlySubscriptions)
      .where(eq(monthlySubscriptions.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Mensualidad no encontrada." }, { status: 404 });
    }

    const nextEndsAt = parsed.data.endsAt ? new Date(parsed.data.endsAt) : existing.endsAt;
    if (nextEndsAt <= existing.startsAt) {
      return NextResponse.json(
        { error: "La fecha de vencimiento debe ser posterior a la fecha de inicio." },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(monthlySubscriptions)
      .set({
        status: parsed.data.status ?? existing.status,
        endsAt: nextEndsAt,
        monthlyFee: parsed.data.monthlyFee ?? existing.monthlyFee,
        ownerPhone:
          parsed.data.ownerPhone !== undefined
            ? sanitizeText(parsed.data.ownerPhone, 25)
            : existing.ownerPhone,
        notes:
          parsed.data.notes !== undefined
            ? sanitizeText(parsed.data.notes, 250) || null
            : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(monthlySubscriptions.id, id))
      .returning();

    await recordAuditLog({
      actor: guard.user,
      action: "SUBSCRIPTION_UPDATED",
      resourceType: "monthly_subscription",
      resourceId: id,
      request,
      metadata: { plate: updated.plate, status: updated.status },
    });

    return NextResponse.json({ subscription: updated });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo actualizar la mensualidad.");
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiPermission(
    request,
    "subscriptions:delete",
    "subscriptions"
  );
  if (!guard.ok) return guard.response;

  try {
    const { id } = await context.params;
    const db = getDb();
    const [existing] = await db
      .select()
      .from(monthlySubscriptions)
      .where(eq(monthlySubscriptions.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Mensualidad no encontrada." }, { status: 404 });
    }

    await db.delete(monthlySubscriptions).where(eq(monthlySubscriptions.id, id));

    await recordAuditLog({
      actor: guard.user,
      action: "SUBSCRIPTION_DELETED",
      resourceType: "monthly_subscription",
      resourceId: id,
      request,
      metadata: { plate: existing.plate },
    });

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo eliminar la mensualidad.");
  }
}
