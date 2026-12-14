import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import { cashShifts, user as userTable } from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import { hasPermission } from "@/lib/rbac";
import { openShiftSchema } from "@/lib/validation";
import { sanitizeText } from "@/lib/security";

export async function GET(request: Request) {
  const guard = await requireApiPermission(request, "shifts:own", "shifts");
  if (!guard.ok) return guard.response;

  try {
    const db = getDb();
    const canReadAll = hasPermission(guard.user.role, "shifts:read_all");

    const [shifts, users] = await Promise.all([
      canReadAll
        ? db.select().from(cashShifts).orderBy(desc(cashShifts.openedAt)).limit(60)
        : db
            .select()
            .from(cashShifts)
            .where(eq(cashShifts.operatorId, guard.user.id))
            .orderBy(desc(cashShifts.openedAt))
            .limit(30),
      db.select({ id: userTable.id, name: userTable.name, role: userTable.role }).from(userTable),
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));

    return NextResponse.json({
      shifts: shifts.map((s) => ({
        ...s,
        operatorName: userMap.get(s.operatorId)?.name ?? "Operador",
        operatorRole: userMap.get(s.operatorId)?.role ?? "OPERADOR",
        closedByName: s.closedBy ? (userMap.get(s.closedBy)?.name ?? null) : null,
      })),
    });
  } catch (err) {
    return safeErrorResponse(err, "No se pudieron consultar los turnos de caja.");
  }
}

export async function POST(request: Request) {
  const guard = await requireApiPermission(request, "shifts:own", "shifts");
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json().catch(() => null);
    const parsed = openShiftSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Base inicial inválida." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [existingOpen] = await db
      .select({ id: cashShifts.id })
      .from(cashShifts)
      .where(
        and(
          eq(cashShifts.operatorId, guard.user.id),
          eq(cashShifts.status, "OPEN")
        )
      )
      .limit(1);

    if (existingOpen) {
      return NextResponse.json(
        { error: "Ya tienes un turno de caja abierto. Ciérralo antes de abrir uno nuevo." },
        { status: 409 }
      );
    }

    const [created] = await db
      .insert(cashShifts)
      .values({
        operatorId: guard.user.id,
        openingCash: parsed.data.openingCash,
        expectedCash: parsed.data.openingCash,
        status: "OPEN",
        notes: sanitizeText(parsed.data.notes, 250) || null,
      })
      .returning();

    await recordAuditLog({
      actor: guard.user,
      action: "CASH_SHIFT_OPENED",
      resourceType: "cash_shift",
      resourceId: created.id,
      request,
      metadata: { openingCash: created.openingCash },
    });

    metric("shifts.opened", 1, { role: guard.user.role });

    return NextResponse.json({ shift: created }, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo abrir el turno de caja.");
  }
}
