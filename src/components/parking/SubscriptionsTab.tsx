"use client";

import { useState, useEffect, useCallback } from "react";
import { Car, Bike, Plus, Trash2, PauseCircle, PlayCircle } from "lucide-react";
import { formatCOP } from "@/lib/parking-domain";
import type { ClientUser } from "./types";

interface SubscriptionRow {
  id: string;
  plate: string;
  vehicleType: "CAR" | "MOTORCYCLE";
  ownerName: string;
  ownerDocument: string;
  ownerPhone: string;
  ownerEmail: string | null;
  spotCode: string | null;
  startsAt: string;
  endsAt: string;
  monthlyFee: number;
  status: "ACTIVE" | "EXPIRED" | "SUSPENDED";
  notes: string | null;
}

interface Props {
  user: ClientUser;
  onToast: (type: "success" | "error" | "info", text: string) => void;
}

export function SubscriptionsTab({ user, onToast }: Props) {
  const canManage = user.permissions.includes("subscriptions:manage");
  const canDelete = user.permissions.includes("subscriptions:delete");

  const [subs, setSubs] = useState<SubscriptionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [plate, setPlate] = useState("");
  const [vehicleType, setVehicleType] = useState<"CAR" | "MOTORCYCLE">("CAR");
  const [ownerName, setOwnerName] = useState("");
  const [ownerDocument, setOwnerDocument] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [monthlyFee, setMonthlyFee] = useState("210000");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/subscriptions", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setSubs(d.subscriptions ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + 30 * 24 * 60 * 60 * 1000);
    const res = await fetch("/api/subscriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plate,
        vehicleType,
        ownerName,
        ownerDocument,
        ownerPhone,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        monthlyFee: Math.max(0, Math.round(Number(monthlyFee) || 0)),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      onToast("error", d.error || "No se pudo crear la mensualidad.");
      return;
    }
    onToast("success", `Mensualidad activa creada para ${d.subscription.plate}.`);
    setPlate("");
    setOwnerName("");
    setOwnerDocument("");
    setOwnerPhone("");
    setShowForm(false);
    await load();
  }

  async function toggleStatus(sub: SubscriptionRow) {
    const nextStatus = sub.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    const res = await fetch(`/api/subscriptions/${sub.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      onToast("info", `Mensualidad ${sub.plate} actualizada a ${nextStatus}.`);
      await load();
    }
  }

  async function handleDelete(sub: SubscriptionRow) {
    const res = await fetch(`/api/subscriptions/${sub.id}`, { method: "DELETE" });
    if (res.ok) {
      onToast("info", `Mensualidad ${sub.plate} eliminada.`);
      await load();
    } else {
      const d = await res.json().catch(() => ({}));
      onToast("error", d.error || "No se pudo eliminar.");
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">Mensualidades / Abonados</h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            Vehículos con tarifa mensual vigente (exención automática al registrar salida).
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="h-10 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Nuevo Abonado
          </button>
        )}
      </div>

      {showForm && canManage && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl surface-card p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5"
        >
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Tipo Vehículo</label>
            <select
              value={vehicleType}
              onChange={(e) => {
                const v = e.target.value as "CAR" | "MOTORCYCLE";
                setVehicleType(v);
                setMonthlyFee(v === "CAR" ? "210000" : "95000");
              }}
              className="w-full h-11 px-3 rounded-xl surface-elevated text-sm"
            >
              <option value="CAR">Carro</option>
              <option value="MOTORCYCLE">Moto</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Placa</label>
            <input
              required
              value={plate}
              onChange={(e) => setPlate(e.target.value.toUpperCase())}
              placeholder={vehicleType === "CAR" ? "ABC123" : "ABC12D"}
              className="w-full h-11 px-3 rounded-xl surface-elevated font-mono uppercase font-bold"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">
              Valor Mensual (COP)
            </label>
            <input
              type="number"
              required
              min={0}
              value={monthlyFee}
              onChange={(e) => setMonthlyFee(e.target.value)}
              className="w-full h-11 px-3 rounded-xl surface-elevated font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Propietario</label>
            <input
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="Nombre completo"
              className="w-full h-11 px-3 rounded-xl surface-elevated text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Documento / CC</label>
            <input
              required
              value={ownerDocument}
              onChange={(e) => setOwnerDocument(e.target.value)}
              placeholder="1019000000"
              className="w-full h-11 px-3 rounded-xl surface-elevated text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Teléfono</label>
            <input
              required
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              placeholder="3105550000"
              className="w-full h-11 px-3 rounded-xl surface-elevated text-sm font-mono"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="h-10 px-4 rounded-xl surface-elevated text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="h-10 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
            >
              Registrar Mensualidad (30 días)
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {loading ? (
          <div className="p-6 text-sm text-[var(--text-muted)]">Cargando abonados...</div>
        ) : (
          subs.map((sub) => (
            <div key={sub.id} className="rounded-2xl surface-card p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`px-2.5 py-1 rounded-lg font-mono font-extrabold text-sm ${
                      sub.vehicleType === "CAR" ? "plate-car" : "plate-moto"
                    }`}
                  >
                    {sub.plate}
                  </span>
                  <div>
                    <div className="font-bold text-sm">{sub.ownerName}</div>
                    <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5">
                      {sub.vehicleType === "CAR" ? (
                        <Car className="w-3.5 h-3.5 text-sky-400" />
                      ) : (
                        <Bike className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      CC {sub.ownerDocument} · {sub.ownerPhone}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                    sub.status === "ACTIVE"
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "bg-rose-500/15 text-rose-400"
                  }`}
                >
                  {sub.status === "ACTIVE" ? "Activa" : "Suspendida"}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs pt-2 border-t border-[var(--border)]">
                <span className="text-[var(--text-muted)]">
                  Vence: {new Date(sub.endsAt).toLocaleDateString("es-CO")}
                  {sub.spotCode ? ` · Celda ${sub.spotCode}` : ""}
                </span>
                <span className="font-mono font-bold text-emerald-400">
                  {formatCOP(sub.monthlyFee)}/mes
                </span>
              </div>

              {(canManage || canDelete) && (
                <div className="flex justify-end gap-2 pt-1">
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => toggleStatus(sub)}
                      className="h-8 px-3 rounded-lg surface-elevated text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      {sub.status === "ACTIVE" ? (
                        <>
                          <PauseCircle className="w-3.5 h-3.5 text-amber-400" /> Suspender
                        </>
                      ) : (
                        <>
                          <PlayCircle className="w-3.5 h-3.5 text-emerald-400" /> Activar
                        </>
                      )}
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDelete(sub)}
                      className="h-8 px-3 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/30 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Eliminar
                    </button>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
