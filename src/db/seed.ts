import crypto from "node:crypto";
import { eq, count } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { getDb } from "./index";
import {
  user,
  account,
  parkingConfig,
  tariffs,
  parkingSpots,
  monthlySubscriptions,
  cashShifts,
  parkingSessions,
  auditLogs,
} from "./schema";
import { generateTicketCode } from "../lib/parking-domain";

const INITIAL_USERS = [
  {
    id: "usr_admin_parkmix",
    name: "Carlos Mendoza (Administrador)",
    email: "admin@parkmix.co",
    password: process.env.SEED_ADMIN_PASSWORD || "AdminPark#2026!",
    role: "ADMIN" as const,
    documentId: "1015482910",
    phone: "+57 310 555 0101",
  },
  {
    id: "usr_supervisor_parkmix",
    name: "Laura Ramírez (Supervisor)",
    email: "supervisor@parkmix.co",
    password: process.env.SEED_SUPERVISOR_PASSWORD || "SuperPark#2026!",
    role: "SUPERVISOR" as const,
    documentId: "1020739184",
    phone: "+57 311 555 0102",
  },
  {
    id: "usr_operador_parkmix",
    name: "Andrés Torres (Operador)",
    email: "operador@parkmix.co",
    password: process.env.SEED_OPERADOR_PASSWORD || "OperaPark#2026!",
    role: "OPERADOR" as const,
    documentId: "1032618429",
    phone: "+57 312 555 0103",
  },
];

