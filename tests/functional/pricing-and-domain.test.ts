import { describe, it, expect } from "vitest";
import {
  calculateParkingFee,
  formatCOP,
  formatDuration,
  generateTicketCode,
  isNightStay,
  isSpotCompatible,
  normalizePlate,
  validatePlateForVehicle,
  type TariffSnapshot,
} from "@/lib/parking-domain";
import { validateImageBuffer } from "@/lib/image-validation";

const CAR_TARIFF: TariffSnapshot = {
  minuteRate: 95,
  hourRate: 5200,
  fractionMinutes: 15,
  dailyMaxRate: 26000,
  nightFlatRate: 14000,
  graceMinutes: 10,
  billingMode: "MINUTE",
};

const MOTO_TARIFF: TariffSnapshot = {
  minuteRate: 45,
  hourRate: 2500,
  fractionMinutes: 15,
  dailyMaxRate: 12000,
  nightFlatRate: 7000,
  graceMinutes: 10,
  billingMode: "MINUTE",
};

describe("Funcional — Validación de Placas y Compatibilidad de Celdas Mixtas", () => {
  it("normaliza placas eliminando espacios, guiones y pasando a mayúsculas", () => {
    expect(normalizePlate("  abc-123 ")).toBe("ABC123");
    expect(normalizePlate("hlp 64f")).toBe("HLP64F");
  });

  it("valida placas de CARRO correctamente y rechaza placas de moto en modo carro", () => {
    expect(validatePlateForVehicle("ABC123", "CAR").valid).toBe(true);
    expect(validatePlateForVehicle("ab-1234", "CAR").valid).toBe(true);
    expect(validatePlateForVehicle("ABC12D", "CAR").valid).toBe(false);
    expect(validatePlateForVehicle("123ABC", "CAR").valid).toBe(false);
  });

  it("valida placas de MOTO correctamente y rechaza placas de carro en modo moto", () => {
    expect(validatePlateForVehicle("HLP64F", "MOTORCYCLE").valid).toBe(true);
    expect(validatePlateForVehicle("XYZ12", "MOTORCYCLE").valid).toBe(true);
    expect(validatePlateForVehicle("ABC123", "MOTORCYCLE").valid).toBe(false);
  });

  it("verifica la matriz de compatibilidad entre tipo de celda y tipo de vehículo", () => {
    expect(isSpotCompatible("CAR", "CAR")).toBe(true);
    expect(isSpotCompatible("CAR", "MOTORCYCLE")).toBe(false);
    expect(isSpotCompatible("MOTORCYCLE", "MOTORCYCLE")).toBe(true);
    expect(isSpotCompatible("MOTORCYCLE", "CAR")).toBe(false);
    expect(isSpotCompatible("MIXED", "CAR")).toBe(true);
    expect(isSpotCompatible("MIXED", "MOTORCYCLE")).toBe(true);
  });
});

