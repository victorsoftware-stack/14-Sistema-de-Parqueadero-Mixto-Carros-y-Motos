export const ROLES = ["ADMIN", "SUPERVISOR", "OPERADOR"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "dashboard:view",
  "sessions:read",
  "sessions:entry",
  "sessions:exit",
  "sessions:discount",
  "sessions:void",
  "spots:read",
  "spots:toggle_maintenance",
  "spots:manage",
  "tariffs:read",
  "tariffs:manage",
  "subscriptions:read",
  "subscriptions:manage",
  "subscriptions:delete",
  "shifts:own",
  "shifts:read_all",
  "shifts:close_any",
  "reports:view",
  "reports:export",
  "audit:read",
  "users:read",
  "users:manage",
  "config:read",
  "config:manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Administrador",
  SUPERVISOR: "Supervisor",
  OPERADOR: "Operador",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  ADMIN:
    "Control total del sistema: usuarios y roles, tarifas diferenciadas, celdas, configuración global, reportes y auditoría.",
  SUPERVISOR:
    "Supervisión operativa y financiera: reportes, cortes de caja de operadores, mensualidades, descuentos, anulaciones y auditoría.",
  OPERADOR:
    "Operación de caseta: ingreso y salida de carros y motos, cobro automático, recibos y manejo de su propio turno de caja.",
};

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMIN: [...PERMISSIONS],
  SUPERVISOR: [
    "dashboard:view",
    "sessions:read",
    "sessions:entry",
    "sessions:exit",
    "sessions:discount",
    "sessions:void",
    "spots:read",
    "spots:toggle_maintenance",
    "tariffs:read",
    "subscriptions:read",
    "subscriptions:manage",
    "shifts:own",
    "shifts:read_all",
    "shifts:close_any",
    "reports:view",
    "reports:export",
    "audit:read",
    "config:read",
  ],
  OPERADOR: [
    "dashboard:view",
    "sessions:read",
    "sessions:entry",
    "sessions:exit",
    "spots:read",
    "tariffs:read",
    "subscriptions:read",
    "shifts:own",
    "config:read",
  ],
};

export function isValidRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function hasPermission(role: string | null | undefined, permission: Permission): boolean {
  if (!isValidRole(role)) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function hasAnyPermission(
  role: string | null | undefined,
  permissions: readonly Permission[]
): boolean {
  return permissions.some((p) => hasPermission(role, p));
}

/**
 * Anti-IDOR ownership guard for cash shifts (OWASP A01).
 */
export function canAccessCashShift(
  actor: { id: string; role: string },
  shiftOperatorId: string,
  action: "read" | "close" = "read"
): boolean {
  if (!isValidRole(actor.role)) return false;
  if (action === "read" && hasPermission(actor.role, "shifts:read_all")) return true;
  if (action === "close" && hasPermission(actor.role, "shifts:close_any")) return true;
  return actor.id === shiftOperatorId;
}
