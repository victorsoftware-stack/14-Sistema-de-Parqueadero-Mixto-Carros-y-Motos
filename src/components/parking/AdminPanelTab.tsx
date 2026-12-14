"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Users,
  ShieldAlert,
  Settings,
  Plus,
  CheckCircle2,
  XCircle,
  Save,
  ShieldCheck,
} from "lucide-react";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, ROLES, type Role } from "@/lib/rbac";
import type { ClientUser, ParkingConfigData } from "./types";

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  documentId: string | null;
  phone: string | null;
  createdAt: string;
}

interface AuditRow {
  id: string;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  status: "SUCCESS" | "DENIED" | "FAILURE";
  ipAddress: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export function UsersTab({
  user,
  onToast,
}: {
  user: ClientUser;
  onToast: (type: "success" | "error" | "info", text: string) => void;
}) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("OPERADOR");
  const [documentId, setDocumentId] = useState("");
  const [phone, setPhone] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/users", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setUsers(d.users ?? []);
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
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password, role, documentId, phone }),
    });
    const d = await res.json();
    if (!res.ok) {
      onToast("error", d.error || "No se pudo crear el usuario.");
      return;
    }
    onToast("success", `Usuario ${d.user.email} creado con rol ${ROLE_LABELS[d.user.role as Role]}.`);
    setName("");
    setEmail("");
    setPassword("");
    setDocumentId("");
    setPhone("");
    setShowCreate(false);
    await load();
  }

  async function updateUser(id: string, patch: { role?: Role; isActive?: boolean }) {
    const res = await fetch(`/api/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const d = await res.json();
    if (!res.ok) {
      onToast("error", d.error || "No se pudo actualizar.");
      return;
    }
    onToast("success", "Permisos / estado de usuario actualizados.");
    await load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
            <Users className="w-6 h-6 text-emerald-400" />
            Usuarios y Roles (RBAC 3 Niveles)
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            Gestión exclusiva del Administrador. Al cambiar un rol o desactivar una cuenta, sus sesiones se revocan inmediatamente.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="h-10 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Nuevo Usuario
        </button>
      </div>

      {/* 3-Role Reference Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {ROLES.map((r) => (
          <div key={r} className="rounded-2xl surface-card p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm">{ROLE_LABELS[r]}</span>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded-full surface-elevated text-sky-400">
                {r}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              {ROLE_DESCRIPTIONS[r]}
            </p>
          </div>
        ))}
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl surface-card p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5"
        >
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Nombre completo</label>
            <input
              required
              minLength={3}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-xl surface-elevated text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Correo</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full h-10 px-3 rounded-xl surface-elevated text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">
              Contraseña segura (mín. 10, Mayús/Minús/Núm/Símbolo)
            </label>
            <input
              type="password"
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Ej: ParkMix#2026!"
              className="w-full h-10 px-3 rounded-xl surface-elevated text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Rol RBAC</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="w-full h-10 px-3 rounded-xl surface-elevated text-sm"
            >
              <option value="OPERADOR">Operador (Caseta)</option>
              <option value="SUPERVISOR">Supervisor (Auditoría y Caja)</option>
              <option value="ADMIN">Administrador (Control Total)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Documento</label>
            <input
              value={documentId}
              onChange={(e) => setDocumentId(e.target.value)}
              className="w-full h-10 px-3 rounded-xl surface-elevated text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Teléfono</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full h-10 px-3 rounded-xl surface-elevated text-sm font-mono"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="h-10 px-4 rounded-xl surface-elevated text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="h-10 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              Crear Cuenta
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl surface-card overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-[var(--text-muted)]">Cargando usuarios...</div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {users.map((u) => {
              const isSelf = u.id === user.id;
              return (
                <div
                  key={u.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm">{u.name}</span>
                      {isSelf && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400">
                          Tú
                        </span>
                      )}
                      {u.isActive ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Activo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-rose-400">
                          <XCircle className="w-3.5 h-3.5" /> Inactivo
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-mono text-[var(--text-muted)]">
                      {u.email}
                      {u.documentId ? ` · CC ${u.documentId}` : ""}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      disabled={isSelf}
                      value={u.role}
                      onChange={(e) => updateUser(u.id, { role: e.target.value as Role })}
                      className="h-9 px-3 rounded-lg surface-elevated text-xs font-semibold disabled:opacity-60"
                    >
                      <option value="ADMIN">Administrador</option>
                      <option value="SUPERVISOR">Supervisor</option>
                      <option value="OPERADOR">Operador</option>
                    </select>
                    <button
                      type="button"
                      disabled={isSelf}
                      onClick={() => updateUser(u.id, { isActive: !u.isActive })}
                      className="h-9 px-3 rounded-lg surface-elevated text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      {u.isActive ? "Desactivar" : "Reactivar"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function AuditTab() {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [filter, setFilter] = useState<"ALL" | "SUCCESS" | "DENIED" | "FAILURE">("ALL");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = filter === "ALL" ? "" : `?status=${filter}`;
      const res = await fetch(`/api/audit${q}`, { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setLogs(d.logs ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-sky-400" />
            Auditoría y Monitoreo (OWASP A09)
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            Registro inmutable de operaciones críticas, cambios de tarifas/roles y accesos denegados (RBAC/IDOR/CSRF).
          </p>
        </div>
        <div className="flex gap-1.5">
          {(["ALL", "SUCCESS", "DENIED", "FAILURE"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`h-9 px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                filter === s ? "bg-sky-500 text-slate-950" : "surface-card text-[var(--text-muted)]"
              }`}
            >
              {s === "ALL" ? "Todos" : s}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl surface-card overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-[var(--text-muted)]">Cargando auditoría...</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--text-muted)]">
            No hay eventos registrados para este filtro.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)] max-h-[650px] overflow-y-auto">
            {logs.map((log) => (
              <div key={log.id} className="p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        log.status === "SUCCESS"
                          ? "bg-emerald-500/15 text-emerald-400"
                          : log.status === "DENIED"
                          ? "bg-rose-500/20 text-rose-400"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {log.status}
                    </span>
                    <span className="font-mono text-xs font-bold">{log.action}</span>
                    <span className="text-xs text-[var(--text-muted)]">({log.resourceType})</span>
                  </div>
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">
                    {new Date(log.createdAt).toLocaleString("es-CO")}
                  </span>
                </div>
                <div className="text-xs text-[var(--text-muted)] flex flex-wrap gap-x-4 gap-y-1">
                  <span>
                    Actor: <strong className="text-slate-300">{log.actorEmail ?? "Sistema"}</strong>{" "}
                    {log.actorRole ? `[${log.actorRole}]` : ""}
                  </span>
                  {log.ipAddress && <span className="font-mono">IP: {log.ipAddress}</span>}
                </div>
                {log.metadata && Object.keys(log.metadata).length > 0 && (
                  <pre className="text-[11px] font-mono surface-elevated p-2 rounded-lg overflow-x-auto text-slate-300">
                    {JSON.stringify(log.metadata)}
                  </pre>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfigTab({
  onToast,
}: {
  onToast: (type: "success" | "error" | "info", text: string) => void;
}) {
  const [config, setConfig] = useState<ParkingConfigData | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/config", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setConfig(d.config ?? null));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    try {
      const res = await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parkingName: config.parkingName,
          nit: config.nit,
          address: config.address,
          phone: config.phone,
          graceMinutes: Number(config.graceMinutes),
          receiptFooter: config.receiptFooter,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        onToast("error", d.error || "No se pudo guardar la configuración.");
        return;
      }
      setConfig(d.config);
      onToast("success", "Configuración global del parqueadero guardada.");
    } finally {
      setSaving(false);
    }
  }

  if (!config) {
    return <div className="p-6 text-sm text-[var(--text-muted)]">Cargando configuración...</div>;
  }

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
          <Settings className="w-6 h-6 text-sky-400" />
          Configuración del Parqueadero
        </h1>
        <p className="text-xs sm:text-sm text-[var(--text-muted)]">
          Datos legales para comprobantes térmicos de carros y motos y políticas generales.
        </p>
      </div>

      <form onSubmit={handleSave} className="rounded-2xl surface-card p-5 space-y-4">
        <div>
          <label className="block text-xs text-[var(--text-muted)] mb-1">
            Nombre Comercial del Parqueadero
          </label>
          <input
            required
            value={config.parkingName}
            onChange={(e) => setConfig({ ...config, parkingName: e.target.value })}
            className="w-full h-11 px-3 rounded-xl surface-elevated text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">NIT / Identificación</label>
            <input
              required
              value={config.nit}
              onChange={(e) => setConfig({ ...config, nit: e.target.value })}
              className="w-full h-11 px-3 rounded-xl surface-elevated font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Teléfono</label>
            <input
              required
              value={config.phone}
              onChange={(e) => setConfig({ ...config, phone: e.target.value })}
              className="w-full h-11 px-3 rounded-xl surface-elevated font-mono text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs text-[var(--text-muted)] mb-1">Dirección</label>
            <input
              required
              value={config.address}
              onChange={(e) => setConfig({ ...config, address: e.target.value })}
              className="w-full h-11 px-3 rounded-xl surface-elevated text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Minutos de Gracia</label>
            <input
              type="number"
              min={0}
              max={120}
              required
              value={config.graceMinutes}
              onChange={(e) => setConfig({ ...config, graceMinutes: Number(e.target.value) })}
              className="w-full h-11 px-3 rounded-xl surface-elevated font-mono text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-muted)] mb-1">
            Pie de Recibo Térmico
          </label>
          <textarea
            rows={3}
            required
            value={config.receiptFooter}
            onChange={(e) => setConfig({ ...config, receiptFooter: e.target.value })}
            className="w-full p-3 rounded-xl surface-elevated text-sm"
          />
        </div>

        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs text-emerald-300 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          Base de datos Neon Serverless Postgres conectada · Controles OWASP Top 10 activos.
        </div>

        <button
          type="submit"
          disabled={saving}
          className="h-11 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? "Guardando..." : "Guardar Configuración"}
        </button>
      </form>
    </div>
  );
}
