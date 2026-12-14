import { describe, it, expect } from "vitest";
import {
  canAccessCashShift,
  hasAnyPermission,
  hasPermission,
  isValidRole,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  ROLES,
} from "@/lib/rbac";

describe("Funcional — Matriz de Roles y Permisos RBAC (3 Niveles)", () => {
  it("define exactamente los 3 roles del sistema: ADMIN, SUPERVISOR y OPERADOR", () => {
    expect(ROLES).toEqual(["ADMIN", "SUPERVISOR", "OPERADOR"]);
    expect(isValidRole("ADMIN")).toBe(true);
    expect(isValidRole("SUPERVISOR")).toBe(true);
    expect(isValidRole("OPERADOR")).toBe(true);
    expect(isValidRole("SUPERADMIN")).toBe(false);
    expect(isValidRole("")).toBe(false);
  });

  it("ADMIN posee el 100% de los permisos del sistema", () => {
    for (const perm of PERMISSIONS) {
      expect(hasPermission("ADMIN", perm)).toBe(true);
    }
    expect(ROLE_PERMISSIONS.ADMIN.length).toBe(PERMISSIONS.length);
  });

  it("SUPERVISOR tiene control operativo, reportes, auditoría y anulaciones pero NO gestión de usuarios/tarifas/configuración", () => {
    // Allowed
    expect(hasPermission("SUPERVISOR", "dashboard:view")).toBe(true);
    expect(hasPermission("SUPERVISOR", "sessions:entry")).toBe(true);
    expect(hasPermission("SUPERVISOR", "sessions:exit")).toBe(true);
    expect(hasPermission("SUPERVISOR", "sessions:discount")).toBe(true);
    expect(hasPermission("SUPERVISOR", "sessions:void")).toBe(true);
    expect(hasPermission("SUPERVISOR", "spots:toggle_maintenance")).toBe(true);
    expect(hasPermission("SUPERVISOR", "subscriptions:manage")).toBe(true);
    expect(hasPermission("SUPERVISOR", "shifts:read_all")).toBe(true);
    expect(hasPermission("SUPERVISOR", "shifts:close_any")).toBe(true);
    expect(hasPermission("SUPERVISOR", "reports:view")).toBe(true);
    expect(hasPermission("SUPERVISOR", "reports:export")).toBe(true);
    expect(hasPermission("SUPERVISOR", "audit:read")).toBe(true);

    // Denied (Admin-only)
    expect(hasPermission("SUPERVISOR", "users:read")).toBe(false);
    expect(hasPermission("SUPERVISOR", "users:manage")).toBe(false);
    expect(hasPermission("SUPERVISOR", "tariffs:manage")).toBe(false);
    expect(hasPermission("SUPERVISOR", "spots:manage")).toBe(false);
    expect(hasPermission("SUPERVISOR", "subscriptions:delete")).toBe(false);
    expect(hasPermission("SUPERVISOR", "config:manage")).toBe(false);
  });

  it("OPERADOR cumple principio de mínimo privilegio (solo caseta y su propio turno)", () => {
    // Allowed
    expect(hasPermission("OPERADOR", "dashboard:view")).toBe(true);
    expect(hasPermission("OPERADOR", "sessions:entry")).toBe(true);
    expect(hasPermission("OPERADOR", "sessions:exit")).toBe(true);
    expect(hasPermission("OPERADOR", "spots:read")).toBe(true);
    expect(hasPermission("OPERADOR", "tariffs:read")).toBe(true);
    expect(hasPermission("OPERADOR", "subscriptions:read")).toBe(true);
    expect(hasPermission("OPERADOR", "shifts:own")).toBe(true);

    // Denied
    expect(hasPermission("OPERADOR", "sessions:discount")).toBe(false);
    expect(hasPermission("OPERADOR", "sessions:void")).toBe(false);
    expect(hasPermission("OPERADOR", "spots:toggle_maintenance")).toBe(false);
    expect(hasPermission("OPERADOR", "spots:manage")).toBe(false);
    expect(hasPermission("OPERADOR", "tariffs:manage")).toBe(false);
    expect(hasPermission("OPERADOR", "subscriptions:manage")).toBe(false);
    expect(hasPermission("OPERADOR", "shifts:read_all")).toBe(false);
    expect(hasPermission("OPERADOR", "shifts:close_any")).toBe(false);
    expect(hasPermission("OPERADOR", "reports:view")).toBe(false);
    expect(hasPermission("OPERADOR", "audit:read")).toBe(false);
    expect(hasPermission("OPERADOR", "users:manage")).toBe(false);
    expect(hasPermission("OPERADOR", "config:manage")).toBe(false);
  });

  it("aplica aislamiento de turnos de caja (anti-IDOR) para OPERADOR", () => {
    const operadorA = { id: "op_A", role: "OPERADOR" };
    const supervisor = { id: "sup_1", role: "SUPERVISOR" };
    const admin = { id: "adm_1", role: "ADMIN" };

    expect(canAccessCashShift(operadorA, "op_A", "read")).toBe(true);
    expect(canAccessCashShift(operadorA, "op_A", "close")).toBe(true);
    expect(canAccessCashShift(operadorA, "op_B", "read")).toBe(false);
    expect(canAccessCashShift(operadorA, "op_B", "close")).toBe(false);

    expect(canAccessCashShift(supervisor, "op_B", "read")).toBe(true);
    expect(canAccessCashShift(supervisor, "op_B", "close")).toBe(true);
    expect(canAccessCashShift(admin, "op_B", "close")).toBe(true);
  });

  it("hasAnyPermission evalúa correctamente conjuntos de permisos", () => {
    expect(hasAnyPermission("OPERADOR", ["users:manage", "sessions:entry"])).toBe(true);
    expect(hasAnyPermission("OPERADOR", ["users:manage", "reports:view"])).toBe(false);
    expect(hasAnyPermission(null, ["dashboard:view"])).toBe(false);
  });
});
