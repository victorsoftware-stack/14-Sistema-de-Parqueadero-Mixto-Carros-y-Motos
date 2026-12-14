import { z } from "zod";
import { ROLES } from "./rbac";
import {
  PAYMENT_METHODS,
  SPOT_ALLOWED_TYPES,
  SPOT_STATUSES,
  VEHICLE_TYPES,
} from "./parking-domain";

// Strict schemas (.strict()) block Mass Assignment attacks (OWASP A01 / A08)

export const entrySessionSchema = z
  .object({
    plate: z.string().min(5).max(12),
    vehicleType: z.enum(VEHICLE_TYPES),
    vehicleBrand: z.string().max(60).optional().default(""),
    vehicleColor: z.string().max(40).optional().default(""),
    helmetCount: z.number().int().min(0).max(2).optional().default(0),
    spotId: z.string().uuid().optional(),
    notes: z.string().max(250).optional().default(""),
  })
  .strict();

export const exitSessionSchema = z
  .object({
    paymentMethod: z.enum(PAYMENT_METHODS),
    amountReceived: z.number().int().min(0).max(50_000_000).optional(),
    discountAmount: z.number().int().min(0).max(50_000_000).optional().default(0),
    discountReason: z.string().max(200).optional().default(""),
    notes: z.string().max(250).optional().default(""),
  })
  .strict();

export const voidSessionSchema = z
  .object({
    reason: z.string().trim().min(5, "Indique un motivo de al menos 5 caracteres.").max(250),
  })
  .strict();

export const createSpotSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{2,10}$/, "Código de celda inválido (ej. C-17, M-25, X-05)."),
    zone: z.string().trim().min(2).max(50),
    floor: z.string().trim().min(1).max(30).default("Nivel 1"),
    allowedVehicleType: z.enum(SPOT_ALLOWED_TYPES),
    notes: z.string().max(200).optional().default(""),
  })
  .strict();

export const updateSpotSchema = z
  .object({
    status: z.enum(SPOT_STATUSES).optional(),
    zone: z.string().trim().min(2).max(50).optional(),
    floor: z.string().trim().min(1).max(30).optional(),
    allowedVehicleType: z.enum(SPOT_ALLOWED_TYPES).optional(),
    notes: z.string().max(200).optional(),
  })
  .strict();

export const updateTariffSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(2).max(80),
    minuteRate: z.number().int().min(0).max(100_000),
    hourRate: z.number().int().min(0).max(1_000_000),
    fractionMinutes: z.number().int().min(5).max(60),
    dailyMaxRate: z.number().int().min(0).max(5_000_000),
    nightFlatRate: z.number().int().min(0).max(5_000_000),
    nightStartHour: z.number().int().min(0).max(23).optional().default(20),
    nightEndHour: z.number().int().min(0).max(23).optional().default(6),
    monthlyRate: z.number().int().min(0).max(20_000_000),
    graceMinutes: z.number().int().min(0).max(120),
    billingMode: z.enum(["MINUTE", "FRACTION", "HOUR"]),
  })
  .strict();

export const createSubscriptionSchema = z
  .object({
    plate: z.string().min(5).max(12),
    vehicleType: z.enum(VEHICLE_TYPES),
    ownerName: z.string().trim().min(3).max(100),
    ownerDocument: z.string().trim().min(5).max(30),
    ownerPhone: z.string().trim().min(7).max(25),
    ownerEmail: z.string().email().optional().or(z.literal("")),
    spotId: z.string().uuid().nullable().optional(),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    monthlyFee: z.number().int().min(0).max(20_000_000),
    notes: z.string().max(250).optional().default(""),
  })
  .strict();

export const updateSubscriptionSchema = z
  .object({
    status: z.enum(["ACTIVE", "EXPIRED", "SUSPENDED"]).optional(),
    endsAt: z.string().datetime().optional(),
    monthlyFee: z.number().int().min(0).max(20_000_000).optional(),
    ownerPhone: z.string().trim().min(7).max(25).optional(),
    notes: z.string().max(250).optional(),
  })
  .strict();

export const openShiftSchema = z
  .object({
    openingCash: z.number().int().min(0).max(50_000_000),
    notes: z.string().max(250).optional().default(""),
  })
  .strict();

export const closeShiftSchema = z
  .object({
    declaredCash: z.number().int().min(0).max(100_000_000),
    notes: z.string().max(250).optional().default(""),
  })
  .strict();

export const createUserSchema = z
  .object({
    name: z.string().trim().min(3).max(100),
    email: z.string().trim().toLowerCase().email().max(120),
    password: z.string().min(10).max(128),
    role: z.enum(ROLES),
    documentId: z.string().trim().max(30).optional().default(""),
    phone: z.string().trim().max(25).optional().default(""),
  })
  .strict();

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(3).max(100).optional(),
    role: z.enum(ROLES).optional(),
    isActive: z.boolean().optional(),
    documentId: z.string().trim().max(30).optional(),
    phone: z.string().trim().max(25).optional(),
    newPassword: z.string().min(10).max(128).optional(),
  })
  .strict();

export const changeOwnPasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(10).max(128),
  })
  .strict();

export const updateConfigSchema = z
  .object({
    parkingName: z.string().trim().min(3).max(120),
    nit: z.string().trim().min(5).max(40),
    address: z.string().trim().min(5).max(160),
    phone: z.string().trim().min(7).max(30),
    graceMinutes: z.number().int().min(0).max(120),
    receiptFooter: z.string().trim().min(5).max(300),
  })
  .strict();
