"use client";

import { useState, useEffect, useCallback } from "react";
import { Car, Bike, Download, BarChart3, Wallet } from "lucide-react";
import { formatCOP, formatDuration, PAYMENT_LABELS, type PaymentMethod } from "@/lib/parking-domain";

interface ReportData {
  periodDays: number;
  summary: {
    totalRevenue: number;
    totalDiscounts: number;
    completedCount: number;
    activeCount: number;
    voidedCount: number;
  };
  byVehicle: {
    CAR: { count: number; revenue: number; avgMinutes: number };
    MOTORCYCLE: { count: number; revenue: number; avgMinutes: number };
  };
  byPayment: Record<string, { count: number; total: number }>;
}

export function ReportsTab() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/reports?days=${days}`, { cache: "no-store" });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  const totalVehRev = (data?.byVehicle.CAR.revenue ?? 0) + (data?.byVehicle.MOTORCYCLE.revenue ?? 0);
  const carShare = totalVehRev > 0 ? Math.round(((data?.byVehicle.CAR.revenue ?? 0) / totalVehRev) * 100) : 0;
  const motoShare = totalVehRev > 0 ? 100 - carShare : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">Reportes Financieros y Operativos</h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            Comparativa de recaudo Carros vs Motos y exportación CSV protegida contra CSV Injection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`h-9 px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                days === d ? "bg-sky-500 text-slate-950" : "surface-card text-[var(--text-muted)]"
              }`}
            >
              Últimos {d}d
            </button>
          ))}
          <a
            href={`/api/reports/export?days=${days}`}
            className="h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> Exportar CSV
          </a>
        </div>
      </div>

      {loading || !data ? (
        <div className="p-8 text-sm text-[var(--text-muted)]">Calculando reportes...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl surface-card p-5">
              <div className="text-xs uppercase font-semibold text-emerald-400 flex items-center gap-1.5">
                <Wallet className="w-4 h-4" /> Recaudo Total ({days}d)
              </div>
              <div className="text-2xl sm:text-3xl font-mono font-extrabold text-emerald-400 mt-2">
                {formatCOP(data.summary.totalRevenue)}
              </div>
              <div className="text-xs text-[var(--text-muted)] mt-1">
                {data.summary.completedCount} tiquetes liquidados · Desc.{" "}
                {formatCOP(data.summary.totalDiscounts)}
              </div>
            </div>

            <div className="rounded-2xl surface-card p-5">
              <div className="text-xs uppercase font-semibold text-sky-400 flex items-center gap-1.5">
                <Car className="w-4 h-4" /> Recaudo Carros ({carShare}%)
              </div>
              <div className="text-2xl font-mono font-extrabold mt-2">
                {formatCOP(data.byVehicle.CAR.revenue)}
              </div>
              <div className="text-xs text-[var(--text-muted)] mt-1">
                {data.byVehicle.CAR.count} salidas · Promedio{" "}
                {formatDuration(data.byVehicle.CAR.avgMinutes)}
              </div>
            </div>

            <div className="rounded-2xl surface-card p-5">
              <div className="text-xs uppercase font-semibold text-amber-400 flex items-center gap-1.5">
                <Bike className="w-4 h-4" /> Recaudo Motos ({motoShare}%)
              </div>
              <div className="text-2xl font-mono font-extrabold mt-2">
                {formatCOP(data.byVehicle.MOTORCYCLE.revenue)}
              </div>
              <div className="text-xs text-[var(--text-muted)] mt-1">
                {data.byVehicle.MOTORCYCLE.count} salidas · Promedio{" "}
                {formatDuration(data.byVehicle.MOTORCYCLE.avgMinutes)}
              </div>
            </div>
          </div>

          {/* Visual Mix Bar */}
          <div className="rounded-2xl surface-card p-5 space-y-3">
            <div className="flex items-center justify-between text-sm font-bold">
              <span className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-sky-400" />
                Participación de Ingresos: Carros vs Motos
              </span>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                Carros {carShare}% · Motos {motoShare}%
              </span>
            </div>
            <div className="h-4 w-full rounded-full overflow-hidden bg-slate-800 flex">
              <div className="bg-sky-500 h-full transition-all" style={{ width: `${carShare}%` }} />
              <div
                className="bg-amber-500 h-full transition-all"
                style={{ width: `${motoShare}%` }}
              />
            </div>
          </div>

          {/* Payment Method Breakdown */}
          <div className="rounded-2xl surface-card p-5 space-y-3">
            <h2 className="font-bold text-sm">Desglose por Método de Pago</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {Object.entries(data.byPayment).map(([method, stats]) => (
                <div key={method} className="rounded-xl surface-elevated p-3.5">
                  <div className="text-xs text-[var(--text-muted)]">
                    {PAYMENT_LABELS[method as PaymentMethod] ?? method}
                  </div>
                  <div className="font-mono font-bold text-base mt-1">
                    {formatCOP(stats.total)}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {stats.count} transacción(es)
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
