import {
  pgTable,
  text,
  boolean,
  timestamp,
  integer,
  bigint,
  uuid,
  jsonb,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// ============================================================================
// Better Auth Core Tables (stored in Neon Postgres)
// ============================================================================

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    role: text("role").notNull().default("OPERADOR"),
    isActive: boolean("is_active").notNull().default(true),
    documentId: text("document_id"),
    phone: text("phone"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("user_role_check", sql`${t.role} IN ('ADMIN', 'SUPERVISOR', 'OPERADOR')`),
    index("user_role_idx").on(t.role),
    index("user_is_active_idx").on(t.isActive),
  ]
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [
    index("session_user_id_idx").on(t.userId),
    index("session_expires_at_idx").on(t.expiresAt),
  ]
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)]
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)]
);

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull().default(0),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

// ============================================================================
// ParkMix Pro Domain Tables (Carros y Motos)
// ============================================================================

export const parkingConfig = pgTable(
  "parking_config",
  {
    id: integer("id").primaryKey().default(1),
    parkingName: text("parking_name").notNull().default("ParkMix Pro — Parqueadero Mixto"),
    nit: text("nit").notNull().default("901.482.310-7"),
    address: text("address").notNull().default("Calle 72 # 15-40, Bogotá D.C."),
    phone: text("phone").notNull().default("+57 (601) 555-0194"),
    graceMinutes: integer("grace_minutes").notNull().default(10),
    currency: text("currency").notNull().default("COP"),
    receiptFooter: text("receipt_footer")
      .notNull()
      .default("Conserve este tiquete para retirar su vehículo. No nos hacemos responsables por objetos de valor no declarados."),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("parking_config_grace_non_negative", sql`${t.graceMinutes} >= 0 AND ${t.graceMinutes} <= 120`),
    index("parking_config_updated_by_idx").on(t.updatedBy),
  ]
);

export const tariffs = pgTable(
  "tariffs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    vehicleType: text("vehicle_type").notNull(),
    name: text("name").notNull(),
    minuteRate: integer("minute_rate").notNull(),
    hourRate: integer("hour_rate").notNull(),
    fractionMinutes: integer("fraction_minutes").notNull().default(15),
    dailyMaxRate: integer("daily_max_rate").notNull(),
    nightFlatRate: integer("night_flat_rate").notNull(),
    nightStartHour: integer("night_start_hour").notNull().default(20),
    nightEndHour: integer("night_end_hour").notNull().default(6),
    monthlyRate: integer("monthly_rate").notNull(),
    graceMinutes: integer("grace_minutes").notNull().default(10),
    billingMode: text("billing_mode").notNull().default("MINUTE"),
    isActive: boolean("is_active").notNull().default(true),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("tariffs_vehicle_type_check", sql`${t.vehicleType} IN ('CAR', 'MOTORCYCLE')`),
    check("tariffs_billing_mode_check", sql`${t.billingMode} IN ('MINUTE', 'FRACTION', 'HOUR')`),
    check(
      "tariffs_rates_non_negative",
      sql`${t.minuteRate} >= 0 AND ${t.hourRate} >= 0 AND ${t.dailyMaxRate} >= 0 AND ${t.nightFlatRate} >= 0 AND ${t.monthlyRate} >= 0 AND ${t.graceMinutes} >= 0 AND ${t.fractionMinutes} > 0`
    ),
    check(
      "tariffs_night_hours_check",
      sql`${t.nightStartHour} >= 0 AND ${t.nightStartHour} <= 23 AND ${t.nightEndHour} >= 0 AND ${t.nightEndHour} <= 23`
    ),
    uniqueIndex("tariffs_active_vehicle_uidx")
      .on(t.vehicleType)
      .where(sql`${t.isActive} = true`),
    index("tariffs_updated_by_idx").on(t.updatedBy),
  ]
);

export const parkingSpots = pgTable(
  "parking_spots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull().unique(),
    zone: text("zone").notNull(),
    floor: text("floor").notNull().default("Nivel 1"),
    allowedVehicleType: text("allowed_vehicle_type").notNull(),
    status: text("status").notNull().default("AVAILABLE"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "parking_spots_allowed_type_check",
      sql`${t.allowedVehicleType} IN ('CAR', 'MOTORCYCLE', 'MIXED')`
    ),
    check(
      "parking_spots_status_check",
      sql`${t.status} IN ('AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'RESERVED')`
    ),
    index("parking_spots_status_type_idx").on(t.status, t.allowedVehicleType),
  ]
);

