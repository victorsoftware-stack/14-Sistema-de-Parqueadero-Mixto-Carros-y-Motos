import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, ROLE_PERMISSIONS } from "@/lib/rbac";
import { ParkingAppShell } from "@/components/parking/ParkingAppShell";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <ParkingAppShell
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        roleLabel: ROLE_LABELS[user.role],
        roleDescription: ROLE_DESCRIPTIONS[user.role],
        permissions: [...ROLE_PERMISSIONS[user.role]],
      }}
    />
  );
}
