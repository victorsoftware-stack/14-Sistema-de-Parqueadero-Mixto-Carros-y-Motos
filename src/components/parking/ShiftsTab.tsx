"use client";

import { useState, useEffect, useCallback } from "react";
import { Wallet, Lock, Unlock, CheckCircle2, AlertTriangle } from "lucide-react";
import { formatCOP } from "@/lib/parking-domain";
import type { ClientUser } from "./types";

interface ShiftRow {
  id: string;
  operatorId: string;
  operatorName: string;
  operatorRole: string;
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  expectedCash: number;
  declaredCash: number | null;
  difference: number | null;
  totalCash: number;
  totalCard: number;
  totalTransfer: number;
  ticketsCount: number;
  status: "OPEN" | "CLOSED";
  notes: string | null;
  closedByName: string | null;
}

interface Props {
  user: ClientUser;
  onToast: (type: "success" | "error" | "info", text: string) => void;
}

export function ShiftsTab({ user, onToast }: Props) {
  const canCloseAny = user.permissions.includes("shifts:close_any");
  const canReadAll = user.permissions.includes("shifts:read_all");

  const [shifts, setShifts] = useState<ShiftRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [openingCash, setOpeningCash] = useState("100000");
  const [openNotes, setOpenNotes] = useState("");
  const [closingShift, setClosingShift] = useState<ShiftRow | null>(null);
  const [declaredCash, setDeclaredCash] = useState("");
  const [closeNotes, setCloseNotes] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/shifts", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setShifts(d.shifts ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const myOpenShift = shifts.find(
    (s) => s.operatorId === user.id && s.status === "OPEN"
  );

  async function handleOpenShift(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/shifts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        openingCash: Math.max(0, Math.round(Number(openingCash) || 0)),
        notes: openNotes,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      onToast("error", d.error || "No se pudo abrir el turno.");
      return;
    }
    onToast("success", "Turno de caja abierto correctamente.");
    setOpenNotes("");
    await load();
  }

  async function handleCloseShift(e: React.FormEvent) {
    e.preventDefault();
    if (!closingShift) return;
    const res = await fetch(`/api/shifts/${closingShift.id}/close`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        declaredCash: Math.max(0, Math.round(Number(declaredCash) || 0)),
        notes: closeNotes,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      onToast("error", d.error || "No se pudo cerrar el turno.");
      return;
    }
    onToast("success", "Corte de caja cerrado y auditado.");
    setClosingShift(null);
    setDeclaredCash("");
    setCloseNotes("");
    await load();
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold">Caja y Turnos Operativos</h1>
        <p className="text-xs sm:text-sm text-[var(--text-muted)]">
          {canReadAll
            ? "Supervisión de todos los turnos de caja y cuadres de efectivo."
            : "Control exclusivo de tu turno de caja (aislamiento anti-IDOR)."}
        </p>
      </div>

      {/* Open Own Shift Card */}
      {!myOpenShift ? (
        <form
          onSubmit={handleOpenShift}
          className="rounded-2xl surface-card p-5 space-y-4 max-w-xl"
        >
          <div className="flex items-center gap-2 font-bold text-base">
            <Unlock className="w-5 h-5 text-emerald-400" />
            Abrir Mi Turno de Caja
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">
                Base Inicial en Efectivo (COP)
              </label>
              <input
                type="number"
                min={0}
                required
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                className="w-full h-11 px-3 rounded-xl surface-elevated font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">
                Observación del Turno
              </label>
              <input
                type="text"
                maxLength={200}
                value={openNotes}
                onChange={(e) => setOpenNotes(e.target.value)}
                placeholder="Turno tarde / Caseta 1"
                className="w-full h-11 px-3 rounded-xl surface-elevated text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            className="h-11 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm cursor-pointer"
          >
            Iniciar Turno de Caja
          </button>
        </form>
      ) : (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase text-emerald-400">
                Tu Turno Actual Abierto
              </span>
              <h2 className="text-lg font-bold mt-0.5">{myOpenShift.operatorName}</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Abierto: {new Date(myOpenShift.openedAt).toLocaleString("es-CO")} ·{" "}
                {myOpenShift.ticketsCount} tiquetes cobrados
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setClosingShift(myOpenShift);
                setDeclaredCash(String(myOpenShift.expectedCash));
                setCloseNotes("");
              }}
              className="h-11 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <Lock className="w-4 h-4" /> Hacer Corte y Cerrar
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl surface-card p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Base Inicial</div>
              <div className="font-mono font-bold text-base mt-1">
                {formatCOP(myOpenShift.openingCash)}
              </div>
            </div>
            <div className="rounded-xl surface-card p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Efectivo Cobrado</div>
              <div className="font-mono font-bold text-base text-emerald-400 mt-1">
                {formatCOP(myOpenShift.totalCash)}
              </div>
            </div>
            <div className="rounded-xl surface-card p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Tarjeta + QR</div>
              <div className="font-mono font-bold text-base text-sky-400 mt-1">
                {formatCOP(myOpenShift.totalCard + myOpenShift.totalTransfer)}
              </div>
            </div>
            <div className="rounded-xl surface-card p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Efectivo Esperado en Caja</div>
              <div className="font-mono font-bold text-base text-amber-400 mt-1">
                {formatCOP(myOpenShift.expectedCash)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Close Shift Modal */}
      {closingShift && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCloseShift}
            className="w-full max-w-md rounded-2xl surface-card p-6 space-y-4"
          >
            <h3 className="text-lg font-bold flex items-center gap-2">
              <Wallet className="w-5 h-5 text-amber-400" />
              Cierre y Arqueo de Caja
            </h3>
            <div className="rounded-xl surface-elevated p-3.5 space-y-1 text-xs font-mono">
              <div className="flex justify-between">
                <span>Operador:</span>
                <strong>{closingShift.operatorName}</strong>
              </div>
              <div className="flex justify-between">
                <span>Efectivo esperado (Base + Cobros):</span>
                <strong className="text-emerald-400">
                  {formatCOP(closingShift.openingCash + closingShift.totalCash)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Recaudo Tarjeta / QR:</span>
                <span>{formatCOP(closingShift.totalCard + closingShift.totalTransfer)}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Efectivo Contado Físicamente (COP)
              </label>
              <input
                type="number"
                min={0}
                required
                value={declaredCash}
                onChange={(e) => setDeclaredCash(e.target.value)}
                className="w-full h-11 px-3 rounded-xl surface-elevated font-mono font-bold text-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Notas del Cierre
              </label>
              <input
                type="text"
                maxLength={200}
                value={closeNotes}
                onChange={(e) => setCloseNotes(e.target.value)}
                placeholder="Cuadre conforme, novedades..."
                className="w-full h-11 px-3 rounded-xl surface-elevated text-sm"
              />
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setClosingShift(null)}
                className="flex-1 h-11 rounded-xl surface-elevated text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold cursor-pointer"
              >
                Confirmar Cierre
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Shifts History */}
      <div className="rounded-2xl surface-card overflow-hidden">
        <div className="p-4 border-b border-[var(--border)] font-bold text-sm">
          Historial de Turnos ({shifts.length})
        </div>
        {loading ? (
          <div className="p-6 text-center text-sm text-[var(--text-muted)]">Cargando...</div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {shifts.map((s) => (
              <div
                key={s.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm">{s.operatorName}</span>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                        s.status === "OPEN"
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-slate-700/70 text-slate-300"
                      }`}
                    >
                      {s.status === "OPEN" ? "ABIERTO" : "CERRADO"}
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">
                      {s.ticketsCount} cobros
                    </span>
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    Inicio: {new Date(s.openedAt).toLocaleString("es-CO")}
                    {s.closedAt && ` · Cierre: ${new Date(s.closedAt).toLocaleString("es-CO")}`}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
                  <div>
                    <span className="text-[var(--text-muted)] block text-[10px]">Efectivo Esp.</span>
                    <strong>{formatCOP(s.expectedCash)}</strong>
                  </div>
                  {s.status === "CLOSED" && s.difference !== null && (
                    <div>
                      <span className="text-[var(--text-muted)] block text-[10px]">Diferencia</span>
                      <span
                        className={`inline-flex items-center gap-1 font-bold ${
                          s.difference === 0
                            ? "text-emerald-400"
                            : s.difference > 0
                            ? "text-sky-400"
                            : "text-rose-400"
                        }`}
                      >
                        {s.difference === 0 ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {formatCOP(s.difference)}
                      </span>
                    </div>
                  )}
                  {s.status === "OPEN" && (canCloseAny || s.operatorId === user.id) && (
                    <button
                      type="button"
                      onClick={() => {
                        setClosingShift(s);
                        setDeclaredCash(String(s.expectedCash));
                        setCloseNotes("");
                      }}
                      className="h-9 px-3 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 font-sans font-semibold cursor-pointer"
                    >
                      Cerrar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
