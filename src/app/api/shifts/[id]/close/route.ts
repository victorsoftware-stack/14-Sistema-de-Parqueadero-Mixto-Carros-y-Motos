import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import { cashShifts } from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import { canAccessCashShift } from "@/lib/rbac";
import { closeShiftSchema } from "@/lib/validation";
import { sanitizeText } from "@/lib/security";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiPermission(request, "shifts:own", "shifts");
  if (!guard.ok) return guard.response;

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = closeShiftSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Datos de cierre de caja inválidos." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [shift] = await db
      .select()
      .from(cashShifts)
      .where(eq(cashShifts.id, id))
      .limit(1);

    if (!shift) {
      return NextResponse.json({ error: "Turno de caja no encontrado." }, { status: 404 });
    }

    // Anti-IDOR ownership check (OWASP A01)
    if (!canAccessCashShift(guard.user, shift.operatorId, "close")) {
      await recordAuditLog({
        actor: guard.user,
        action: "IDOR_DENIED:cash_shift_close",
        resourceType: "cash_shift",
        resourceId: id,
        status: "DENIED",
        request,
        metadata: { ownerOperatorId: shift.operatorId },
      });
      return NextResponse.json(
        { error: "Acceso denegado: no puede cerrar el turno de caja de otro operador." },
        { status: 403 }
      );
    }

    // State transition integrity check (OWASP A08)
    if (shift.status !== "OPEN") {
      return NextResponse.json(
        { error: "Este turno de caja ya se encuentra cerrado." },
        { status: 409 }
      );
    }

    const expectedCash = shift.openingCash + shift.totalCash;
    const difference = parsed.data.declaredCash - expectedCash;

    const [closed] = await db
      .update(cashShifts)
      .set({
        closedAt: new Date(),
        expectedCash,
        declaredCash: parsed.data.declaredCash,
        difference,
        status: "CLOSED",
        closedBy: guard.user.id,
        notes: sanitizeText(parsed.data.notes, 250) || shift.notes,
      })
      .where(eq(cashShifts.id, id))
      .returning();

    await recordAuditLog({
      actor: guard.user,
      action: "CASH_SHIFT_CLOSED",
      resourceType: "cash_shift",
      resourceId: id,
      request,
      metadata: {
        expectedCash,
        declaredCash: parsed.data.declaredCash,
        difference,
        totalCard: shift.totalCard,
        totalTransfer: shift.totalTransfer,
        ticketsCount: shift.ticketsCount,
      },
    });

    metric("shifts.closed", 1, {
      role: guard.user.role,
      balanced: difference === 0 ? "true" : "false",
    });

    return NextResponse.json({ shift: closed });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo cerrar el turno de caja.");
  }
}
