import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { get, put } from "@vercel/blob";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import { parkingSessions } from "@/db/schema";
import {
  recordAuditLog,
  requireApiPermission,
  safeErrorResponse,
} from "@/lib/session";
import {
  MAX_VEHICLE_PHOTO_BYTES,
  validateImageBuffer,
} from "@/lib/image-validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = performance.now();
  const guard = await requireApiPermission(request, "sessions:entry", "session_photo");
  if (!guard.ok) return guard.response;

  try {
    const { id } = await context.params;
    const db = getDb();

    const [sessionRow] = await db
      .select({ id: parkingSessions.id, plate: parkingSessions.plate })
      .from(parkingSessions)
      .where(eq(parkingSessions.id, id))
      .limit(1);

    if (!sessionRow) {
      return NextResponse.json({ error: "Tiquete no encontrado." }, { status: 404 });
    }

    const formData = await request.formData().catch(() => null);
    const file = formData?.get("photo");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Debe adjuntar una fotografía en el campo 'photo'." },
        { status: 400 }
      );
    }

    if (file.size > MAX_VEHICLE_PHOTO_BYTES) {
      return NextResponse.json(
        { error: "La fotografía excede el máximo de 3 MB." },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const check = validateImageBuffer(bytes);
    if (!check.valid || !check.mimeType || !check.extension) {
      metric("parking.photo_upload", 1, { outcome: "rejected" });
      return NextResponse.json({ error: check.error }, { status: 400 });
    }

    const now = new Date();
    const ym = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    const rand = crypto.randomBytes(6).toString("hex");
    const pathname = `vehicles/${ym}/${sessionRow.id}-${rand}.${check.extension}`;

    const blob = await put(pathname, Buffer.from(bytes), {
      access: "private",
      contentType: check.mimeType,
      addRandomSuffix: false,
    });

    await db
      .update(parkingSessions)
      .set({ entryPhotoPathname: blob.pathname })
      .where(eq(parkingSessions.id, sessionRow.id));

    await recordAuditLog({
      actor: guard.user,
      action: "VEHICLE_PHOTO_UPLOADED",
      resourceType: "parking_session",
      resourceId: sessionRow.id,
      request,
      metadata: {
        plate: sessionRow.plate,
        mimeType: check.mimeType,
        sizeBytes: bytes.byteLength,
      },
    });

    metric("parking.photo_upload", 1, { outcome: "success" });
    metric("parking.photo_upload.duration_ms", performance.now() - startedAt);

    return NextResponse.json(
      {
        uploaded: true,
        pathname: blob.pathname,
        photoUrl: `/api/sessions/${sessionRow.id}/photo`,
      },
      { status: 201 }
    );
  } catch (err) {
    metric("parking.photo_upload", 1, { outcome: "error" });
    return safeErrorResponse(err, "No se pudo almacenar la fotografía del vehículo.");
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiPermission(request, "sessions:read", "session_photo");
  if (!guard.ok) return guard.response;

  try {
    const { id } = await context.params;
    const db = getDb();

    const [sessionRow] = await db
      .select({
        id: parkingSessions.id,
        entryPhotoPathname: parkingSessions.entryPhotoPathname,
      })
      .from(parkingSessions)
      .where(eq(parkingSessions.id, id))
      .limit(1);

    if (!sessionRow?.entryPhotoPathname) {
      return NextResponse.json(
        { error: "Este tiquete no tiene fotografía registrada." },
        { status: 404 }
      );
    }

    const blobResult = await get(sessionRow.entryPhotoPathname, {
      access: "private",
    });

    if (!blobResult || blobResult.statusCode !== 200 || !blobResult.stream) {
      return NextResponse.json(
        { error: "Fotografía no disponible en almacenamiento privado." },
        { status: 404 }
      );
    }

    return new NextResponse(blobResult.stream, {
      status: 200,
      headers: {
        "Content-Type": blobResult.blob.contentType || "image/jpeg",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store, max-age=0",
        "Content-Disposition": "inline",
      },
    });
  } catch (err) {
    return safeErrorResponse(err, "No se pudo recuperar la fotografía privada.");
  }
}
