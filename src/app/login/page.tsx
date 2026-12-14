"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import {
  Car,
  Bike,
  ShieldCheck,
  Lock,
  Mail,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  KeyRound,
  Smartphone,
  Tablet,
  Monitor,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { safeRedirectPath } from "@/lib/security";

const IS_DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

const DEMO_ACCOUNTS = IS_DEMO_MODE
  ? [
      {
        role: "ADMIN",
        title: "Administrador",
        badge: "Control Total",
        email: "admin@parkmix.co",
        color: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
        summary: "Usuarios, roles, tarifas, celdas, reportes, auditoría y configuración",
      },
      {
        role: "SUPERVISOR",
        title: "Supervisor",
        badge: "Auditoría & Caja",
        email: "supervisor@parkmix.co",
        color: "border-sky-500/40 bg-sky-500/10 text-sky-300",
        summary: "Reportes, turnos de todos, mensualidades, descuentos y anulaciones",
      },
      {
        role: "OPERADOR",
        title: "Operador",
        badge: "Caseta / Puerta",
        email: "operador@parkmix.co",
        color: "border-amber-500/40 bg-amber-500/10 text-amber-300",
        summary: "Ingresos y salidas de carros/motos, cobros, mapa y su turno de caja",
      },
    ]
  : [];

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeRedirectPath(searchParams.get("next"), "/dashboard");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await authClient.signIn.email({
        email: email.trim().toLowerCase(),
        password,
      });

      if (res.error) {
        setError("Credenciales inválidas o cuenta inactiva. Verifique sus datos.");
        setLoading(false);
        return;
      }

      router.replace(nextPath);
      router.refresh();
    } catch {
      setError("No se pudo iniciar sesión. Intente nuevamente.");
      setLoading(false);
    }
  }

  function fillAccount(acc: (typeof DEMO_ACCOUNTS)[number]) {
    setEmail(acc.email);
    setPassword("");
    setError(null);
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#080c14] text-slate-100">
      {/* Brand / Architecture highlight panel */}
      <div className="relative lg:w-1/2 p-6 sm:p-10 lg:p-14 flex flex-col justify-between bg-gradient-to-br from-[#0d1628] via-[#0a1220] to-[#080c14] border-b lg:border-b-0 lg:border-r border-slate-800/80 overflow-hidden">
        <div
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-sky-500/10 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-amber-500/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10">
          <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-slate-900/90 border border-slate-700/80 text-xs font-medium text-sky-300 mb-6">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Neon Postgres · RBAC 3 Roles · OWASP Top 10</span>
          </div>

          <div className="flex items-center gap-3 mb-4">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-sky-500 to-amber-500 flex items-center justify-center shadow-lg shadow-sky-500/20">
              <div className="flex items-center -space-x-1 text-slate-950">
                <Car className="w-5 h-5 stroke-[2.5]" />
                <Bike className="w-5 h-5 stroke-[2.5]" />
              </div>
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                ParkMix Pro
              </h1>
              <p className="text-sm text-slate-400">
                Sistema de Parqueadero Mixto · Carros y Motos
              </p>
            </div>
          </div>

          <p className="text-slate-300 text-sm sm:text-base max-w-lg leading-relaxed mt-4">
            Control integral en tiempo real de ingresos, salidas, celdas exclusivas y mixtas,
            custodia de cascos para motos, tarifas diferenciadas, mensualidades y cuadre de caja.
          </p>

          <div className="grid grid-cols-3 gap-3 mt-6 max-w-lg">
            <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-3">
              <Car className="w-5 h-5 text-sky-400 mb-1.5" />
              <div className="text-xs font-semibold text-white">Carros</div>
              <div className="text-[11px] text-slate-400">Zona A + Mixta</div>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
              <Bike className="w-5 h-5 text-amber-400 mb-1.5" />
              <div className="text-xs font-semibold text-white">Motos</div>
              <div className="text-[11px] text-slate-400">Zona B + Cascos</div>
            </div>
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
              <ShieldCheck className="w-5 h-5 text-emerald-400 mb-1.5" />
              <div className="text-xs font-semibold text-white">3 Roles</div>
              <div className="text-[11px] text-slate-400">Admin · Sup · Oper</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 mt-8 pt-6 border-t border-slate-800/80 flex flex-wrap items-center gap-4 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Smartphone className="w-4 h-4 text-sky-400" /> Celular
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Tablet className="w-4 h-4 text-amber-400" /> Tablet
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Monitor className="w-4 h-4 text-emerald-400" /> Computador
          </span>
          <span className="ml-auto text-slate-500">v1.0 · Desplegado en Vercel</span>
        </div>
      </div>

      {/* Login Form Panel */}
      <div className="flex-1 flex items-center justify-center p-5 sm:p-8 lg:p-12">
        <div className="w-full max-w-md space-y-6">
          <div className="rounded-2xl border border-slate-800 bg-[#111827] p-6 sm:p-8 shadow-2xl">
            <div className="mb-6">
              <h2 className="text-xl font-bold text-white">Iniciar Sesión</h2>
              <p className="text-sm text-slate-400 mt-1">
                Ingrese con su cuenta autorizada de parqueadero.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-sm text-rose-200"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
                >
                  Correo electrónico
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="usuario@parkmix.co"
                    className="w-full h-12 pl-10 pr-4 rounded-xl bg-slate-900/90 border border-slate-700 text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/60 focus:border-sky-500"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
                >
                  Contraseña
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full h-12 pl-10 pr-12 rounded-xl bg-slate-900/90 border border-slate-700 text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/60 focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label="Mostrar u ocultar contraseña"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-semibold text-sm shadow-lg shadow-sky-500/20 transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Verificando credenciales...
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    Ingresar al Sistema
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Secure Demo Selector: only rendered if NEXT_PUBLIC_DEMO_MODE=true (never embeds passwords in JS bundle) */}
          {IS_DEMO_MODE ? (
            <div className="rounded-2xl border border-slate-800/90 bg-[#0d1424] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Roles RBAC (Entorno Demo)
                </span>
                <span className="text-[11px] text-slate-500">Toque para llenar correo</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.role}
                    type="button"
                    onClick={() => fillAccount(acc)}
                    className="text-left p-3 rounded-xl border border-slate-800 hover:border-slate-600 bg-slate-900/60 hover:bg-slate-800/70 transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-white">{acc.title}</span>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full border font-medium ${acc.color}`}
                      >
                        {acc.badge}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">{acc.summary}</div>
                    <div className="text-[11px] font-mono text-slate-500 mt-1">{acc.email}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-800/90 bg-[#0d1424] p-4 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-400 leading-relaxed">
                <strong className="text-slate-200 block mb-0.5">
                  Acceso restringido a personal autorizado
                </strong>
                Las cuentas de Administrador, Supervisor y Operador son administradas
                internamente. Las sesiones se protegen con cifrado scrypt, cookies HttpOnly y
                auditoría OWASP Top 10.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#080c14] flex items-center justify-center text-slate-400">
          Cargando ParkMix Pro...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
