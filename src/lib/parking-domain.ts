import crypto from "node:crypto";

export const VEHICLE_TYPES = ["CAR", "MOTORCYCLE"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const SPOT_ALLOWED_TYPES = ["CAR", "MOTORCYCLE", "MIXED"] as const;
export type SpotAllowedType = (typeof SPOT_ALLOWED_TYPES)[number];

export const SPOT_STATUSES = ["AVAILABLE", "OCCUPIED", "MAINTENANCE", "RESERVED"] as const;
export type SpotStatus = (typeof SPOT_STATUSES)[number];

export const PAYMENT_METHODS = [
  "CASH",
  "CARD",
  "TRANSFER",
  "SUBSCRIPTION",
  "COURTESY",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const SESSION_STATUSES = ["ACTIVE", "COMPLETED", "VOIDED"] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const VEHICLE_LABELS: Record<VehicleType, string> = {
  CAR: "Carro",
  MOTORCYCLE: "Moto",
};

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  CASH: "Efectivo",
  CARD: "Tarjeta",
  TRANSFER: "Transferencia / QR",
  SUBSCRIPTION: "Mensualidad",
  COURTESY: "Cortesía",
};

/**
 * Normalize license plate: uppercase, strip spaces and hyphens.
 */
export function normalizePlate(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]+/g, "").trim();
}

/**
 * Validate Colombian / LATAM license plates separately for cars and motorcycles.
 * - CAR: 3 letters + 3 digits (e.g. ABC123) or diplomatic/special 2 letters + 4 digits
 * - MOTORCYCLE: 3 letters + 2 digits + 1 letter (e.g. ABC12D) or 3 letters + 2 digits (ABC12)
 */
export function validatePlateForVehicle(
  rawPlate: string,
  vehicleType: VehicleType
): { valid: boolean; normalized: string; message?: string } {
  const normalized = normalizePlate(rawPlate);

  if (!/^[A-Z0-9]{5,7}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      message: "La placa solo puede contener entre 5 y 7 caracteres alfanuméricos sin símbolos.",
    };
  }

  if (vehicleType === "CAR") {
    const isCarFormat =
      /^[A-Z]{3}[0-9]{3}$/.test(normalized) ||
      /^[A-Z]{2}[0-9]{4}$/.test(normalized);
    if (!isCarFormat) {
      return {
        valid: false,
        normalized,
        message: "Placa de carro inválida. Use formato estándar como ABC123 (3 letras + 3 números).",
      };
    }
  } else {
    const isMotoFormat =
      /^[A-Z]{3}[0-9]{2}[A-Z]$/.test(normalized) ||
      /^[A-Z]{3}[0-9]{2}$/.test(normalized);
    if (!isMotoFormat) {
      return {
        valid: false,
        normalized,
        message: "Placa de moto inválida. Use formato estándar como ABC12D (3 letras + 2 números + 1 letra).",
      };
    }
  }

  return { valid: true, normalized };
}

/**
 * Determine whether a parking spot accepts a given vehicle type.
 */
export function isSpotCompatible(
  spotAllowedType: SpotAllowedType,
  vehicleType: VehicleType
): boolean {
  if (spotAllowedType === "MIXED") return true;
  return spotAllowedType === vehicleType;
}

export interface TariffSnapshot {
  minuteRate: number;
  hourRate: number;
  fractionMinutes: number;
  dailyMaxRate: number;
  nightFlatRate: number;
  nightStartHour?: number;
  nightEndHour?: number;
  graceMinutes: number;
  billingMode: "MINUTE" | "FRACTION" | "HOUR";
}

export interface FeeCalculationInput {
  entryTime: Date;
  exitTime: Date;
  tariff: TariffSnapshot;
  hasActiveSubscription?: boolean;
  discountAmount?: number;
  isCourtesy?: boolean;
  /** Local timezone offset in minutes relative to UTC (default -300 = America/Bogota UTC-5). */
  tzOffsetMinutes?: number;
}

export interface FeeCalculationResult {
  durationMinutes: number;
  billableMinutes: number;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  isWithinGracePeriod: boolean;
  coveredBySubscription: boolean;
  nightFlatApplied: boolean;
  breakdown: string;
}

function getLocalHour(date: Date, tzOffsetMinutes: number): number {
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes();
  const localMinutes = ((utcMinutes + tzOffsetMinutes) % 1440 + 1440) % 1440;
  return Math.floor(localMinutes / 60);
}

export function isHourInNightWindow(
  hour: number,
  nightStartHour = 20,
  nightEndHour = 6
): boolean {
  if (nightStartHour === nightEndHour) return false;
  if (nightStartHour > nightEndHour) {
    // Overnight window (e.g. 20:00 -> 06:00)
    return hour >= nightStartHour || hour < nightEndHour;
  }
  return hour >= nightStartHour && hour < nightEndHour;
}

