"use client";

import { useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ArrowLeftRight,
  Map as MapIcon,
  Wallet,
  CreditCard,
  Tags,
  BarChart3,
  Users,
  ShieldAlert,
  Settings,
  LogOut,
  Sun,
  Moon,
  Menu,
  X,
  Car,
  Bike,
  CheckCircle2,
  AlertCircle,
  Info,
  KeyRound,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import type { Permission } from "@/lib/rbac";
import type { ClientUser, TabId, ToastMessage } from "./types";
import { PwaInstallButton } from "./PwaRegister";
import { OverviewTab } from "./OverviewTab";
import { OperationsTab } from "./OperationsTab";
import { SpotsMapTab } from "./SpotsMapTab";
import { ShiftsTab } from "./ShiftsTab";
import { SubscriptionsTab } from "./SubscriptionsTab";
import { TariffsTab } from "./TariffsTab";
import { ReportsTab } from "./ReportsTab";
import { AuditTab, ConfigTab, UsersTab } from "./AdminPanelTab";

interface NavItem {
  id: TabId;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
  permission: Permission;
  primaryMobile?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: "overview",
    label: "Panel Principal",
    shortLabel: "Inicio",
    icon: LayoutDashboard,
    permission: "dashboard:view",
    primaryMobile: true,
  },
  {
    id: "operations",
    label: "Ingreso / Salida",
    shortLabel: "Operar",
    icon: ArrowLeftRight,
    permission: "sessions:read",
    primaryMobile: true,
  },
  {
    id: "spots",
    label: "Mapa de Celdas",
    shortLabel: "Mapa",
    icon: MapIcon,
    permission: "spots:read",
    primaryMobile: true,
  },
  {
    id: "shifts",
    label: "Caja y Turnos",
    shortLabel: "Caja",
    icon: Wallet,
    permission: "shifts:own",
    primaryMobile: true,
  },
  {
    id: "subscriptions",
    label: "Mensualidades",
    shortLabel: "Abonados",
    icon: CreditCard,
    permission: "subscriptions:read",
  },
  {
    id: "tariffs",
    label: "Tarifas Mixtas",
    shortLabel: "Tarifas",
    icon: Tags,
    permission: "tariffs:read",
  },
  {
    id: "reports",
    label: "Reportes",
    shortLabel: "Reportes",
    icon: BarChart3,
    permission: "reports:view",
  },
  {
    id: "users",
    label: "Usuarios y Roles",
    shortLabel: "Usuarios",
    icon: Users,
    permission: "users:read",
  },
  {
    id: "audit",
    label: "Auditoría OWASP",
    shortLabel: "Auditoría",
    icon: ShieldAlert,
    permission: "audit:read",
  },
  {
    id: "config",
    label: "Configuración",
    shortLabel: "Ajustes",
    icon: Settings,
    permission: "config:manage",
  },
];

const ROLE_BADGE_STYLE = {
  ADMIN: "bg-emerald-500/15 text-emerald-400 border-emerald-500/35",
  SUPERVISOR: "bg-sky-500/15 text-sky-400 border-sky-500/35",
  OPERADOR: "bg-amber-500/15 text-amber-400 border-amber-500/35",
};