async function seed() {
  const db = getDb();
  console.log("🚀 Iniciando seed de ParkMix Pro en Neon Postgres...");

  // 1. Seed 3 RBAC users (ADMIN, SUPERVISOR, OPERADOR)
  for (const u of INITIAL_USERS) {
    const existing = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, u.email))
      .limit(1);

    if (existing.length === 0) {
      const passwordHash = await hashPassword(u.password);
      await db.insert(user).values({
        id: u.id,
        name: u.name,
        email: u.email,
        emailVerified: true,
        role: u.role,
        isActive: true,
        documentId: u.documentId,
        phone: u.phone,
      });

      await db.insert(account).values({
        id: `acc_${crypto.randomBytes(8).toString("hex")}`,
        accountId: u.id,
        providerId: "credential",
        userId: u.id,
        password: passwordHash,
      });
      console.log(`  ✓ Usuario creado: ${u.email} [${u.role}]`);
    } else {
      console.log(`  • Usuario ya existe: ${u.email}`);
    }
  }

  // 2. Parking config
  await db
    .insert(parkingConfig)
    .values({
      id: 1,
      parkingName: "ParkMix Pro — Parqueadero Mixto",
      nit: "901.482.310-7",
      address: "Calle 72 # 15-40, Chapinero, Bogotá D.C.",
      phone: "+57 (601) 555-0194",
      graceMinutes: 10,
      currency: "COP",
      receiptFooter:
        "Conserve este comprobante para retirar su carro o moto. Cascos declarados bajo custodia en caseta.",
      updatedBy: "usr_admin_parkmix",
    })
    .onConflictDoNothing();

  // 3. Tariffs (CAR & MOTORCYCLE)
  const existingTariffs = await db.select().from(tariffs);
  let carTariffId = existingTariffs.find((t) => t.vehicleType === "CAR" && t.isActive)?.id;
  let motoTariffId = existingTariffs.find((t) => t.vehicleType === "MOTORCYCLE" && t.isActive)?.id;

  if (!carTariffId) {
    const [inserted] = await db
      .insert(tariffs)
      .values({
        vehicleType: "CAR",
        name: "Tarifa Estándar Carros",
        minuteRate: 95,
        hourRate: 5200,
        fractionMinutes: 15,
        dailyMaxRate: 26000,
        nightFlatRate: 14000,
        monthlyRate: 210000,
        graceMinutes: 10,
        billingMode: "MINUTE",
        isActive: true,
        updatedBy: "usr_admin_parkmix",
      })
      .returning({ id: tariffs.id });
    carTariffId = inserted.id;
    console.log("  ✓ Tarifa Carros creada");
  }

  if (!motoTariffId) {
    const [inserted] = await db
      .insert(tariffs)
      .values({
        vehicleType: "MOTORCYCLE",
        name: "Tarifa Estándar Motos",
        minuteRate: 45,
        hourRate: 2500,
        fractionMinutes: 15,
        dailyMaxRate: 12000,
        nightFlatRate: 7000,
        monthlyRate: 95000,
        graceMinutes: 10,
        billingMode: "MINUTE",
        isActive: true,
        updatedBy: "usr_admin_parkmix",
      })
      .returning({ id: tariffs.id });
    motoTariffId = inserted.id;
    console.log("  ✓ Tarifa Motos creada");
  }

  // 4. Spots: 16 Cars (C-01..C-16), 24 Motos (M-01..M-24), 4 Mixed (X-01..X-04)
  const [{ value: spotsCount }] = await db.select({ value: count() }).from(parkingSpots);
  if (spotsCount === 0) {
    const spotRows: Array<typeof parkingSpots.$inferInsert> = [];

    for (let i = 1; i <= 16; i++) {
      const code = `C-${String(i).padStart(2, "0")}`;
      spotRows.push({
        code,
        zone: "Zona A — Carros",
        floor: i <= 8 ? "Nivel 1" : "Nivel 2",
        allowedVehicleType: "CAR",
        status: i === 16 ? "MAINTENANCE" : "AVAILABLE",
        notes: i === 16 ? "Demarcación en mantenimiento" : null,
      });
    }

    for (let i = 1; i <= 24; i++) {
      const code = `M-${String(i).padStart(2, "0")}`;
      spotRows.push({
        code,
        zone: "Zona B — Motos",
        floor: "Nivel 1",
        allowedVehicleType: "MOTORCYCLE",
        status: "AVAILABLE",
        notes: i <= 12 ? "Techado con casillero de cascos" : null,
      });
    }

    for (let i = 1; i <= 4; i++) {
      const code = `X-${String(i).padStart(2, "0")}`;
      spotRows.push({
        code,
        zone: "Zona C — Mixta",
        floor: "Nivel 1",
        allowedVehicleType: "MIXED",
        status: "AVAILABLE",
        notes: "Celda flexible para carro o moto en hora pico",
      });
    }

    await db.insert(parkingSpots).values(spotRows);
    console.log(`  ✓ ${spotRows.length} celdas mixtas creadas (16 Carros, 24 Motos, 4 Mixtas)`);
  }

  const allSpots = await db.select().from(parkingSpots);
  const spotByCode = new Map(allSpots.map((s) => [s.code, s]));

  // 5. Subscriptions
  const [{ value: subsCount }] = await db.select({ value: count() }).from(monthlySubscriptions);
  const now = new Date();
  const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const lastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  let carSubId: string | undefined;
  if (subsCount === 0) {
    const insertedSubs = await db
      .insert(monthlySubscriptions)
      .values([
        {
          plate: "KLM482",
          vehicleType: "CAR",
          ownerName: "Mariana Gómez",
          ownerDocument: "1019023411",
          ownerPhone: "3158221940",
          ownerEmail: "mariana.gomez@correo.co",
          spotId: spotByCode.get("C-01")?.id ?? null,
          startsAt: lastWeek,
          endsAt: nextMonth,
          monthlyFee: 210000,
          status: "ACTIVE",
          notes: "Abonado corporativo horario completo",
          createdBy: "usr_admin_parkmix",
        },
        {
          plate: "RTV91E",
          vehicleType: "MOTORCYCLE",
          ownerName: "Julián Castellanos",
          ownerDocument: "1026551290",
          ownerPhone: "3209447102",
          ownerEmail: "julian.c@correo.co",
          spotId: spotByCode.get("M-01")?.id ?? null,
          startsAt: lastWeek,
          endsAt: nextMonth,
          monthlyFee: 95000,
          status: "ACTIVE",
          notes: "Incluye guarda de 1 casco",
          createdBy: "usr_supervisor_parkmix",
        },
        {
          plate: "BGT704",
          vehicleType: "CAR",
          ownerName: "Felipe Morales",
          ownerDocument: "80142983",
          ownerPhone: "3004129855",
          startsAt: lastWeek,
          endsAt: nextMonth,
          monthlyFee: 210000,
          status: "ACTIVE",
          createdBy: "usr_admin_parkmix",
        },
        {
          plate: "NXP34C",
          vehicleType: "MOTORCYCLE",
          ownerName: "Diana Patricia Ruiz",
          ownerDocument: "52884120",
          ownerPhone: "3176054321",
          startsAt: lastWeek,
          endsAt: nextMonth,
          monthlyFee: 95000,
          status: "ACTIVE",
          createdBy: "usr_supervisor_parkmix",
        },
      ])
      .returning();
    carSubId = insertedSubs[0]?.id;
    console.log(`  ✓ ${insertedSubs.length} mensualidades creadas`);
  }

  // 6. Cash Shift (1 active open shift for OPERADOR)
  const [{ value: shiftsCount }] = await db.select({ value: count() }).from(cashShifts);
  let openShiftId: string | undefined;
  if (shiftsCount === 0) {
    const [shift] = await db
      .insert(cashShifts)
      .values({
        operatorId: "usr_operador_parkmix",
        openedAt: new Date(now.getTime() - 4 * 60 * 60 * 1000),
        openingCash: 150000,
        expectedCash: 171250,
        totalCash: 21250,
        totalCard: 13300,
        totalTransfer: 5400,
        ticketsCount: 4,
        status: "OPEN",
        notes: "Turno mañana — Caseta principal",
      })
      .returning();
    openShiftId = shift.id;
    console.log("  ✓ Turno de caja abierto para operador");
  }

  // 7. Sample Active & Completed Parking Sessions (Cars & Motos)
  const [{ value: sessionsCount }] = await db.select({ value: count() }).from(parkingSessions);
  if (sessionsCount === 0 && carTariffId && motoTariffId) {
    const activeEntries = [
      {
        plate: "KLM482",
        vehicleType: "CAR" as const,
        vehicleBrand: "Mazda CX-30",
        vehicleColor: "Gris Titanio",
        helmetCount: 0,
        spotCode: "C-01",
        tariffId: carTariffId,
        subscriptionId: carSubId ?? null,
        minutesAgo: 95,
        notes: "Mensualidad activa",
      },
      {
        plate: "JQX519",
        vehicleType: "CAR" as const,
        vehicleBrand: "Renault Duster",
        vehicleColor: "Blanco",
        helmetCount: 0,
        spotCode: "C-02",
        tariffId: carTariffId,
        subscriptionId: null,
        minutesAgo: 140,
        notes: "",
      },
      {
        plate: "FTR820",
        vehicleType: "CAR" as const,
        vehicleBrand: "Toyota Corolla",
        vehicleColor: "Azul Oscuro",
        helmetCount: 0,
        spotCode: "C-03",
        tariffId: carTariffId,
        subscriptionId: null,
        minutesAgo: 42,
        notes: "",
      },
      {
        plate: "HLP64F",
        vehicleType: "MOTORCYCLE" as const,
        vehicleBrand: "Yamaha MT-03",
        vehicleColor: "Negro Mate",
        helmetCount: 2,
        spotCode: "M-02",
        tariffId: motoTariffId,
        subscriptionId: null,
        minutesAgo: 68,
        notes: "Deja 2 cascos integrales en casillero #4",
      },
      {
        plate: "ZKD29G",
        vehicleType: "MOTORCYCLE" as const,
        vehicleBrand: "Honda CB190R",
        vehicleColor: "Rojo",
        helmetCount: 1,
        spotCode: "M-03",
        tariffId: motoTariffId,
        subscriptionId: null,
        minutesAgo: 25,
        notes: "1 casco en caseta",
      },
      {
        plate: "WMB77A",
        vehicleType: "MOTORCYCLE" as const,
        vehicleBrand: "Pulsar NS200",
        vehicleColor: "Amarillo",
        helmetCount: 1,
        spotCode: "X-01",
        tariffId: motoTariffId,
        subscriptionId: null,
        minutesAgo: 112,
        notes: "Ubicada en zona mixta",
      },
    ];

    for (const item of activeEntries) {
      const spot = spotByCode.get(item.spotCode);
      if (!spot) continue;
      await db.insert(parkingSessions).values({
        ticketCode: generateTicketCode(now),
        plate: item.plate,
        vehicleType: item.vehicleType,
        vehicleBrand: item.vehicleBrand,
        vehicleColor: item.vehicleColor,
        helmetCount: item.helmetCount,
        spotId: spot.id,
        tariffId: item.tariffId,
        subscriptionId: item.subscriptionId,
        entryOperatorId: "usr_operador_parkmix",
        shiftId: openShiftId ?? null,
        entryTime: new Date(now.getTime() - item.minutesAgo * 60 * 1000),
        status: "ACTIVE",
        notes: item.notes || null,
      });

      await db
        .update(parkingSpots)
        .set({ status: "OCCUPIED", updatedAt: now })
        .where(eq(parkingSpots.id, spot.id));
    }

    // Completed sessions today for realistic reporting & shift KPIs
    const completedRows = [
      {
        plate: "ABC123",
        vehicleType: "CAR" as const,
        vehicleBrand: "Chevrolet Onix",
        vehicleColor: "Plata",
        helmetCount: 0,
        spotCode: "C-04",
        tariffId: carTariffId,
        durationMinutes: 140,
        subtotal: 13300,
        totalAmount: 13300,
        paymentMethod: "CARD" as const,
        hoursAgo: 2,
      },
      {
        plate: "MNO456",
        vehicleType: "CAR" as const,
        vehicleBrand: "Kia Picanto",
        vehicleColor: "Rojo",
        helmetCount: 0,
        spotCode: "C-05",
        tariffId: carTariffId,
        durationMinutes: 175,
        subtotal: 16625,
        totalAmount: 16625,
        paymentMethod: "CASH" as const,
        hoursAgo: 1,
      },
      {
        plate: "XYZ98D",
        vehicleType: "MOTORCYCLE" as const,
        vehicleBrand: "Suzuki Gixxer",
        vehicleColor: "Azul",
        helmetCount: 1,
        spotCode: "M-04",
        tariffId: motoTariffId,
        durationMinutes: 103,
        subtotal: 4625,
        totalAmount: 4625,
        paymentMethod: "CASH" as const,
        hoursAgo: 1.5,
      },
      {
        plate: "QWE41B",
        vehicleType: "MOTORCYCLE" as const,
        vehicleBrand: "AKT NKD 125",
        vehicleColor: "Negro",
        helmetCount: 2,
        spotCode: "M-05",
        tariffId: motoTariffId,
        durationMinutes: 120,
        subtotal: 5400,
        totalAmount: 5400,
        paymentMethod: "TRANSFER" as const,
        hoursAgo: 0.7,
      },
    ];

    for (const c of completedRows) {
      const spot = spotByCode.get(c.spotCode);
      if (!spot) continue;
      const exitTime = new Date(now.getTime() - c.hoursAgo * 60 * 60 * 1000);
      const entryTime = new Date(exitTime.getTime() - c.durationMinutes * 60 * 1000);
      await db.insert(parkingSessions).values({
        ticketCode: generateTicketCode(exitTime),
        plate: c.plate,
        vehicleType: c.vehicleType,
        vehicleBrand: c.vehicleBrand,
        vehicleColor: c.vehicleColor,
        helmetCount: c.helmetCount,
        spotId: spot.id,
        tariffId: c.tariffId,
        entryOperatorId: "usr_operador_parkmix",
        exitOperatorId: "usr_operador_parkmix",
        shiftId: openShiftId ?? null,
        entryTime,
        exitTime,
        durationMinutes: c.durationMinutes,
        subtotal: c.subtotal,
        discountAmount: 0,
        totalAmount: c.totalAmount,
        paymentMethod: c.paymentMethod,
        amountReceived: c.totalAmount,
        changeGiven: 0,
        status: "COMPLETED",
      });
    }

    await db.insert(auditLogs).values({
      actorId: "usr_admin_parkmix",
      actorEmail: "admin@parkmix.co",
      actorRole: "ADMIN",
      action: "SYSTEM_BOOTSTRAP_SEED",
      resourceType: "system",
      status: "SUCCESS",
      metadata: { spots: 44, roles: ["ADMIN", "SUPERVISOR", "OPERADOR"] },
    });

    console.log("  ✓ Sesiones activas (3 carros, 3 motos) y completadas (4) creadas");
  }

  console.log("✅ Seed completado exitosamente.");
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("❌ Error ejecutando seed:", err);
    process.exit(1);
  });
