"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Car,
  Bike,
  Layers,
  Wallet,
  Clock,
  ArrowUpRight,
  RefreshCw,
  HardHat,
  CreditCard,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import { formatCOP, formatDuration } from "@/lib/parking-domain";
import type { ClientUser, TabId } from "./types";

interface DashboardResponse {
  config: {
    parkingName: string;
    graceMinutes: number;
  } | null;
  spots: {
    car: { total: number; occupied: number; available: number; maintenance: number };
    motorcycle: { total: number; occupied: number; available: number; maintenance: number };
    mixed: { total: number; occupied: number; available: number; maintenance: number };
  };
  totals: {
    totalSpots: number;
    occupiedSpots: number;
    availableSpots: number;
    activeCars: number;
    activeMotos: number;
    activeHelmets: number;
    activeSubscriptions: number;
    todayCompletedCount: number;
    todayRevenueTotal: number;
    todayRevenueCars: number;
    todayRevenueMotos: number;
    estimatedOpenRevenue: number;
  };
  openShift: {
    id: string;
    openingCash: number;
    expectedCash: number;
    totalCash: number;
    totalCard: number;
    totalTransfer: number;
    ticketsCount: number;
    openedAt: string;
  } | null;
  recentActive: Array<{
    id: string;
    ticketCode: string;
    plate: string;
    vehicleType: "CAR" | "MOTORCYCLE";
    vehicleBrand: string | null;
    helmetCount: number;
    spotCode: string;
    entryTime: string;
    hasSubscription: boolean;
    durationMinutes: number;
    estimatedTotal: number;
  }>;
}

interface Props {
  user: ClientUser;
  onNavigate: (tab: TabId) => void;
}