export function isNightStay(
  entryTime: Date,
  exitTime: Date,
  nightStartHour = 20,
  nightEndHour = 6,
  tzOffsetMinutes = -300
): boolean {
  const durationMinutes = Math.max(0, Math.ceil((exitTime.getTime() - entryTime.getTime()) / 60_000));
  if (durationMinutes <= 0 || durationMinutes > 14 * 60) {
    return false;
  }
  const entryHour = getLocalHour(entryTime, tzOffsetMinutes);
  const exitHour = getLocalHour(exitTime, tzOffsetMinutes);
  const entryInNight = isHourInNightWindow(entryHour, nightStartHour, nightEndHour);
  const exitInNightOrBoundary =
    isHourInNightWindow(exitHour, nightStartHour, nightEndHour) || exitHour === nightEndHour;

  return entryInNight && exitInNightOrBoundary;
}

/**
 * Authoritative server-side parking fee calculator (OWASP A04 defense).
 * All calculations use exact integer currency (COP) to eliminate floating-point drift.
 */
export function calculateParkingFee(input: FeeCalculationInput): FeeCalculationResult {
  const diffMs = input.exitTime.getTime() - input.entryTime.getTime();
  const durationMinutes = Math.max(0, Math.ceil(diffMs / 60_000));

  if (input.hasActiveSubscription) {
    return {
      durationMinutes,
      billableMinutes: 0,
      subtotal: 0,
      discountAmount: 0,
      totalAmount: 0,
      isWithinGracePeriod: false,
      coveredBySubscription: true,
      nightFlatApplied: false,
      breakdown: "Cubierto por mensualidad vigente ($0)",
    };
  }

  if (durationMinutes <= input.tariff.graceMinutes) {
    return {
      durationMinutes,
      billableMinutes: 0,
      subtotal: 0,
      discountAmount: 0,
      totalAmount: 0,
      isWithinGracePeriod: true,
      coveredBySubscription: false,
      nightFlatApplied: false,
      breakdown: `Dentro del periodo de gracia (${input.tariff.graceMinutes} min)`,
    };
  }

  const fullDays = Math.floor(durationMinutes / 1440);
  const remainderMinutes = durationMinutes % 1440;

  let remainderCost = 0;
  let nightFlatApplied = false;

  if (remainderMinutes > 0) {
    if (input.tariff.billingMode === "MINUTE") {
      remainderCost = remainderMinutes * input.tariff.minuteRate;
    } else if (input.tariff.billingMode === "HOUR") {
      const hours = Math.ceil(remainderMinutes / 60);
      remainderCost = hours * input.tariff.hourRate;
    } else {
      // FRACTION mode
      const fractionSize = Math.max(1, input.tariff.fractionMinutes);
      const fractions = Math.ceil(remainderMinutes / fractionSize);
      const fractionPrice = Math.round((input.tariff.hourRate * fractionSize) / 60);
      remainderCost = fractions * fractionPrice;
    }

    // Apply automatic overnight flat rate cap if entire stay falls inside night window
    const nightStart = input.tariff.nightStartHour ?? 20;
    const nightEnd = input.tariff.nightEndHour ?? 6;
    const tzOffset = input.tzOffsetMinutes ?? -300;
    if (
      fullDays === 0 &&
      input.tariff.nightFlatRate > 0 &&
      isNightStay(input.entryTime, input.exitTime, nightStart, nightEnd, tzOffset) &&
      remainderCost > input.tariff.nightFlatRate
    ) {
      remainderCost = input.tariff.nightFlatRate;
      nightFlatApplied = true;
    }

    // Apply daily cap for remainder if dailyMaxRate > 0
    if (input.tariff.dailyMaxRate > 0) {
      remainderCost = Math.min(remainderCost, input.tariff.dailyMaxRate);
    }
  }

  const dayCycleRate =
    input.tariff.dailyMaxRate > 0
      ? input.tariff.dailyMaxRate
      : 24 * input.tariff.hourRate;

  const subtotal = Math.max(0, Math.round(fullDays * dayCycleRate + remainderCost));

  const requestedDiscount = input.isCourtesy
    ? subtotal
    : Math.max(0, Math.round(input.discountAmount ?? 0));

  if (requestedDiscount > subtotal) {
    throw new Error("El descuento no puede superar el subtotal calculado.");
  }

  const totalAmount = Math.max(0, subtotal - requestedDiscount);

  const parts: string[] = [];
  if (fullDays > 0) {
    parts.push(`${fullDays} día(s) tarifa plena`);
  }
  if (nightFlatApplied) {
    parts.push("Tarifa nocturna plena aplicada");
  } else if (remainderMinutes > 0) {
    parts.push(`${remainderMinutes} min (${input.tariff.billingMode})`);
  }
  if (requestedDiscount > 0) {
    parts.push(`desc. ${formatCOP(requestedDiscount)}`);
  }

  return {
    durationMinutes,
    billableMinutes: durationMinutes,
    subtotal,
    discountAmount: requestedDiscount,
    totalAmount,
    isWithinGracePeriod: false,
    coveredBySubscription: false,
    nightFlatApplied,
    breakdown: parts.join(" + ") || "Tarifa estándar",
  };
}

/**
 * Cryptographically random ticket code to prevent predictable sequential enumeration (OWASP A01/A04).
 */
export function generateTicketCode(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `PKM-${y}${m}${d}-${rand}`;
}

export function formatCOP(amount: number): string {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h < 24) return `${h}h ${m}m`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return `${d}d ${rh}h ${m}m`;
}