describe("Funcional — Tarifador Diferenciado (Carros vs Motos)", () => {
  const base = new Date("2026-12-14T10:00:00.000Z");

  it("cobra $0 dentro del periodo de gracia (10 minutos)", () => {
    const exit = new Date(base.getTime() + 9 * 60_000);
    const res = calculateParkingFee({
      entryTime: base,
      exitTime: exit,
      tariff: CAR_TARIFF,
    });
    expect(res.totalAmount).toBe(0);
    expect(res.isWithinGracePeriod).toBe(true);
  });

  it("calcula tarifa por minuto diferenciada para CARRO y MOTO (60 min)", () => {
    const exit = new Date(base.getTime() + 60 * 60_000);
    const carFee = calculateParkingFee({
      entryTime: base,
      exitTime: exit,
      tariff: CAR_TARIFF,
    });
    const motoFee = calculateParkingFee({
      entryTime: base,
      exitTime: exit,
      tariff: MOTO_TARIFF,
    });

    expect(carFee.subtotal).toBe(5700); // 60 * 95
    expect(motoFee.subtotal).toBe(2700); // 60 * 45
    expect(carFee.totalAmount).toBeGreaterThan(motoFee.totalAmount);
  });

  it("aplica el tope diario (tarifa plena) cuando la estadía supera el máximo del día", () => {
    const exit = new Date(base.getTime() + 10 * 60 * 60_000); // 600 min -> 57.000 > 26.000
    const carFee = calculateParkingFee({
      entryTime: base,
      exitTime: exit,
      tariff: CAR_TARIFF,
    });
    const motoFee = calculateParkingFee({
      entryTime: base,
      exitTime: exit,
      tariff: MOTO_TARIFF,
    });

    expect(carFee.totalAmount).toBe(26000);
    expect(motoFee.totalAmount).toBe(12000);
  });

  it("calcula estadías multi-día (26 horas = 1 día pleno + 2 horas)", () => {
    const exit = new Date(base.getTime() + 26 * 60 * 60_000);
    const carFee = calculateParkingFee({
      entryTime: base,
      exitTime: exit,
      tariff: CAR_TARIFF,
    });
    // 1 día (26.000) + 120 min * 95 (11.400) = 37.400
    expect(carFee.totalAmount).toBe(37400);
  });

  it("soporta modos FRACTION y HOUR correctamente", () => {
    const exit = new Date(base.getTime() + 35 * 60_000); // 35 min
    const fractionFee = calculateParkingFee({
      entryTime: base,
      exitTime: exit,
      tariff: { ...CAR_TARIFF, billingMode: "FRACTION", hourRate: 4000, fractionMinutes: 15 },
    });
    // 35 min -> 3 fracciones de 15 min -> 3 * 1000 = 3000
    expect(fractionFee.totalAmount).toBe(3000);

    const hourFee = calculateParkingFee({
      entryTime: base,
      exitTime: new Date(base.getTime() + 75 * 60_000), // 1h 15m -> 2 horas
      tariff: { ...MOTO_TARIFF, billingMode: "HOUR", hourRate: 2500 },
    });
    expect(hourFee.totalAmount).toBe(5000);
  });

  it("exonera completamente ($0) a vehículos con mensualidad activa", () => {
    const exit = new Date(base.getTime() + 5 * 60 * 60_000);
    const res = calculateParkingFee({
      entryTime: base,
      exitTime: exit,
      tariff: CAR_TARIFF,
      hasActiveSubscription: true,
    });
    expect(res.totalAmount).toBe(0);
    expect(res.coveredBySubscription).toBe(true);
  });

  it("aplica descuentos válidos y cortesías sin permitir totales negativos", () => {
    const exit = new Date(base.getTime() + 60 * 60_000);
    const discounted = calculateParkingFee({
      entryTime: base,
      exitTime: exit,
      tariff: CAR_TARIFF,
      discountAmount: 1700,
    });
    expect(discounted.subtotal).toBe(5700);
    expect(discounted.discountAmount).toBe(1700);
    expect(discounted.totalAmount).toBe(4000);

    const courtesy = calculateParkingFee({
      entryTime: base,
      exitTime: exit,
      tariff: MOTO_TARIFF,
      isCourtesy: true,
    });
    expect(courtesy.totalAmount).toBe(0);
    expect(courtesy.discountAmount).toBe(2700);
  });

  it("genera códigos de tiquete únicos con formato PKM-YYYYMMDD-XXXXXX y formatea moneda y duración", () => {
    const code = generateTicketCode(new Date("2026-12-14T15:00:00Z"));
    expect(code).toMatch(/^PKM-20261214-[A-F0-9]{6}$/);
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(125)).toBe("2h 5m");
    expect(formatDuration(1505)).toBe("1d 1h 5m");
    expect(formatCOP(12500)).toContain("12.500");
  });

  it("aplica tarifa nocturna plena automática (20:00–06:00 COT) para carros y motos", () => {
    // 21:00 COT (02:00 UTC next day) -> 05:00 COT (10:00 UTC) = 8 horas nocturnas
    const nightEntry = new Date("2026-12-15T02:00:00.000Z"); // 21:00 COT
    const nightExit = new Date("2026-12-15T10:00:00.000Z"); // 05:00 COT

    expect(isNightStay(nightEntry, nightExit, 20, 6, -300)).toBe(true);

    const carNight = calculateParkingFee({
      entryTime: nightEntry,
      exitTime: nightExit,
      tariff: { ...CAR_TARIFF, nightStartHour: 20, nightEndHour: 6 },
    });
    expect(carNight.nightFlatApplied).toBe(true);
    expect(carNight.totalAmount).toBe(14000);

    const motoNight = calculateParkingFee({
      entryTime: nightEntry,
      exitTime: nightExit,
      tariff: { ...MOTO_TARIFF, nightStartHour: 20, nightEndHour: 6 },
    });
    expect(motoNight.nightFlatApplied).toBe(true);
    expect(motoNight.totalAmount).toBe(7000);
  });

  it("no cobra tarifa nocturna plena en estadías nocturnas cortas más económicas ni en horario diurno", () => {
    // 20 min a las 21:00 COT -> 20 * 95 = $1.900 (< $14.000)
    const shortNightEntry = new Date("2026-12-15T02:00:00.000Z");
    const shortNightExit = new Date("2026-12-15T02:20:00.000Z");
    const shortCar = calculateParkingFee({
      entryTime: shortNightEntry,
      exitTime: shortNightExit,
      tariff: { ...CAR_TARIFF, nightStartHour: 20, nightEndHour: 6 },
    });
    expect(shortCar.nightFlatApplied).toBe(false);
    expect(shortCar.totalAmount).toBe(1900);

    // Diurno 09:00 COT -> 17:00 COT (8h) -> aplica tope diario ($26.000), NO nocturno
    const dayEntry = new Date("2026-12-14T14:00:00.000Z"); // 09:00 COT
    const dayExit = new Date("2026-12-14T22:00:00.000Z"); // 17:00 COT
    const dayCar = calculateParkingFee({
      entryTime: dayEntry,
      exitTime: dayExit,
      tariff: { ...CAR_TARIFF, nightStartHour: 20, nightEndHour: 6 },
    });
    expect(dayCar.nightFlatApplied).toBe(false);
    expect(dayCar.totalAmount).toBe(26000);
  });

  it("valida magic bytes de imágenes reales JPG, PNG y WebP para evidencia de ingreso", () => {
    const fakeJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
    const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    const fakeWebp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);

    expect(validateImageBuffer(fakeJpg)).toEqual({
      valid: true,
      mimeType: "image/jpeg",
      extension: "jpg",
    });
    expect(validateImageBuffer(fakePng)).toEqual({
      valid: true,
      mimeType: "image/png",
      extension: "png",
    });
    expect(validateImageBuffer(fakeWebp)).toEqual({
      valid: true,
      mimeType: "image/webp",
      extension: "webp",
    });
  });
});
