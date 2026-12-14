"use client";

import { useState, useEffect, useCallback } from "react";
import { Car, Bike, Layers, Wrench, Plus, CheckCircle2, HardHat } from "lucide-react";
import type { ClientUser, SpotItem } from "./types";

interface Props {
  user: ClientUser;
  onToast: (type: "success" | "error" | "info", text: string) => void;
}

export function SpotsMapTab({ user, onToast }: Props) {
  const canToggleMaint = user.permissions.includes("spots:toggle_maintenance");
  const canManage = user.permissions.includes("spots:manage");

  const [spots, setSpots] = useState<SpotItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"ALL" | "CAR" | "MOTORCYCLE" | "MIXED">("ALL");

  // New Spot Form (ADMIN only)
  const [showCreate, setShowCreate] = useState(false);
  const [code, setCode] = useState("");
  const [zone, setZone] = useState("Zona A — Carros");
  const [floor, setFloor] = useState("Nivel 1");
  const [allowedType, setAllowedType] = useState<"CAR" | "MOTORCYCLE" | "MIXED">("CAR");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/spots", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setSpots(d.spots ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleMaintenance(spot: SpotItem) {
    if (!canToggleMaint) return;
    if (spot.status === "OCCUPIED") {
      onToast("info", `Celda ${spot.code} ocupada por ${spot.activeSession?.plate ?? "vehículo"}.`);
      return;
    }
    const nextStatus = spot.status === "MAINTENANCE" ? "AVAILABLE" : "MAINTENANCE";
    const res = await fetch(`/api/spots/${spot.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const d = await res.json();
    if (!res.ok) {
      onToast("error", d.error || "No se pudo cambiar el estado.");
      return;
    }
    onToast(
      "success",
      `Celda ${spot.code} marcada como ${nextStatus === "AVAILABLE" ? "Disponible" : "Mantenimiento"}`
    );
    await load();
  }

  async function handleCreateSpot(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/spots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        zone,
        floor,
        allowedVehicleType: allowedType,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      onToast("error", d.error || "No se pudo crear la celda.");
      return;
    }
    onToast("success", `Celda ${d.spot.code} creada correctamente.`);
    setCode("");
    setShowCreate(false);
    await load();
  }

  const groups: Array<{
    type: "CAR" | "MOTORCYCLE" | "MIXED";
    title: string;
    accent: string;
    icon: typeof Car;
  }> = [
    { type: "CAR", title: "Zona Carros (Exclusiva)", accent: "text-sky-400", icon: Car },
    { type: "MOTORCYCLE", title: "Zona Motos (Exclusiva)", accent: "text-amber-400", icon: Bike },
    { type: "MIXED", title: "Zona Mixta (Carros o Motos)", accent: "text-violet-400", icon: Layers },
  ];

  const visibleGroups =
    filter === "ALL" ? groups : groups.filter((g) => g.type === filter);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">Mapa Interactivo de Celdas</h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            Disponibilidad en tiempo real por tipo de vehículo.{" "}
            {canToggleMaint
              ? "Toque una celda libre para alternar mantenimiento."
              : "Vista en modo consulta."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["ALL", "CAR", "MOTORCYCLE", "MIXED"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`h-9 px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                filter === f
                  ? "bg-sky-500 text-slate-950"
                  : "surface-card text-[var(--text-muted)]"
              }`}
            >
              {f === "ALL" ? "Todas" : f === "CAR" ? "Carros" : f === "MOTORCYCLE" ? "Motos" : "Mixtas"}
            </button>
          ))}
          {canManage && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Nueva Celda
            </button>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-emerald-500" /> Disponible
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-rose-500" /> Ocupada
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-slate-500" /> Mantenimiento
        </span>
      </div>

      {/* Admin Create Spot Panel */}
      {showCreate && canManage && (
        <form
          onSubmit={handleCreateSpot}
          className="rounded-2xl surface-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
        >
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Código</label>
            <input
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="C-17 / M-25 / X-05"
              className="w-full h-10 px-3 rounded-xl surface-elevated font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Tipo Permitido</label>
            <select
              value={allowedType}
              onChange={(e) => {
                const v = e.target.value as "CAR" | "MOTORCYCLE" | "MIXED";
                setAllowedType(v);
                setZone(
                  v === "CAR"
                    ? "Zona A — Carros"
                    : v === "MOTORCYCLE"
                    ? "Zona B — Motos"
                    : "Zona C — Mixta"
                );
              }}
              className="w-full h-10 px-3 rounded-xl surface-elevated text-sm"
            >
              <option value="CAR">Carro</option>
              <option value="MOTORCYCLE">Moto</option>
              <option value="MIXED">Mixta</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Zona</label>
            <input
              required
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              className="w-full h-10 px-3 rounded-xl surface-elevated text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Nivel / Piso</label>
            <input
              required
              value={floor}
              onChange={(e) => setFloor(e.target.value)}
              className="w-full h-10 px-3 rounded-xl surface-elevated text-sm"
            />
          </div>
          <button
            type="submit"
            className="h-10 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
          >
            Guardar Celda
          </button>
        </form>
      )}

      {loading ? (
        <div className="p-8 text-center text-sm text-[var(--text-muted)]">
          Cargando mapa de parqueadero...
        </div>
      ) : (
        <div className="space-y-6">
          {visibleGroups.map((group) => {
            const Icon = group.icon;
            const groupSpots = spots.filter((s) => s.allowedVehicleType === group.type);
            const avail = groupSpots.filter((s) => s.status === "AVAILABLE").length;
            return (
              <div key={group.type} className="rounded-2xl surface-card p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Icon className={`w-5 h-5 ${group.accent}`} />
                    <h2 className="font-bold text-base">{group.title}</h2>
                  </div>
                  <span className="text-xs font-mono text-[var(--text-muted)]">
                    {avail} disponibles / {groupSpots.length} total
                  </span>
                </div>

                <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8 gap-2.5">
                  {groupSpots.map((sp) => {
                    const isOcc = sp.status === "OCCUPIED";
                    const isMaint = sp.status === "MAINTENANCE";

                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => toggleMaintenance(sp)}
                        className={`p-3 rounded-xl border text-left transition flex flex-col justify-between min-h-[88px] ${
                          canToggleMaint && !isOcc ? "cursor-pointer hover:scale-[1.02]" : "cursor-default"
                        } ${
                          isOcc
                            ? "border-rose-500/45 bg-rose-500/15"
                            : isMaint
                            ? "border-slate-600/60 bg-slate-800/70 opacity-75"
                            : "border-emerald-500/35 bg-emerald-500/10"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-bold text-xs">{sp.code}</span>
                          {isOcc ? (
                            sp.activeSession?.vehicleType === "MOTORCYCLE" ? (
                              <Bike className="w-3.5 h-3.5 text-amber-400" />
                            ) : (
                              <Car className="w-3.5 h-3.5 text-sky-400" />
                            )
                          ) : isMaint ? (
                            <Wrench className="w-3.5 h-3.5 text-slate-400" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                        </div>

                        {isOcc && sp.activeSession ? (
                          <div className="mt-2">
                            <div className="font-mono font-extrabold text-xs text-white">
                              {sp.activeSession.plate}
                            </div>
                            {sp.activeSession.helmetCount > 0 && (
                              <div className="text-[10px] text-amber-300 inline-flex items-center gap-0.5">
                                <HardHat className="w-3 h-3" /> {sp.activeSession.helmetCount}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="text-[11px] font-medium mt-2">
                            {isMaint ? (
                              <span className="text-slate-400">Mant.</span>
                            ) : (
                              <span className="text-emerald-400">Libre</span>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