export function ParkingAppShell({ user }: { user: ClientUser }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [lightMode, setLightMode] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [loggingOut, setLoggingOut] = useState(false);
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);

  const allowedNav = NAV_ITEMS.filter((item) =>
    user.permissions.includes(item.permission)
  );
  const mobileBottomNav = allowedNav.filter((item) => item.primaryMobile);

  useEffect(() => {
    document.documentElement.classList.toggle("light-theme", lightMode);
  }, [lightMode]);

  const pushToast = useCallback((type: ToastMessage["type"], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  async function handleSignOut() {
    setLoggingOut(true);
    try {
      await authClient.signOut();
      router.replace("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  async function handleRotatePassword(e: React.FormEvent) {
    e.preventDefault();
    setSavingPwd(true);
    try {
      const res = await fetch("/api/me/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const d = await res.json();
      if (!res.ok) {
        pushToast("error", d.error || "No se pudo actualizar la contraseña.");
        return;
      }
      pushToast("success", "Contraseña actualizada. Redirigiendo a inicio de sesión...");
      setPwdModalOpen(false);
      setCurrentPassword("");
      setNewPassword("");
      setTimeout(() => {
        router.replace("/login");
        router.refresh();
      }, 1200);
    } finally {
      setSavingPwd(false);
    }
  }

  function selectTab(id: TabId) {
    setActiveTab(id);
    setMobileMenuOpen(false);
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Desktop Sidebar (>= 1024px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 surface-card border-r border-[var(--border)] z-30">
        <div className="p-5 border-b border-[var(--border)] flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-sky-500 to-amber-500 flex items-center justify-center text-slate-950 shrink-0 shadow-md">
            <div className="flex items-center -space-x-1">
              <Car className="w-4 h-4 stroke-[2.5]" />
              <Bike className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-base tracking-tight leading-tight">
              ParkMix Pro
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">
              Carros y Motos
            </div>
          </div>
        </div>

        {/* User Role Card */}
        <div className="p-4 border-b border-[var(--border)]">
          <div className="rounded-xl surface-elevated p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${ROLE_BADGE_STYLE[user.role]}`}
              >
                {user.roleLabel}
              </span>
              <button
                type="button"
                onClick={() => setLightMode((v) => !v)}
                aria-label="Cambiar tema claro/oscuro"
                className="p-1 rounded-lg hover:bg-slate-700/40 text-[var(--text-muted)] cursor-pointer"
              >
                {lightMode ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              </button>
            </div>
            <div className="text-xs font-semibold truncate">{user.name}</div>
            <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
              {user.email}
            </div>
          </div>
        </div>

        {/* Nav Links */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {allowedNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`w-full h-10 px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition cursor-pointer ${
                  active
                    ? "bg-sky-500/15 text-sky-400 border border-sky-500/30 font-semibold"
                    : "text-[var(--text-muted)] hover:bg-slate-800/40 hover:text-[var(--text)]"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border)] space-y-2">
          <div className="flex justify-center">
            <PwaInstallButton />
          </div>
          <button
            type="button"
            onClick={() => setPwdModalOpen(true)}
            className="w-full h-9 px-3 rounded-xl surface-elevated hover:border-sky-500/40 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-sky-400" />
            Cambiar Contraseña
          </button>
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleSignOut}
            className="w-full h-10 px-3 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            {loggingOut ? "Saliendo..." : "Cerrar Sesión"}
          </button>
        </div>
      </aside>

      {/* Mobile & Tablet Top Bar (< 1024px) */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 surface-card border-b border-[var(--border)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-sky-500 to-amber-500 flex items-center justify-center text-slate-950 shrink-0">
            <Car className="w-4 h-4 stroke-[2.5]" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm leading-tight truncate">ParkMix Pro</div>
            <div className="text-[10px] text-[var(--text-muted)] truncate">{user.name}</div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${ROLE_BADGE_STYLE[user.role]}`}
          >
            {user.roleLabel}
          </span>
          <button
            type="button"
            onClick={() => setLightMode((v) => !v)}
            aria-label="Alternar modo claro/oscuro"
            className="h-9 w-9 rounded-xl surface-elevated flex items-center justify-center cursor-pointer"
          >
            {lightMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Abrir menú completo"
            className="h-9 w-9 rounded-xl surface-elevated flex items-center justify-center cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Mobile & Tablet Slide-Over Drawer ("Más" / Full RBAC Menu) */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end">
          <div className="w-72 max-w-[85vw] h-full surface-card p-5 flex flex-col justify-between shadow-2xl">
            <div className="space-y-4 overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="font-bold text-base">Menú ({user.roleLabel})</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-1">
                {allowedNav.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`w-full h-11 px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium cursor-pointer ${
                        active
                          ? "bg-sky-500/15 text-sky-400 border border-sky-500/30 font-semibold"
                          : "text-[var(--text-muted)] hover:bg-slate-800/40"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-center">
                <PwaInstallButton />
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setPwdModalOpen(true);
                }}
                className="w-full h-10 rounded-xl surface-elevated font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-sky-400" /> Cambiar Contraseña
              </button>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleSignOut}
                className="w-full h-11 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/30 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" /> Cerrar Sesión
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Workspace */}
      <main className="flex-1 lg:pl-64 pb-20 lg:pb-8">
        <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
          {activeTab === "overview" && <OverviewTab user={user} onNavigate={selectTab} />}
          {activeTab === "operations" && <OperationsTab user={user} onToast={pushToast} />}
          {activeTab === "spots" && <SpotsMapTab user={user} onToast={pushToast} />}
          {activeTab === "shifts" && <ShiftsTab user={user} onToast={pushToast} />}
          {activeTab === "subscriptions" && (
            <SubscriptionsTab user={user} onToast={pushToast} />
          )}
          {activeTab === "tariffs" && <TariffsTab user={user} onToast={pushToast} />}
          {activeTab === "reports" && user.permissions.includes("reports:view") && (
            <ReportsTab />
          )}
          {activeTab === "users" && user.permissions.includes("users:read") && (
            <UsersTab user={user} onToast={pushToast} />
          )}
          {activeTab === "audit" && user.permissions.includes("audit:read") && <AuditTab />}
          {activeTab === "config" && user.permissions.includes("config:manage") && (
            <ConfigTab onToast={pushToast} />
          )}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (< 1024px) */}
      <nav
        aria-label="Navegación móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 surface-card border-t border-[var(--border)] grid grid-cols-5 px-1"
      >
        {mobileBottomNav.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition cursor-pointer ${
                active ? "text-sky-400" : "text-[var(--text-muted)]"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-1 text-[10px] font-semibold text-[var(--text-muted)] cursor-pointer"
        >
          <Menu className="w-5 h-5" />
          <span>Más</span>
        </button>
      </nav>

      {/* Self-service Password Rotation Modal (OWASP A07) */}
      {pwdModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleRotatePassword}
            className="w-full max-w-md rounded-2xl surface-card p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-sky-400" />
                Rotar Mi Contraseña
              </h3>
              <button
                type="button"
                onClick={() => setPwdModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Por seguridad OWASP A07, la nueva contraseña requiere mínimo 10 caracteres con mayúscula, minúscula, número y símbolo. Todas las sesiones activas serán cerradas.
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">
                  Contraseña actual
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl surface-elevated text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">
                  Nueva contraseña segura
                </label>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Ej: NuevaClave#2026!"
                  className="w-full h-11 px-3 rounded-xl surface-elevated text-sm"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPwdModalOpen(false)}
                className="flex-1 h-10 rounded-xl surface-elevated text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingPwd}
                className="flex-1 h-10 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {savingPwd ? "Actualizando..." : "Guardar Contraseña"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Toast Stack */}
      <div className="fixed top-16 lg:top-5 right-4 z-50 space-y-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto rounded-xl border p-3.5 shadow-xl text-xs font-medium flex items-center gap-2.5 backdrop-blur-md ${
              t.type === "success"
                ? "bg-emerald-950/90 border-emerald-500/40 text-emerald-200"
                : t.type === "error"
                ? "bg-rose-950/90 border-rose-500/40 text-rose-200"
                : "bg-slate-900/95 border-sky-500/40 text-sky-200"
            }`}
          >
            {t.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : t.type === "error" ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-sky-400 shrink-0" />
            )}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
