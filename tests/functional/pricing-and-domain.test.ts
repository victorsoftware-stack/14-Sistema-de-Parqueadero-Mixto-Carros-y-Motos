import { describe, it, expect } from "vitest";
import {
  calculateParkingFee,
  formatCOP,
  formatDuration,
  generateTicketCode,
  isSpotCompatible,
  normalizePlate,
  validatePlateForVehicle,
  type TariffSnapshot,
} from "@/lib/parking-domain";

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
});