export const monthlySubscriptions = pgTable(
  "monthly_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    plate: text("plate").notNull(),
    vehicleType: text("vehicle_type").notNull(),
    ownerName: text("owner_name").notNull(),
    ownerDocument: text("owner_document").notNull(),
    ownerPhone: text("owner_phone").notNull(),
    ownerEmail: text("owner_email"),
    spotId: uuid("spot_id").references(() => parkingSpots.id, { onDelete: "set null" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    monthlyFee: integer("monthly_fee").notNull(),
    status: text("status").notNull().default("ACTIVE"),
    notes: text("notes"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("subscriptions_vehicle_type_check", sql`${t.vehicleType} IN ('CAR', 'MOTORCYCLE')`),
    check("subscriptions_status_check", sql`${t.status} IN ('ACTIVE', 'EXPIRED', 'SUSPENDED')`),
    check("subscriptions_fee_non_negative", sql`${t.monthlyFee} >= 0`),
    check("subscriptions_dates_valid", sql`${t.endsAt} > ${t.startsAt}`),
    index("subscriptions_plate_status_idx").on(t.plate, t.status),
    index("subscriptions_spot_id_idx").on(t.spotId),
    index("subscriptions_created_by_idx").on(t.createdBy),
  ]
);

export const cashShifts = pgTable(
  "cash_shifts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    operatorId: text("operator_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    openingCash: integer("opening_cash").notNull().default(0),
    expectedCash: integer("expected_cash").notNull().default(0),
    declaredCash: integer("declared_cash"),
    difference: integer("difference"),
    totalCash: integer("total_cash").notNull().default(0),
    totalCard: integer("total_card").notNull().default(0),
    totalTransfer: integer("total_transfer").notNull().default(0),
    ticketsCount: integer("tickets_count").notNull().default(0),
    status: text("status").notNull().default("OPEN"),
    notes: text("notes"),
    closedBy: text("closed_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [
    check("cash_shifts_status_check", sql`${t.status} IN ('OPEN', 'CLOSED')`),
    check(
      "cash_shifts_amounts_non_negative",
      sql`${t.openingCash} >= 0 AND ${t.expectedCash} >= 0 AND ${t.totalCash} >= 0 AND ${t.totalCard} >= 0 AND ${t.totalTransfer} >= 0 AND ${t.ticketsCount} >= 0`
    ),
    uniqueIndex("cash_shifts_open_operator_uidx")
      .on(t.operatorId)
      .where(sql`${t.status} = 'OPEN'`),
    index("cash_shifts_operator_id_idx").on(t.operatorId),
    index("cash_shifts_closed_by_idx").on(t.closedBy),
    index("cash_shifts_opened_at_idx").on(t.openedAt),
  ]
);

export const parkingSessions = pgTable(
  "parking_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ticketCode: text("ticket_code").notNull().unique(),
    plate: text("plate").notNull(),
    vehicleType: text("vehicle_type").notNull(),
    vehicleBrand: text("vehicle_brand"),
    vehicleColor: text("vehicle_color"),
    helmetCount: integer("helmet_count").notNull().default(0),
    spotId: uuid("spot_id")
      .notNull()
      .references(() => parkingSpots.id, { onDelete: "restrict" }),
    tariffId: uuid("tariff_id").references(() => tariffs.id, { onDelete: "set null" }),
    subscriptionId: uuid("subscription_id").references(() => monthlySubscriptions.id, {
      onDelete: "set null",
    }),
    entryOperatorId: text("entry_operator_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    exitOperatorId: text("exit_operator_id").references(() => user.id, {
      onDelete: "set null",
    }),
    shiftId: uuid("shift_id").references(() => cashShifts.id, { onDelete: "set null" }),
    entryTime: timestamp("entry_time", { withTimezone: true }).notNull().defaultNow(),
    exitTime: timestamp("exit_time", { withTimezone: true }),
    durationMinutes: integer("duration_minutes"),
    subtotal: integer("subtotal").notNull().default(0),
    discountAmount: integer("discount_amount").notNull().default(0),
    discountReason: text("discount_reason"),
    totalAmount: integer("total_amount").notNull().default(0),
    paymentMethod: text("payment_method"),
    amountReceived: integer("amount_received"),
    changeGiven: integer("change_given"),
    status: text("status").notNull().default("ACTIVE"),
    voidReason: text("void_reason"),
    voidedBy: text("voided_by").references(() => user.id, { onDelete: "set null" }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    entryPhotoPathname: text("entry_photo_pathname"),
    notes: text("notes"),
  },
  (t) => [
    check("sessions_vehicle_type_check", sql`${t.vehicleType} IN ('CAR', 'MOTORCYCLE')`),
    check("sessions_helmet_count_check", sql`${t.helmetCount} >= 0 AND ${t.helmetCount} <= 2`),
    check("sessions_status_check", sql`${t.status} IN ('ACTIVE', 'COMPLETED', 'VOIDED')`),
    check(
      "sessions_payment_method_check",
      sql`${t.paymentMethod} IS NULL OR ${t.paymentMethod} IN ('CASH', 'CARD', 'TRANSFER', 'SUBSCRIPTION', 'COURTESY')`
    ),
    check(
      "sessions_amounts_non_negative",
      sql`${t.subtotal} >= 0 AND ${t.discountAmount} >= 0 AND ${t.totalAmount} >= 0 AND ${t.discountAmount} <= ${t.subtotal}`
    ),
    // Atomic concurrency guarantees (OWASP A04 / race-condition defense)
    uniqueIndex("parking_sessions_active_plate_uidx")
      .on(t.plate)
      .where(sql`${t.status} = 'ACTIVE'`),
    uniqueIndex("parking_sessions_active_spot_uidx")
      .on(t.spotId)
      .where(sql`${t.status} = 'ACTIVE'`),
    index("parking_sessions_status_entry_idx").on(t.status, t.entryTime),
    index("parking_sessions_plate_idx").on(t.plate),
    index("parking_sessions_spot_id_idx").on(t.spotId),
    index("parking_sessions_tariff_id_idx").on(t.tariffId),
    index("parking_sessions_subscription_id_idx").on(t.subscriptionId),
    index("parking_sessions_entry_operator_idx").on(t.entryOperatorId),
    index("parking_sessions_exit_operator_idx").on(t.exitOperatorId),
    index("parking_sessions_shift_id_idx").on(t.shiftId),
    index("parking_sessions_voided_by_idx").on(t.voidedBy),
    index("parking_sessions_exit_time_idx").on(t.exitTime),
  ]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    actorEmail: text("actor_email"),
    actorRole: text("actor_role"),
    action: text("action").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id"),
    status: text("status").notNull().default("SUCCESS"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("audit_logs_status_check", sql`${t.status} IN ('SUCCESS', 'DENIED', 'FAILURE')`),
    index("audit_logs_actor_id_idx").on(t.actorId),
    index("audit_logs_created_at_idx").on(t.createdAt),
    index("audit_logs_action_status_idx").on(t.action, t.status),
  ]
);
