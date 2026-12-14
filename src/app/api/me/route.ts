import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, ROLE_PERMISSIONS } from "@/lib/rbac";

export async function GET(request: Request) {
  const user = await getCurrentUser(request.headers);
  if (!user) {
    return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  }

  return NextResponse.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      roleLabel: ROLE_LABELS[user.role],
      roleDescription: ROLE_DESCRIPTIONS[user.role],
      documentId: user.documentId,
      phone: user.phone,
      permissions: ROLE_PERMISSIONS[user.role],
    },
  });
}
