"use client";

import { useState, useEffect, useCallback } from "react";
import { Car, Bike, Save, Lock } from "lucide-react";
import { formatCOP } from "@/lib/parking-domain";
import type { ClientUser, TariffItem } from "./types";

interface Props {
  user: ClientUser;
  onToast: (type: "success" | "error" | "info", text: string) => void;
}

export function TariffsTab({ user, onToast }: Props) {
  const canManage = user.permissions.includes("tariffs:manage");
  const [tariffs, setTariffs] = useState<TariffItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/tariffs", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setTariffs(d.tariffs ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function updateField<K extends keyof TariffItem>(id: string, key: K, value: TariffItem[K]) {
    setTariffs((prev) => prev.map((t) => (t.id === id ? { ...t, [key]: value } : t)));
  }

  async function handleSave(t: TariffItem) {
    setSavingId(t.id);
    try {
      const res = await fetch("/api/tariffs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: t.id,
          name: t.name,
          minuteRate: Number(t.minuteRate),
          hourRate: Number(t.hourRate),
          fractionMinutes: Number(t.fractionMinutes),
          dailyMaxRate: Number(t.dailyMaxRate),
          nightFlatRate: Number(t.nightFlatRate),
          nightStartHour: Number(t.nightStartHour ?? 20),
          nightEndHour: Number(t.nightEndHour ?? 6),
          monthlyRate: Number(t.monthlyRate),
          graceMinutes: Number(t.graceMinutes),
          billingMode: t.billingMode,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        onToast("error", d.error || "No se pudo actualizar la tarifa.");
        return;
      }
      onToast("success", `Tarifa de ${t.vehicleType === "CAR" ? "Carros" : "Motos"} actualizada.`);
      await load();
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold">Tarifas Diferenciadas (Carros y Motos)</h1>
        <p className="text-xs sm:text-sm text-[var(--text-muted)]">
          {canManage
            ? "Configuración de tarifas vigentes con registro automático en auditoría."
            : "Consulta de tarifas vigentes (solo el Administrador puede modificarlas)."}
        </p>
      </div>

      {loading ? (
        <div className="p-8 text-sm text-[var(--text-muted)]">Cargando tarifas...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {tariffs.map((t) => {
            const isCar = t.vehicleType === "CAR";
            return (
              <div key={t.id} className="rounded-2xl surface-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className={`h-11 w-11 rounded-xl flex items-center justify-center ${
                        isCar
                          ? "bg-sky-500/15 text-sky-400"
                          : "bg-amber-500/15 text-amber-400"
                      }`}
                    >
                      {isCar ? <Car className="w-6 h-6" /> : <Bike className="w-6 h-6" />}
                    </div>
                    <div>
                      <h2 className="font-bold text-base">
                        {isCar ? "Tarifa Carros" : "Tarifa Motos"}
                      </h2>
                      <p className="text-xs text-[var(--text-muted)]">{t.name}</p>
                    </div>
                  </div>
                  {!canManage && (
                    <span className="text-[11px] inline-flex items-center gap-1 text-[var(--text-muted)] surface-elevated px-2.5 py-1 rounded-full">
                      <Lock className="w-3 h-3" /> Solo lectura
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">
                      Modo de Cobro
                    </label>
                    <select
                      disabled={!canManage}
                      value={t.billingMode}
                      onChange={(e) =>
                        updateField(
                          t.id,
                          "billingMode",
                          e.target.value as TariffItem["billingMode"]
                        )
                      }
                      className="w-full h-10 px-3 rounded-xl surface-elevated text-sm disabled:opacity-70"
                    >
                      <option value="MINUTE">Por Minuto</option>
                      <option value="FRACTION">Por Fracción</option>
                      <option value="HOUR">Por Hora</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">
                      Minutos de Gracia
                    </label>
                    <input
                      type="number"
                      disabled={!canManage}
                      value={t.graceMinutes}
                      onChange={(e) => updateField(t.id, "graceMinutes", Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-xl surface-elevated font-mono text-sm disabled:opacity-70"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">
                      Valor Minuto (COP)
                    </label>
                    <input
                      type="number"
                      disabled={!canManage}
                      value={t.minuteRate}
                      onChange={(e) => updateField(t.id, "minuteRate", Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-xl surface-elevated font-mono text-sm disabled:opacity-70"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">
                      Valor Hora (COP)
                    </label>
                    <input
                      type="number"
                      disabled={!canManage}
                      value={t.hourRate}
                      onChange={(e) => updateField(t.id, "hourRate", Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-xl surface-elevated font-mono text-sm disabled:opacity-70"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">
                      Tope Plena / Día (COP)
                    </label>
                    <input
                      type="number"
                      disabled={!canManage}
                      value={t.dailyMaxRate}
                      onChange={(e) => updateField(t.id, "dailyMaxRate", Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-xl surface-elevated font-mono text-sm disabled:opacity-70"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">
                      Mensualidad (COP)
                    </label>
                    <input
                      type="number"
                      disabled={!canManage}
                      value={t.monthlyRate}
                      onChange={(e) => updateField(t.id, "monthlyRate", Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-xl surface-elevated font-mono text-sm disabled:opacity-70"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">
                      Tarifa Nocturna Plena (COP)
                    </label>
                    <input
                      type="number"
                      disabled={!canManage}
                      value={t.nightFlatRate}
                      onChange={(e) => updateField(t.id, "nightFlatRate", Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-xl surface-elevated font-mono text-sm disabled:opacity-70"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">
                      Franja Nocturna (Inicio → Fin)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        min={0}
                        max={23}
                        disabled={!canManage}
                        value={t.nightStartHour ?? 20}
                        onChange={(e) =>
                          updateField(t.id, "nightStartHour", Number(e.target.value))
                        }
                        title="Hora inicio (0-23)"
                        className="w-full h-10 px-2 rounded-xl surface-elevated font-mono text-sm text-center disabled:opacity-70"
                      />
                      <input
                        type="number"
                        min={0}
                        max={23}
                        disabled={!canManage}
                        value={t.nightEndHour ?? 6}
                        onChange={(e) =>
                          updateField(t.id, "nightEndHour", Number(e.target.value))
                        }
                        title="Hora fin (0-23)"
                        className="w-full h-10 px-2 rounded-xl surface-elevated font-mono text-sm text-center disabled:opacity-70"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-xl surface-elevated p-3 text-xs text-[var(--text-muted)] flex flex-wrap justify-between gap-2 font-mono">
                  <span>1h aprox: {formatCOP(t.billingMode === "MINUTE" ? t.minuteRate * 60 : t.hourRate)}</span>
                  <span>Nocturna ({t.nightStartHour ?? 20}h–{t.nightEndHour ?? 6}h): {formatCOP(t.nightFlatRate)}</span>
                  <span>Tope 24h: {formatCOP(t.dailyMaxRate)}</span>
                </div>

                {canManage && (
                  <button
                    type="button"
                    disabled={savingId === t.id}
                    onClick={() => handleSave(t)}
                    className="w-full h-11 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-4 h-4" />
                    {savingId === t.id ? "Guardando..." : "Guardar Cambios de Tarifa"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
