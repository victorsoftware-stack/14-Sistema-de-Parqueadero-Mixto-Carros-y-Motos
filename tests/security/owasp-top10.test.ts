import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import nextConfig, { SECURITY_HEADERS } from "../../next.config";
import {
  escapeCsvCell,
  isSafeExternalUrl,
  safeRedirectPath,
  sanitizeForLog,
  sanitizeText,
  validateCsrfOrigin,
  validatePasswordStrength,
} from "@/lib/security";
import {
  canAccessCashShift,
  hasPermission,
} from "@/lib/rbac";
import {
  calculateParkingFee,
  generateTicketCode,
  isSpotCompatible,
  validatePlateForVehicle,
} from "@/lib/parking-domain";
import {
  createSpotSchema,
  createSubscriptionSchema,
  createUserSchema,
  entrySessionSchema,
  exitSessionSchema,
  updateConfigSchema,
  updateUserSchema,
} from "@/lib/validation";
import { safeErrorResponse } from "@/lib/session";
import { validateImageBuffer, MAX_VEHICLE_PHOTO_BYTES } from "@/lib/image-validation";

const ROOT = process.cwd();

describe("OWASP Top 10 — Suite Automatizada de Seguridad (A01 a A10)", () => {
  // ==========================================================================
  // A01:2021 — Broken Access Control
  // ==========================================================================
  describe("A01:2021 — Broken Access Control", () => {
    it("impide escalada vertical: OPERADOR y SUPERVISOR no tienen permisos administrativos", () => {
      expect(hasPermission("OPERADOR", "users:manage")).toBe(false);
      expect(hasPermission("OPERADOR", "tariffs:manage")).toBe(false);
      expect(hasPermission("OPERADOR", "sessions:void")).toBe(false);
      expect(hasPermission("OPERADOR", "sessions:discount")).toBe(false);
      expect(hasPermission("OPERADOR", "audit:read")).toBe(false);
      expect(hasPermission("OPERADOR", "reports:export")).toBe(false);

      expect(hasPermission("SUPERVISOR", "users:manage")).toBe(false);
      expect(hasPermission("SUPERVISOR", "tariffs:manage")).toBe(false);
      expect(hasPermission("SUPERVISOR", "config:manage")).toBe(false);
      expect(hasPermission("SUPERVISOR", "spots:manage")).toBe(false);
    });

    it("impide escalada horizontal (IDOR) en cierre/lectura de turnos de caja ajenos", () => {
      const attackerOperator = { id: "usr_op_1", role: "OPERADOR" };
      expect(canAccessCashShift(attackerOperator, "usr_op_2", "read")).toBe(false);
      expect(canAccessCashShift(attackerOperator, "usr_op_2", "close")).toBe(false);
    });

    it("bloquea Mass Assignment mediante esquemas Zod .strict()", () => {
      const massAssignedEntry = entrySessionSchema.safeParse({
        plate: "ABC123",
        vehicleType: "CAR",
        totalAmount: 0,
        status: "COMPLETED",
        role: "ADMIN",
      });
      expect(massAssignedEntry.success).toBe(false);

      const massAssignedUpdate = updateUserSchema.safeParse({
        name: "Atacante",
        emailVerified: true,
        passwordHash: "hacked",
      });
      expect(massAssignedUpdate.success).toBe(false);
    });

    it("bloquea peticiones CSRF con Origin o Referer externo distinto al Host", () => {
      const evilOriginReq = new Request("https://parkmix.vercel.app/api/tariffs", {
        method: "PATCH",
        headers: {
          host: "parkmix.vercel.app",
          origin: "https://evil-phishing.example",
        },
      });
      expect(validateCsrfOrigin(evilOriginReq)).toBe(false);

      const nullOriginReq = new Request("https://parkmix.vercel.app/api/sessions", {
        method: "POST",
        headers: {
          host: "parkmix.vercel.app",
          origin: "null",
        },
      });
      expect(validateCsrfOrigin(nullOriginReq)).toBe(false);

      const crossSiteFetchReq = new Request("https://parkmix.vercel.app/api/users", {
        method: "POST",
        headers: {
          host: "parkmix.vercel.app",
          "sec-fetch-site": "cross-site",
        },
      });
      expect(validateCsrfOrigin(crossSiteFetchReq)).toBe(false);

      const legitimateReq = new Request("https://parkmix.vercel.app/api/sessions", {
        method: "POST",
        headers: {
          host: "parkmix.vercel.app",
          origin: "https://parkmix.vercel.app",
        },
      });
      expect(validateCsrfOrigin(legitimateReq)).toBe(true);
    });
  });

  // ==========================================================================
  // A02:2021 — Cryptographic Failures
  // ==========================================================================
  describe("A02:2021 — Cryptographic Failures", () => {
    it("hashea contraseñas con scrypt + salt aleatorio único (nunca texto plano)", async () => {
      const plain = "AdminPark#2026!";
      const hash1 = await hashPassword(plain);
      const hash2 = await hashPassword(plain);

      expect(hash1).not.toBe(plain);
      expect(hash1).not.toContain(plain);
      expect(hash1).not.toBe(hash2); // salt único por hash
      expect(await verifyPassword({ hash: hash1, password: plain })).toBe(true);
      expect(await verifyPassword({ hash: hash1, password: "WrongPassword#1" })).toBe(false);
    });

    it("genera códigos de tiquete con aleatoriedad criptográfica no secuencial", () => {
      const codes = new Set<string>();
      for (let i = 0; i < 200; i++) {
        codes.add(generateTicketCode());
      }
      expect(codes.size).toBe(200);
    });

    it("configura cookies seguras HttpOnly, SameSite=Lax y Secure en producción", () => {
      const authSrc = fs.readFileSync(path.join(ROOT, "src/lib/auth.ts"), "utf8");
      expect(authSrc).toContain("httpOnly: true");
      expect(authSrc).toContain('sameSite: "lax"');
      expect(authSrc).toContain("useSecureCookies: isProd");
      expect(authSrc).toContain("input: false");
    });

    it("la ruta /api/users selecciona columnas explícitas y jamás expone contraseñas ni tokens", () => {
      const usersRoute = fs.readFileSync(
        path.join(ROOT, "src/app/api/users/route.ts"),
        "utf8"
      );
      expect(usersRoute).not.toContain("account.password");
      expect(usersRoute).toContain("email: userTable.email");
      expect(usersRoute).toContain("role: userTable.role");
    });

    it("la pantalla de login jamás embebe contraseñas hardcodeadas en el bundle de cliente", () => {
      const loginSrc = fs.readFileSync(
        path.join(ROOT, "src/app/login/page.tsx"),
        "utf8"
      );
      expect(loginSrc).not.toContain("AdminPark#2026!");
      expect(loginSrc).not.toContain("SuperPark#2026!");
      expect(loginSrc).not.toContain("OperaPark#2026!");
      expect(loginSrc).toContain("NEXT_PUBLIC_DEMO_MODE");
    });
  });

  // ==========================================================================
  // A03:2021 — Injection (SQLi, XSS, CSV Formula Injection)
  // ==========================================================================
  describe("A03:2021 — Injection", () => {
    it("bloquea payloads de SQL Injection en placas de carros y motos", () => {
      const sqliPayloads = [
        "' OR '1'='1",
        "ABC123'; DROP TABLE parking_sessions;--",
        "1 UNION SELECT password FROM account",
        "ABC123\" OR 1=1 --",
        "HLP64F; DELETE FROM user;",
      ];

      for (const payload of sqliPayloads) {
        expect(validatePlateForVehicle(payload, "CAR").valid).toBe(false);
        expect(validatePlateForVehicle(payload, "MOTORCYCLE").valid).toBe(false);
      }
    });

    it("sanitiza payloads XSS en campos de texto libre", () => {
      const xss1 = sanitizeText("<script>alert('XSS')</script>Cliente VIP");
      expect(xss1).not.toContain("<script>");
      expect(xss1).not.toContain("alert");
      expect(xss1).toContain("Cliente VIP");

      const xss2 = sanitizeText('<img src=x onerror="alert(1)">Nota');
      expect(xss2).not.toContain("<img");
      expect(xss2).not.toContain("onerror");

      const xss3 = sanitizeText("javascript:alert(document.cookie)");
      expect(xss3.toLowerCase()).not.toContain("javascript:");
    });

    it("neutraliza CSV Formula Injection (DDE / Excel) en exportaciones de reportes", () => {
      expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe(`"'=CMD|' /C calc'!A0"`);
      expect(escapeCsvCell("+1+1")).toBe(`"'+1+1"`);
      expect(escapeCsvCell("-2+3")).toBe(`"'-2+3"`);
      expect(escapeCsvCell("@SUM(A1:A10)")).toBe(`"'@SUM(A1:A10)"`);
      expect(escapeCsvCell("\t=HYPERLINK(\"http://evil\")")).toMatch(/^"'\t/);
    });
  });

  // ==========================================================================
  // A04:2021 — Insecure Design
  // ==========================================================================
  describe("A04:2021 — Insecure Design", () => {
    it("impide manipulación del monto total desde el cliente en el endpoint de salida", () => {
      const tamperedExit = exitSessionSchema.safeParse({
        paymentMethod: "CASH",
        amountReceived: 0,
        totalAmount: 0, // campo prohibido, debe calcularlo solo el servidor
        subtotal: 0,
      });
      expect(tamperedExit.success).toBe(false);
    });

    it("impide descuentos superiores al subtotal calculado", () => {
      const entry = new Date("2026-12-14T10:00:00Z");
      const exit = new Date("2026-12-14T11:00:00Z");
      expect(() =>
        calculateParkingFee({
          entryTime: entry,
          exitTime: exit,
          discountAmount: 999_999,
          tariff: {
            minuteRate: 95,
            hourRate: 5200,
            fractionMinutes: 15,
            dailyMaxRate: 26000,
            nightFlatRate: 14000,
            graceMinutes: 10,
            billingMode: "MINUTE",
          },
        })
      ).toThrow();
    });

    it("impide cruzar vehículos en celdas incompatibles y define índices parciales únicos anti-race condition", () => {
      expect(isSpotCompatible("MOTORCYCLE", "CAR")).toBe(false);
      expect(isSpotCompatible("CAR", "MOTORCYCLE")).toBe(false);

      const schemaSrc = fs.readFileSync(path.join(ROOT, "src/db/schema.ts"), "utf8");
      expect(schemaSrc).toContain("parking_sessions_active_plate_uidx");
      expect(schemaSrc).toContain("parking_sessions_active_spot_uidx");
      expect(schemaSrc).toContain("cash_shifts_open_operator_uidx");
    });

    it("rechaza archivos maliciosos (SVG XSS, HTML, ejecutables y >3MB) en carga de fotos privadas", () => {
      const svgPayload = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');
      const htmlPayload = new TextEncoder().encode("<html><script>alert(1)</script></html>");
      const exePayload = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0, 0, 0, 0, 0, 0]);
      const oversized = new Uint8Array(MAX_VEHICLE_PHOTO_BYTES + 10);
      oversized[0] = 0xff;
      oversized[1] = 0xd8;
      oversized[2] = 0xff;

      expect(validateImageBuffer(svgPayload).valid).toBe(false);
      expect(validateImageBuffer(htmlPayload).valid).toBe(false);
      expect(validateImageBuffer(exePayload).valid).toBe(false);
      expect(validateImageBuffer(oversized).valid).toBe(false);

      const photoRoute = fs.readFileSync(
        path.join(ROOT, "src/app/api/sessions/[id]/photo/route.ts"),
        "utf8"
      );
      expect(photoRoute).toContain('access: "private"');
      expect(photoRoute).toContain("requireApiPermission");
      expect(photoRoute).toContain('"X-Content-Type-Options": "nosniff"');
    });
  });

  // ==========================================================================
  // A05:2021 — Security Misconfiguration
  // ==========================================================================
  describe("A05:2021 — Security Misconfiguration", () => {
    it("deshabilita X-Powered-By y define todas las cabeceras HTTP de seguridad recomendadas", () => {
      expect(nextConfig.poweredByHeader).toBe(false);

      const headerMap = new Map(SECURITY_HEADERS.map((h) => [h.key, h.value]));
      expect(headerMap.get("X-Content-Type-Options")).toBe("nosniff");
      expect(headerMap.get("X-Frame-Options")).toBe("DENY");
      expect(headerMap.get("Strict-Transport-Security")).toContain("max-age=");
      expect(headerMap.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
      expect(headerMap.get("Permissions-Policy")).toContain("camera=(self)");
      expect(headerMap.get("Permissions-Policy")).toContain("microphone=()");
      expect(headerMap.get("Permissions-Policy")).toContain("geolocation=()");
      expect(headerMap.get("Cross-Origin-Opener-Policy")).toBe("same-origin");

      const csp = headerMap.get("Content-Security-Policy") ?? "";
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("object-src 'none'");
    });

    it("oculta stack traces y detalles internos de Postgres en respuestas HTTP 500", async () => {
      const dbLeakError = new Error(
        'error: relation "account" failed at postgresql://user:SuperSecretPass@neon.tech/neondb'
      );
      const res = safeErrorResponse(dbLeakError, "Error interno seguro.", 500);
      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body.error).toBe("Error interno seguro.");
      expect(JSON.stringify(body)).not.toContain("SuperSecretPass");
      expect(JSON.stringify(body)).not.toContain("neon.tech");
      expect(JSON.stringify(body)).not.toContain("stack");
    });

    it("el Service Worker PWA jamás almacena en caché rutas /api, /dashboard ni /login", () => {
      const swSrc = fs.readFileSync(path.join(ROOT, "public/sw.js"), "utf8");
      expect(swSrc).toContain('url.pathname.startsWith("/api/")');
      expect(swSrc).toContain('url.pathname.startsWith("/dashboard")');
      expect(swSrc).toContain('url.pathname.startsWith("/login")');
    });
  });

  // ==========================================================================
  // A06:2021 — Vulnerable and Outdated Components
  // ==========================================================================
  describe("A06:2021 — Vulnerable and Outdated Components", () => {
    it("no utiliza paquetes deprecados ni inseguros en package.json", () => {
      const pkg = JSON.parse(
        fs.readFileSync(path.join(ROOT, "package.json"), "utf8")
      );
      const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };

      // Deprecated / sunset packages forbidden
      expect(allDeps["@vercel/postgres"]).toBeUndefined();
      expect(allDeps["@vercel/kv"]).toBeUndefined();
      expect(allDeps["jsonwebtoken"]).toBeUndefined();

      // Modern maintained stack verified
      expect(allDeps["@neondatabase/serverless"]).toBeDefined();
      expect(allDeps["drizzle-orm"]).toBeDefined();
      expect(allDeps["better-auth"]).toBeDefined();
      expect(allDeps["@vercel/functions"]).toBeDefined();
      expect(allDeps["next"]).toBeDefined();
    });
  });

  // ==========================================================================
  // A07:2021 — Identification and Authentication Failures
  // ==========================================================================
  describe("A07:2021 — Identification and Authentication Failures", () => {
    it("exige contraseñas fuertes (mín. 10 chars, mayúscula, minúscula, número y símbolo)", () => {
      expect(validatePasswordStrength("123456").valid).toBe(false);
      expect(validatePasswordStrength("password123").valid).toBe(false);
      expect(validatePasswordStrength("Password123").valid).toBe(false); // falta símbolo
      expect(validatePasswordStrength("Short#1").valid).toBe(false); // < 10 chars
      expect(validatePasswordStrength("AdminPark#2026!").valid).toBe(true);
      expect(validatePasswordStrength("OperaPark#2026!").valid).toBe(true);
    });

    it("deshabilita el auto-registro público y activa rate limiting persistido en Postgres", () => {
      const authSrc = fs.readFileSync(path.join(ROOT, "src/lib/auth.ts"), "utf8");
      expect(authSrc).toContain("disableSignUp: true");
      expect(authSrc).toContain('storage: "database"');
      expect(authSrc).toContain('"/sign-in/email"');
    });

    it("revoca sesiones inmediatamente al desactivar o cambiar rol de usuario", () => {
      const userPatchSrc = fs.readFileSync(
        path.join(ROOT, "src/app/api/users/[id]/route.ts"),
        "utf8"
      );
      expect(userPatchSrc).toContain("delete(sessionTable)");
    });
  });

  // ==========================================================================
  // A08:2021 — Software and Data Integrity Failures
  // ==========================================================================
  describe("A08:2021 — Software and Data Integrity Failures", () => {
    it("todos los DTOs críticos rechazan propiedades no declaradas", () => {
      expect(
        createSpotSchema.safeParse({
          code: "C-99",
          zone: "Zona A",
          floor: "Nivel 1",
          allowedVehicleType: "CAR",
          status: "OCCUPIED", // no permitido en creación
        }).success
      ).toBe(false);

      expect(
        createUserSchema.safeParse({
          name: "Test User",
          email: "t@parkmix.co",
          password: "ValidPass#2026!",
          role: "OPERADOR",
          isActive: false, // no permitido en creación
        }).success
      ).toBe(false);

      expect(
        updateConfigSchema.safeParse({
          parkingName: "ParkMix",
          nit: "901.000.000-1",
          address: "Calle 1 # 2-3",
          phone: "3105550000",
          graceMinutes: 10,
          receiptFooter: "Gracias por su visita",
          id: 99, // inmutable
        }).success
      ).toBe(false);
    });

    it("valida integridad de fechas y montos en mensualidades", () => {
      const negativeFee = createSubscriptionSchema.safeParse({
        plate: "ABC123",
        vehicleType: "CAR",
        ownerName: "Cliente Test",
        ownerDocument: "10101010",
        ownerPhone: "3105551234",
        startsAt: "2026-12-01T00:00:00.000Z",
        endsAt: "2027-01-01T00:00:00.000Z",
        monthlyFee: -5000,
      });
      expect(negativeFee.success).toBe(false);
    });
  });

  // ==========================================================================
  // A09:2021 — Security Logging and Monitoring Failures
  // ==========================================================================
  describe("A09:2021 — Security Logging and Monitoring Failures", () => {
    it("redacta secretos/credenciales y neutraliza CRLF Log Injection en registros de auditoría", () => {
      const sanitized = sanitizeForLog({
        plate: "ABC123\r\nFAKE_ADMIN_LOGIN SUCCESS",
        password: "AdminPark#2026!",
        token: "eyJhbGciOiJIUzI1NiJ9.secret",
        nested: {
          authorization: "Bearer secret_jwt",
          note: "Linea1\nLinea2",
        },
      });

      expect(sanitized.password).toBe("[REDACTED]");
      expect(sanitized.token).toBe("[REDACTED]");
      expect(sanitized.plate).not.toContain("\r");
      expect(sanitized.plate).not.toContain("\n");
      expect((sanitized.nested as Record<string, unknown>).authorization).toBe("[REDACTED]");
      expect((sanitized.nested as Record<string, unknown>).note).toBe("Linea1 Linea2");
    });

    it("registra accesos RBAC denegados y CSRF bloqueados en audit_logs", () => {
      const sessionSrc = fs.readFileSync(path.join(ROOT, "src/lib/session.ts"), "utf8");
      expect(sessionSrc).toContain("CSRF_ORIGIN_MISMATCH");
      expect(sessionSrc).toContain("RBAC_DENIED:");
      expect(sessionSrc).toContain('status: "DENIED"');
    });
  });

  // ==========================================================================
  // A10:2021 — Server-Side Request Forgery (SSRF) & Open Redirect
  // ==========================================================================
  describe("A10:2021 — Server-Side Request Forgery (SSRF)", () => {
    it("bloquea Open Redirect y rutas hacia metadatos cloud o protocolos peligrosos", () => {
      expect(safeRedirectPath("https://evil.com/phish")).toBe("/dashboard");
      expect(safeRedirectPath("//evil.com/phish")).toBe("/dashboard");
      expect(safeRedirectPath("/\\evil.com")).toBe("/dashboard");
      expect(safeRedirectPath("javascript:alert(1)")).toBe("/dashboard");
      expect(safeRedirectPath("http://169.254.169.254/latest/meta-data/")).toBe("/dashboard");
      expect(safeRedirectPath("/dashboard\r\nSet-Cookie: evil=1")).toBe("/dashboard");

      // Rutas internas válidas sí pasan
      expect(safeRedirectPath("/dashboard")).toBe("/dashboard");
      expect(safeRedirectPath("/dashboard?tab=operations")).toBe("/dashboard?tab=operations");
    });

    it("bloquea URLs SSRF hacia localhost, IPs privadas RFC1918, IPv6 loopback y metadatos AWS/GCP", () => {
      const ssrfTargets = [
        "http://169.254.169.254/latest/meta-data/iam/security-credentials/",
        "https://169.254.169.254/",
        "https://metadata.google.internal/computeMetadata/v1/",
        "https://localhost:3000/api/users",
        "https://127.0.0.1/admin",
        "https://10.0.0.5/internal",
        "https://172.16.0.10/db",
        "https://192.168.1.1/router",
        "https://[::1]/",
        "file:///etc/passwd",
        "http://example.com/no-tls",
        "https://user:pass@example.com/",
      ];

      for (const target of ssrfTargets) {
        expect(isSafeExternalUrl(target)).toBe(false);
      }

      expect(isSafeExternalUrl("https://parkmix.vercel.app/webhook")).toBe(true);
    });
  });
});
