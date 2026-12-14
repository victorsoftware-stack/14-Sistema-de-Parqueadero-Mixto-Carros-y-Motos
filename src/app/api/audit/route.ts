import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema";
import { requireApiPermission, safeErrorResponse } from "@/lib/session";

export async function GET(request: Request) {
  const guard = await requireApiPermission(request, "audit:read", "audit");
  if (!guard.ok) return guard.response;

  try {
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const statusFilter = searchParams.get("status");

    const logs =
      statusFilter && ["SUCCESS", "DENIED", "FAILURE"].includes(statusFilter)
        ? await db
            .select()
            .from(auditLogs)
            .where(eq(auditLogs.status, statusFilter))
            .orderBy(desc(auditLogs.createdAt))
            .limit(100)
        : await db
            .select()
            .from(auditLogs)
            .orderBy(desc(auditLogs.createdAt))
            .limit(100);

    return NextResponse.json({ logs });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo consultar la auditoría de seguridad.");
  }
}
