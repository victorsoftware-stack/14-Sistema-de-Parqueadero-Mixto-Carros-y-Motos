import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextResponse } from "next/server";

// Mock session guard to test route-level RBAC and validation contracts cleanly without mutating prod DB
const mockGuard = vi.fn();
vi.mock("@/lib/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/session")>();
  return {
    ...actual,
    requireApiPermission: (...args: unknown[]) => mockGuard(...args),
    recordAuditLog: vi.fn().mockResolvedValue(undefined),
  };
});

import { POST as createSession } from "@/app/api/sessions/route";
import { PATCH as updateTariff } from "@/app/api/tariffs/route";
import { POST as createUser } from "@/app/api/users/route";
import { POST as voidSession } from "@/app/api/sessions/[id]/void/route";

describe("Funcional — Contratos de Validación en Route Handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rechaza ingreso de carro con placa en formato de moto (HTTP 400)", async () => {
    mockGuard.mockResolvedValue({
      ok: true,
      user: { id: "usr_op", name: "Op", email: "op@parkmix.co", role: "OPERADOR", isActive: true },
    });

    const req = new Request("http://localhost:3000/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plate: "ABC12D", // formato de moto
        vehicleType: "CAR",
      }),
    });

    const res = await createSession(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain("Placa de carro inválida");
  });

  it("rechaza ingreso de moto con más de 2 cascos (HTTP 400)", async () => {
    mockGuard.mockResolvedValue({
      ok: true,
      user: { id: "usr_op", name: "Op", email: "op@parkmix.co", role: "OPERADOR", isActive: true },
    });

    const req = new Request("http://localhost:3000/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plate: "HLP64F",
        vehicleType: "MOTORCYCLE",
        helmetCount: 5,
      }),
    });

    const res = await createSession(req);
    expect(res.status).toBe(400);
  });

  it("rechaza creación de usuario con contraseña débil incluso siendo ADMIN (HTTP 400)", async () => {
    mockGuard.mockResolvedValue({
      ok: true,
      user: { id: "usr_adm", name: "Admin", email: "admin@parkmix.co", role: "ADMIN", isActive: true },
    });

    const req = new Request("http://localhost:3000/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Nuevo Operador",
        email: "nuevo@parkmix.co",
        password: "password123", // sin mayúscula ni símbolo
        role: "OPERADOR",
      }),
    });

    const res = await createUser(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toMatch(/mayúscula|carácter especial/i);
  });

  it("rechaza anulación de tiquete sin motivo suficiente (HTTP 400)", async () => {
    mockGuard.mockResolvedValue({
      ok: true,
      user: {
        id: "usr_sup",
        name: "Sup",
        email: "sup@parkmix.co",
        role: "SUPERVISOR",
        isActive: true,
      },
    });

    const req = new Request("http://localhost:3000/api/sessions/11111111-1111-1111-1111-111111111111/void", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "mal" }),
    });

    const res = await voidSession(req, {
      params: Promise.resolve({ id: "11111111-1111-1111-1111-111111111111" }),
    });
    expect(res.status).toBe(400);
  });

  it("retorna 403 cuando la guardia RBAC deniega actualización de tarifas", async () => {
    mockGuard.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Acceso denegado" }, { status: 403 }),
    });

    const req = new Request("http://localhost:3000/api/tariffs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    const res = await updateTariff(req);
    expect(res.status).toBe(403);
  });
});