export function OverviewTab({ user, onNavigate }: Props) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => load(true), 30000);
    return () => clearInterval(timer);
  }, [load]);

  if (loading || !data) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 animate-pulse">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="h-32 rounded-2xl surface-card" />
        ))}
      </div>
    );
  }

  const carPct = data.spots.car.total
    ? Math.round((data.spots.car.occupied / data.spots.car.total) * 100)
    : 0;
  const motoPct = data.spots.motorcycle.total
    ? Math.round((data.spots.motorcycle.occupied / data.spots.motorcycle.total) * 100)
    : 0;
  const mixedPct = data.spots.mixed.total
    ? Math.round((data.spots.mixed.occupied / data.spots.mixed.total) * 100)
    : 0;

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Panel Operativo Mixto
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            {data.config?.parkingName ?? "ParkMix Pro"} · Bienvenido, {user.name}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => load(true)}
            className="h-10 px-3.5 rounded-xl surface-card hover:border-sky-500/50 text-xs font-medium inline-flex items-center gap-2 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin text-sky-400" : ""}`} />
            Actualizar
          </button>
          <button
            type="button"
            onClick={() => onNavigate("operations")}
            className="h-10 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 transition cursor-pointer shadow-lg shadow-sky-500/20"
          >
            Registrar Vehículo
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Shift Status Banner */}
      {!data.openShift ? (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-amber-300">
                No tienes un turno de caja abierto
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Abre tu turno con base de efectivo para contabilizar automáticamente los cobros de carros y motos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("shifts")}
            className="h-10 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs shrink-0 cursor-pointer"
          >
            Abrir Turno
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-emerald-300">
                Turno de Caja Activo · {data.openShift.ticketsCount} cobro(s)
              </div>
              <div className="text-xs text-[var(--text-muted)] flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5 font-mono">
                <span>Efectivo esperado: {formatCOP(data.openShift.expectedCash)}</span>
                <span>Tarjeta: {formatCOP(data.openShift.totalCard)}</span>
                <span>Transferencia: {formatCOP(data.openShift.totalTransfer)}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("shifts")}
            className="h-9 px-3.5 rounded-xl border border-emerald-500/40 hover:bg-emerald-500/20 text-emerald-300 text-xs font-semibold shrink-0 cursor-pointer"
          >
            Ver / Cerrar Caja
          </button>
        </div>
      )}

      {/* Primary KPI Grid — 1 col mobile, 2 cols tablet, 4 cols desktop */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Carros */}
        <div className="rounded-2xl surface-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-sky-400">
              Carros Activos
            </span>
            <div className="h-9 w-9 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
              <Car className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-bold font-mono">{data.totals.activeCars}</span>
            <span className="text-xs text-[var(--text-muted)] font-mono">
              {data.spots.car.available} libres / {data.spots.car.total}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-sky-500 rounded-full transition-all"
              style={{ width: `${Math.min(100, carPct)}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
            <span>Ocupación Zona A: {carPct}%</span>
            <span>Hoy: {formatCOP(data.totals.todayRevenueCars)}</span>
          </div>
        </div>

        {/* Motos */}
        <div className="rounded-2xl surface-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
              Motos Activas
            </span>
            <div className="h-9 w-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
              <Bike className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-bold font-mono">{data.totals.activeMotos}</span>
            <span className="text-xs text-[var(--text-muted)] font-mono">
              {data.spots.motorcycle.available} libres / {data.spots.motorcycle.total}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-amber-500 rounded-full transition-all"
              style={{ width: `${Math.min(100, motoPct)}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1">
              <HardHat className="w-3.5 h-3.5 text-amber-400" />
              {data.totals.activeHelmets} cascos en custodia
            </span>
            <span>Hoy: {formatCOP(data.totals.todayRevenueMotos)}</span>
          </div>
        </div>

        {/* Zona Mixta + Total Cupos */}
        <div className="rounded-2xl surface-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-violet-400">
              Cupos Totales & Mixtos
            </span>
            <div className="h-9 w-9 rounded-xl bg-violet-500/15 text-violet-400 flex items-center justify-center">
              <Layers className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-bold font-mono">
              {data.totals.availableSpots}
              <span className="text-base font-normal text-[var(--text-muted)]">
                /{data.totals.totalSpots}
              </span>
            </span>
            <span className="text-xs text-emerald-400 font-medium">Disponibles</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-violet-500 rounded-full transition-all"
              style={{ width: `${Math.min(100, mixedPct)}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
            <span>
              Zona Mixta: {data.spots.mixed.available}/{data.spots.mixed.total} libres
            </span>
            <span className="inline-flex items-center gap-1">
              <CreditCard className="w-3 h-3" /> {data.totals.activeSubscriptions} abonados
            </span>
          </div>
        </div>

        {/* Recaudo Hoy */}
        <div className="rounded-2xl surface-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Recaudo Hoy
            </span>
            <div className="h-9 w-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-emerald-400">
            {formatCOP(data.totals.todayRevenueTotal)}
          </div>
          <div className="text-xs text-[var(--text-muted)] flex items-center justify-between pt-1 border-t border-[var(--border)]">
            <span>{data.totals.todayCompletedCount} salidas hoy</span>
            <span className="font-mono text-sky-400">
              +{formatCOP(data.totals.estimatedOpenRevenue)} en curso
            </span>
          </div>
        </div>
      </div>

      {/* Live Active Vehicles Snapshot */}
      <div className="rounded-2xl surface-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border)] flex items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-base">Vehículos Dentro del Parqueadero</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Liquidación estimada en tiempo real para carros y motos
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("operations")}
            className="text-xs font-semibold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
          >
            Ir a Operación
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {data.recentActive.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--text-muted)]">
            No hay vehículos activos en este momento.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {data.recentActive.map((item) => (
              <div
                key={item.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-800/30 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`px-2.5 py-1.5 rounded-lg font-mono font-extrabold text-sm tracking-wider shrink-0 ${
                      item.vehicleType === "CAR" ? "plate-car" : "plate-moto"
                    }`}
                  >
                    {item.plate}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                          item.vehicleType === "CAR"
                            ? "bg-sky-500/15 text-sky-400 border-sky-500/30"
                            : "bg-amber-500/15 text-amber-400 border-amber-500/30"
                        }`}
                      >
                        {item.vehicleType === "CAR" ? (
                          <Car className="w-3 h-3" />
                        ) : (
                          <Bike className="w-3 h-3" />
                        )}
                        {item.vehicleType === "CAR" ? "Carro" : "Moto"}
                      </span>
                      <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md surface-elevated">
                        Celda {item.spotCode}
                      </span>
                      {item.helmetCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                          <HardHat className="w-3 h-3" /> {item.helmetCount} casco(s)
                        </span>
                      )}
                      {item.hasSubscription && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-medium">
                          Mensualidad
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-1 truncate">
                      {item.vehicleBrand || "Sin marca"} · Ticket{" "}
                      <span className="font-mono">{item.ticketCode}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <div className="text-left sm:text-right">
                    <div className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                      <Clock className="w-3.5 h-3.5" />
                      {formatDuration(item.durationMinutes)}
                    </div>
                    <div className="font-mono font-bold text-base text-emerald-400">
                      {item.hasSubscription ? "$0 (Abonado)" : formatCOP(item.estimatedTotal)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate("operations")}
                    className="h-9 px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 text-xs font-semibold cursor-pointer"
                  >
                    Cobrar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
