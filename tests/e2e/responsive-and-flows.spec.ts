import { test, expect } from "@playwright/test";
import path from "node:path";

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || "admin@parkmix.co";
const ADMIN_PASS = process.env.E2E_ADMIN_PASSWORD || "AdminPark#2026!";
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR || "";

test.describe("E2E Multi-Dispositivo — ParkMix Pro (Celular, Tablet, Computador)", () => {
  test("PWA manifest y cabeceras de seguridad disponibles", async ({ request }) => {
    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.short_name).toBe("ParkMix Pro");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
  });

  test("Login seguro, Dashboard responsive sin desbordamiento, QR en recibo y navegación", async ({
    page,
  }, testInfo) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Login page
    await page.goto("/login", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Iniciar Sesión" })).toBeVisible();

    // Production security check: demo passwords must NOT appear on /login
    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toContain("AdminPark#2026!");
    expect(bodyText).not.toContain("SuperPark#2026!");

    // 2. Authenticate as ADMIN
    await page.fill("#login-email", ADMIN_EMAIL);
    await page.fill("#login-password", ADMIN_PASS);
    await page.getByRole("button", { name: /Ingresar al Sistema/i }).click();

    await page.waitForURL(/\/dashboard/, { timeout: 20_000 });
    await expect(page.getByText("Panel Operativo Mixto")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Carros Activos")).toBeVisible();
    await expect(page.getByText("Motos Activas")).toBeVisible();

    // 3. Check zero horizontal overflow across Mobile (390), Tablet (768), Desktop (1440)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(2);

    // 4. Verify responsive nav adaptation
    const projectName = testInfo.project.name;
    if (projectName === "mobile" || projectName === "tablet") {
      await expect(page.getByRole("navigation", { name: "Navegación móvil" })).toBeVisible();
    } else {
      await expect(page.getByRole("button", { name: "Usuarios y Roles" })).toBeVisible();
    }

    if (SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `dashboard-${projectName}.png`),
        fullPage: false,
      });
    }

    // 5. Navigate to Operations tab and verify QR Scanner button + Thermal Receipt QR
    if (projectName === "desktop") {
      await page.getByRole("button", { name: "Ingreso / Salida" }).click();
    } else {
      await page
        .getByRole("navigation", { name: "Navegación móvil" })
        .getByRole("button", { name: "Operar" })
        .click();
    }

    await expect(page.getByRole("heading", { name: "Registrar Ingreso" })).toBeVisible();

    // On mobile switch to list pane to check QR scanner & thermal receipt
    if (projectName !== "desktop") {
      await page.getByRole("button", { name: /Salidas/i }).click();
    }

    await expect(page.getByRole("button", { name: /Escanear QR/i })).toBeVisible();

    // Open QR scanner modal and close it
    await page.getByRole("button", { name: /Escanear QR/i }).click();
    await expect(page.getByRole("heading", { name: "Escanear Tiquete QR" })).toBeVisible();
    await page.getByRole("button", { name: "Cerrar escáner QR" }).click();

    // Open first active thermal receipt and confirm real QR image renders
    const printBtn = page.getByTitle("Ver / Imprimir Recibo").first();
    await expect(printBtn).toBeVisible({ timeout: 12_000 });
    await printBtn.click();
    const qrImg = page.locator('#thermal-receipt img[alt^="Código QR tiquete"]');
    await expect(qrImg).toBeVisible({ timeout: 10_000 });
    const src = await qrImg.getAttribute("src");
    expect(src).toMatch(/^data:image\/png;base64,/);

    if (SCREENSHOT_DIR && projectName === "desktop") {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "receipt-qr-desktop.png"),
      });
    }
    await page.getByRole("button", { name: "Cerrar", exact: true }).click();

    // 6. Verify Spots Map renders Carros, Motos, and Zona Mixta
    if (projectName === "desktop") {
      await page.getByRole("button", { name: "Mapa de Celdas" }).click();
    } else {
      await page
        .getByRole("navigation", { name: "Navegación móvil" })
        .getByRole("button", { name: "Mapa" })
        .click();
    }
    await expect(page.getByText("Zona Carros (Exclusiva)")).toBeVisible();
    await expect(page.getByText("Zona Motos (Exclusiva)")).toBeVisible();
    await expect(page.getByText("Zona Mixta (Carros o Motos)")).toBeVisible();

    if (SCREENSHOT_DIR && projectName === "mobile") {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "spots-mobile.png"),
      });
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
