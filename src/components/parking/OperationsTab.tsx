"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Car,
  Bike,
  Search,
  LogIn,
  LogOut,
  HardHat,
  Printer,
  Ban,
  CheckCircle2,
  X,
  Clock,
  Banknote,
  CreditCard,
  QrCode,
  Gift,
  Loader2,
  Camera,
  Image as ImageIcon,
  ScanLine,
} from "lucide-react";
import {
  formatCOP,
  formatDuration,
  PAYMENT_LABELS,
  type PaymentMethod,
} from "@/lib/parking-domain";
import type { ClientUser, ParkingConfigData, SessionItem, SpotItem } from "./types";
import { QrScannerModal } from "./QrScannerModal";
import { ThermalReceiptQr } from "./ThermalReceiptQr";

interface Props {
  user: ClientUser;
  onToast: (type: "success" | "error" | "info", text: string) => void;
}

export function OperationsTab({ user, onToast }: Props) {
  const canDiscount = user.permissions.includes("sessions:discount");
  const canVoid = user.permissions.includes("sessions:void");

  // Entry form state
  const [vehicleType, setVehicleType] = useState<"CAR" | "MOTORCYCLE">("CAR");
  const [plate, setPlate] = useState("");
  const [vehicleBrand, setVehicleBrand] = useState("");
  const [vehicleColor, setVehicleColor] = useState("");
  const [helmetCount, setHelmetCount] = useState(0);
  const [spotId, setSpotId] = useState("");
  const [notes, setNotes] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [submittingEntry, setSubmittingEntry] = useState(false);

  // QR Scanner & Photo Lightbox state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [photoModalSession, setPhotoModalSession] = useState<SessionItem | null>(null);

  // List & filter state
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [spots, setSpots] = useState<SpotItem[]>([]);
  const [config, setConfig] = useState<ParkingConfigData | null>(null);
  const [statusFilter, setStatusFilter] = useState<"ACTIVE" | "COMPLETED" | "VOIDED">("ACTIVE");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "CAR" | "MOTORCYCLE">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingList, setLoadingList] = useState(true);

  // Mobile toggle between Entry vs List
  const [mobilePane, setMobilePane] = useState<"entry" | "list">("entry");

  // Exit modal state
  const [exitTarget, setExitTarget] = useState<SessionItem | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [amountReceived, setAmountReceived] = useState("");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [discountReason, setDiscountReason] = useState("");
  const [processingExit, setProcessingExit] = useState(false);

  // Void modal state
  const [voidTarget, setVoidTarget] = useState<SessionItem | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [processingVoid, setProcessingVoid] = useState(false);

  // Receipt modal state
  const [receiptData, setReceiptData] = useState<{
    session: SessionItem;
    mode: "ENTRY" | "EXIT";
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = new URLSearchParams({ status: statusFilter });
      if (typeFilter !== "ALL") params.set("vehicleType", typeFilter);
      if (searchQuery.trim()) params.set("q", searchQuery.trim());

      const [sessRes, spotsRes, cfgRes] = await Promise.all([
        fetch(`/api/sessions?${params.toString()}`, { cache: "no-store" }),
        fetch("/api/spots", { cache: "no-store" }),
        fetch("/api/config", { cache: "no-store" }),
      ]);

      if (sessRes.ok) {
        const d = await sessRes.json();
        setSessions(d.sessions ?? []);
      }
      if (spotsRes.ok) {
        const d = await spotsRes.json();
        setSpots(d.spots ?? []);
      }
      if (cfgRes.ok) {
        const d = await cfgRes.json();
        setConfig(d.config ?? null);
      }
    } finally {
      setLoadingList(false);
    }
  }, [statusFilter, typeFilter, searchQuery]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const compatibleAvailableSpots = spots.filter(
    (s) =>
      s.status === "AVAILABLE" &&
      (s.allowedVehicleType === vehicleType || s.allowedVehicleType === "MIXED")
  );

  function handlePhotoSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    if (!file) {
      setPhotoFile(null);
      setPhotoPreviewUrl(null);
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      onToast("error", "La fotografía supera el límite de 3 MB.");
      e.target.value = "";
      return;
    }
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
  }

  async function handleQrDetected(rawCode: string) {
    setScannerOpen(false);
    setStatusFilter("ACTIVE");
    setTypeFilter("ALL");
    setSearchQuery(rawCode);

    // Search immediately against active sessions on server
    const res = await fetch(
      `/api/sessions?status=ACTIVE&q=${encodeURIComponent(rawCode)}`,
      { cache: "no-store" }
    );
    if (res.ok) {
      const data = await res.json();
      const found: SessionItem | undefined = (data.sessions ?? []).find(
        (s: SessionItem) =>
          s.ticketCode.toUpperCase() === rawCode || s.plate.toUpperCase() === rawCode
      ) ?? data.sessions?.[0];

      if (found) {
        onToast("success", `QR detectado: ${found.plate} (${found.ticketCode})`);
        setMobilePane("list");
        openExitModal(found);
        return;
      }
    }
    onToast("error", `No se encontró un vehículo activo para el código ${rawCode}.`);
  }

  async function handleEntrySubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingEntry(true);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plate,
          vehicleType,
          vehicleBrand,
          vehicleColor,
          helmetCount: vehicleType === "MOTORCYCLE" ? helmetCount : 0,
          ...(spotId ? { spotId } : {}),
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast("error", data.error || "No se pudo registrar el ingreso.");
        return;
      }

      let uploadedPhotoPathname: string | null = null;
      if (photoFile && data.session?.id) {
        const fd = new FormData();
        fd.append("photo", photoFile);
        const photoRes = await fetch(`/api/sessions/${data.session.id}/photo`, {
          method: "POST",
          body: fd,
        });
        if (photoRes.ok) {
          const pData = await photoRes.json();
          uploadedPhotoPathname = pData.pathname ?? "uploaded";
        } else {
          const pErr = await photoRes.json().catch(() => ({}));
          onToast("info", pErr.error || "Ingreso creado, pero la foto no pudo subirse.");
        }
      }

      onToast(
        "success",
        `Ingreso registrado: ${data.session.plate} en celda ${data.session.spotCode}`
      );
      setPlate("");
      setVehicleBrand("");
      setVehicleColor("");
      setHelmetCount(0);
      setSpotId("");
      setNotes("");
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      setPhotoFile(null);
      setPhotoPreviewUrl(null);
      setReceiptData({
        session: {
          ...data.session,
          entryPhotoPathname: uploadedPhotoPathname,
          entryOperatorName: user.name,
          exitOperatorName: null,
          liveQuote: null,
        },
        mode: "ENTRY",
      });
      await loadData();
      setMobilePane("list");
    } finally {
      setSubmittingEntry(false);
    }
  }

  function openExitModal(sess: SessionItem) {
    setExitTarget(sess);
    const est = sess.liveQuote?.totalAmount ?? 0;
    setPaymentMethod(sess.subscriptionId ? "SUBSCRIPTION" : "CASH");
    setAmountReceived(String(est));
    setDiscountAmount("0");
    setDiscountReason("");
  }

  async function handleConfirmExit(e: React.FormEvent) {
    e.preventDefault();
    if (!exitTarget) return;
    setProcessingExit(true);
    try {
      const parsedDiscount = Math.max(0, Math.round(Number(discountAmount) || 0));
      const parsedReceived = Math.max(0, Math.round(Number(amountReceived) || 0));

      const res = await fetch(`/api/sessions/${exitTarget.id}/exit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentMethod,
          amountReceived: paymentMethod === "CASH" ? parsedReceived : undefined,
          discountAmount: canDiscount ? parsedDiscount : 0,
          discountReason: canDiscount ? discountReason : "",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast("error", data.error || "Error al liquidar la salida.");
        return;
      }

      onToast(
        "success",
        `Salida liquidada · ${data.session.plate} · Total ${formatCOP(data.session.totalAmount)}`
      );
      setReceiptData({
        session: {
          ...exitTarget,
          ...data.session,
          exitOperatorName: user.name,
        },
        mode: "EXIT",
      });
      setExitTarget(null);
      await loadData();
    } finally {
      setProcessingExit(false);
    }
  }

  async function handleConfirmVoid(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTarget) return;
    setProcessingVoid(true);
    try {
      const res = await fetch(`/api/sessions/${voidTarget.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidReason }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast("error", data.error || "No se pudo anular el tiquete.");
        return;
      }
      onToast("info", `Tiquete ${voidTarget.ticketCode} anulado y auditado.`);
      setVoidTarget(null);
      setVoidReason("");
      await loadData();
    } finally {
      setProcessingVoid(false);
    }
  }

  const estSubtotal = exitTarget?.liveQuote?.subtotal ?? 0;
  const parsedDisc = canDiscount ? Math.min(estSubtotal, Math.max(0, Number(discountAmount) || 0)) : 0;
  const estNetTotal =
    paymentMethod === "COURTESY" || exitTarget?.subscriptionId
      ? 0
      : Math.max(0, estSubtotal - parsedDisc);
  const estChange =
    paymentMethod === "CASH" ? Math.max(0, (Number(amountReceived) || 0) - estNetTotal) : 0;

  return (
    <div className="space-y-5">
      {/* Mobile Pane Switcher */}
      <div className="grid grid-cols-2 gap-2 lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane("entry")}
          className={`h-11 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
            mobilePane === "entry"
              ? "bg-sky-500 text-slate-950"
              : "surface-card text-[var(--text-muted)]"
          }`}
        >
          <LogIn className="w-4 h-4" /> Nuevo Ingreso
        </button>
        <button
          type="button"
          onClick={() => setMobilePane("list")}
          className={`h-11 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
            mobilePane === "list"
              ? "bg-emerald-500 text-slate-950"
              : "surface-card text-[var(--text-muted)]"
          }`}
        >
          <LogOut className="w-4 h-4" /> Salidas ({sessions.length})
        </button>
      </div>

      {/* Main Split Grid: Tablet/Desktop shows Entry Form + Active Vehicles side by side */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Entry Form Card */}
        <div
          className={`lg:col-span-5 xl:col-span-4 rounded-2xl surface-card p-5 space-y-4 ${
            mobilePane === "list" ? "hidden lg:block" : "block"
          }`}
        >
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <LogIn className="w-5 h-5 text-sky-400" />
              Registrar Ingreso
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Seleccione carro o moto; la celda compatible se asigna automáticamente.
            </p>
          </div>

          <form onSubmit={handleEntrySubmit} className="space-y-4">
            {/* Big Vehicle Type Toggle */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setVehicleType("CAR");
                  setSpotId("");
                  setHelmetCount(0);
                }}
                className={`h-16 rounded-xl border-2 font-bold flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                  vehicleType === "CAR"
                    ? "border-sky-400 bg-sky-500/20 text-sky-300 shadow-lg shadow-sky-500/15"
                    : "border-[var(--border)] surface-elevated text-[var(--text-muted)] hover:border-slate-500"
                }`}
              >
                <Car className="w-6 h-6" />
                <span className="text-xs">CARRO</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setVehicleType("MOTORCYCLE");
                  setSpotId("");
                }}
                className={`h-16 rounded-xl border-2 font-bold flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                  vehicleType === "MOTORCYCLE"
                    ? "border-amber-400 bg-amber-500/20 text-amber-300 shadow-lg shadow-amber-500/15"
                    : "border-[var(--border)] surface-elevated text-[var(--text-muted)] hover:border-slate-500"
                }`}
              >
                <Bike className="w-6 h-6" />
                <span className="text-xs">MOTO</span>
              </button>
            </div>

            {/* Plate Input */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Placa ({vehicleType === "CAR" ? "Ej: ABC123" : "Ej: ABC12D"})
              </label>
              <input
                type="text"
                required
                maxLength={8}
                value={plate}
                onChange={(e) => setPlate(e.target.value.toUpperCase())}
                placeholder={vehicleType === "CAR" ? "ABC123" : "ABC12D"}
                className="w-full h-14 px-4 rounded-xl surface-elevated font-mono text-2xl font-extrabold tracking-[0.2em] text-center uppercase focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Brand & Color */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Marca / Línea
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={vehicleBrand}
                  onChange={(e) => setVehicleBrand(e.target.value)}
                  placeholder={vehicleType === "CAR" ? "Mazda 3" : "Yamaha FZ"}
                  className="w-full h-11 px-3 rounded-xl surface-elevated text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Color
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={vehicleColor}
                  onChange={(e) => setVehicleColor(e.target.value)}
                  placeholder="Negro / Blanco"
                  className="w-full h-11 px-3 rounded-xl surface-elevated text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            {/* Motorcycle Helmet Counter */}
            {vehicleType === "MOTORCYCLE" && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-amber-300 mb-2">
                  <HardHat className="w-4 h-4" />
                  Custodia de Cascos (Motos)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[0, 1, 2].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setHelmetCount(n)}
                      className={`h-10 rounded-lg font-bold text-sm transition cursor-pointer ${
                        helmetCount === n
                          ? "bg-amber-500 text-slate-950"
                          : "surface-card text-[var(--text-muted)]"
                      }`}
                    >
                      {n === 0 ? "Sin casco" : `${n} casco${n > 1 ? "s" : ""}`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Spot Selector */}
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Celda ({compatibleAvailableSpots.length} compatibles disponibles)
              </label>
              <select
                value={spotId}
                onChange={(e) => setSpotId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl surface-elevated text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="">Asignación automática inteligente</option>
                {compatibleAvailableSpots.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.code} — {sp.zone} ({sp.allowedVehicleType === "MIXED" ? "Mixta" : sp.floor})
                  </option>
                ))}
              </select>
            </div>

            {/* Optional Entry Vehicle / Helmet Photo (Private Vercel Blob) */}
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Foto de Evidencia (opcional · Privada en Vercel Blob)
              </label>
              <div className="flex items-center gap-2.5">
                <label className="flex-1 h-11 px-3 rounded-xl surface-elevated hover:border-sky-500/50 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer transition">
                  <Camera className="w-4 h-4 text-sky-400" />
                  <span>
                    {photoFile
                      ? `Foto lista (${Math.round(photoFile.size / 1024)} KB)`
                      : "Tomar / Adjuntar Foto (JPG, PNG, WebP)"}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    onChange={handlePhotoSelect}
                    className="hidden"
                  />
                </label>
                {photoPreviewUrl && (
                  <div className="relative h-11 w-11 rounded-lg overflow-hidden border border-sky-500/40 shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photoPreviewUrl}
                      alt="Vista previa vehículo"
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(photoPreviewUrl);
                        setPhotoFile(null);
                        setPhotoPreviewUrl(null);
                      }}
                      aria-label="Quitar foto"
                      className="absolute inset-0 bg-black/50 flex items-center justify-center text-white opacity-0 hover:opacity-100 transition cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Observaciones (opcional)
              </label>
              <input
                type="text"
                maxLength={200}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Rayón previo, casillero de cascos, etc."
                className="w-full h-11 px-3 rounded-xl surface-elevated text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <button
              type="submit"
              disabled={submittingEntry}
              className={`w-full h-12 rounded-xl font-bold text-sm text-slate-950 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60 ${
                vehicleType === "CAR"
                  ? "bg-sky-400 hover:bg-sky-300 shadow-lg shadow-sky-500/20"
                  : "bg-amber-400 hover:bg-amber-300 shadow-lg shadow-amber-500/20"
              }`}
            >
              {submittingEntry ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              Registrar {vehicleType === "CAR" ? "Carro" : "Moto"} y Emitir Tiquete
            </button>
          </form>
        </div>

        {/* Sessions List & Checkout Pane */}
        <div
          className={`lg:col-span-7 xl:col-span-8 rounded-2xl surface-card overflow-hidden ${
            mobilePane === "entry" ? "hidden lg:block" : "block"
          }`}
        >
          {/* Search & Filters */}
          <div className="p-4 border-b border-[var(--border)] space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por placa (ABC123) o tiquete (PKM-...)"
                  className="w-full h-11 pl-10 pr-4 rounded-xl surface-elevated text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="h-11 px-3.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-400 border border-sky-500/35 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                <ScanLine className="w-4 h-4" />
                Escanear QR
              </button>

              <div className="flex gap-1.5">
                {(["ALL", "CAR", "MOTORCYCLE"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`h-11 px-3 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      typeFilter === t
                        ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                        : "surface-elevated text-[var(--text-muted)]"
                    }`}
                  >
                    {t === "ALL" ? "Todos" : t === "CAR" ? "Carros" : "Motos"}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-0.5">
              {(
                [
                  { id: "ACTIVE", label: "Activos en Sitio" },
                  { id: "COMPLETED", label: "Cobrados / Salidas" },
                  { id: "VOIDED", label: "Anulados" },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`h-9 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    statusFilter === st.id
                      ? "bg-slate-200 text-slate-950"
                      : "surface-elevated text-[var(--text-muted)] hover:text-white"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* Sessions Rows */}
          {loadingList ? (
            <div className="p-8 text-center text-sm text-[var(--text-muted)]">
              Cargando movimientos...
            </div>
          ) : sessions.length === 0 ? (
            <div className="p-10 text-center text-sm text-[var(--text-muted)]">
              No se encontraron tiquetes para el filtro seleccionado.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)] max-h-[680px] overflow-y-auto">
              {sessions.map((sess) => (
                <div
                  key={sess.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-800/25 transition"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`px-2.5 py-1.5 rounded-lg font-mono font-extrabold text-sm tracking-wider shrink-0 ${
                        sess.vehicleType === "CAR" ? "plate-car" : "plate-moto"
                      }`}
                    >
                      {sess.plate}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                            sess.vehicleType === "CAR"
                              ? "bg-sky-500/15 text-sky-400 border-sky-500/30"
                              : "bg-amber-500/15 text-amber-400 border-amber-500/30"
                          }`}
                        >
                          {sess.vehicleType === "CAR" ? "Carro" : "Moto"}
                        </span>
                        <span className="font-mono text-xs px-2 py-0.5 rounded surface-elevated font-semibold">
                          {sess.spotCode}
                        </span>
                        {sess.helmetCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                            <HardHat className="w-3 h-3" /> {sess.helmetCount}
                          </span>
                        )}
                        {sess.subscriptionId && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            Mensualidad
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted)]">
                        <span className="font-mono">{sess.ticketCode}</span>
                        {sess.vehicleBrand ? ` · ${sess.vehicleBrand}` : ""}
                        {sess.vehicleColor ? ` (${sess.vehicleColor})` : ""}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-2">
                        <Clock className="w-3 h-3" />
                        Entrada: {new Date(sess.entryTime).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
                        {sess.status === "ACTIVE" && sess.liveQuote && (
                          <span className="font-semibold text-sky-400">
                            · {formatDuration(sess.liveQuote.durationMinutes)}
                          </span>
                        )}
                        {sess.status === "COMPLETED" && sess.durationMinutes !== null && (
                          <span>
                            · {formatDuration(sess.durationMinutes)} ·{" "}
                            {PAYMENT_LABELS[(sess.paymentMethod as PaymentMethod) ?? "CASH"] ??
                              sess.paymentMethod}
                          </span>
                        )}
                        {sess.status === "VOIDED" && (
                          <span className="text-rose-400">· Anulado: {sess.voidReason}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Actions */}
                  <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                    <div className="text-left sm:text-right mr-1">
                      <div className="font-mono font-bold text-base text-emerald-400">
                        {sess.status === "ACTIVE"
                          ? formatCOP(sess.liveQuote?.totalAmount ?? 0)
                          : formatCOP(sess.totalAmount)}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {sess.status === "ACTIVE"
                          ? sess.liveQuote?.isWithinGracePeriod
                            ? "En gracia"
                            : "Estimado"
                          : sess.status === "COMPLETED"
                          ? "Pagado"
                          : "Anulado"}
                      </div>
                    </div>

                    {sess.status === "ACTIVE" && (
                      <button
                        type="button"
                        onClick={() => openExitModal(sess)}
                        className="h-10 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Salida
                      </button>
                    )}

                    {sess.entryPhotoPathname && (
                      <button
                        type="button"
                        onClick={() => setPhotoModalSession(sess)}
                        title="Ver Foto Privada de Ingreso"
                        className="h-10 w-10 rounded-xl border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 flex items-center justify-center cursor-pointer"
                      >
                        <ImageIcon className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setReceiptData({
                          session: sess,
                          mode: sess.status === "COMPLETED" ? "EXIT" : "ENTRY",
                        })
                      }
                      title="Ver / Imprimir Recibo"
                      className="h-10 w-10 rounded-xl surface-elevated hover:border-sky-400 flex items-center justify-center cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                    </button>

                    {canVoid && sess.status !== "VOIDED" && (
                      <button
                        type="button"
                        onClick={() => {
                          setVoidTarget(sess);
                          setVoidReason("");
                        }}
                        title="Anular Tiquete (Admin / Supervisor)"
                        className="h-10 w-10 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 flex items-center justify-center cursor-pointer"
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Exit & Checkout Modal */}
      {exitTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl surface-card p-6 space-y-5 max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">Liquidar Salida y Cobro</h3>
                <p className="text-xs text-[var(--text-muted)]">
                  El valor final es calculado autoritativamente en el servidor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExitTarget(null)}
                className="p-2 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl surface-elevated p-4 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-md font-mono font-extrabold text-sm ${
                      exitTarget.vehicleType === "CAR" ? "plate-car" : "plate-moto"
                    }`}
                  >
                    {exitTarget.plate}
                  </span>
                  <span className="text-xs font-mono text-[var(--text-muted)]">
                    Celda {exitTarget.spotCode}
                  </span>
                </div>
                <div className="text-xs text-[var(--text-muted)] mt-1.5">
                  Tiempo:{" "}
                  <strong className="text-white">
                    {formatDuration(exitTarget.liveQuote?.durationMinutes ?? 0)}
                  </strong>{" "}
                  · {exitTarget.liveQuote?.breakdown}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] uppercase text-[var(--text-muted)]">Total a Pagar</div>
                <div className="text-2xl font-mono font-extrabold text-emerald-400">
                  {formatCOP(estNetTotal)}
                </div>
              </div>
            </div>

            <form onSubmit={handleConfirmExit} className="space-y-4">
              {/* Payment Methods */}
              {!exitTarget.subscriptionId && (
                <div>
                  <label className="block text-xs font-semibold uppercase text-[var(--text-muted)] mb-2">
                    Método de Pago
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: "CASH", label: "Efectivo", icon: Banknote },
                        { id: "CARD", label: "Tarjeta", icon: CreditCard },
                        { id: "TRANSFER", label: "QR / Transf.", icon: QrCode },
                        ...(canDiscount
                          ? [{ id: "COURTESY", label: "Cortesía", icon: Gift }]
                          : []),
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setPaymentMethod(m.id as PaymentMethod)}
                          className={`p-3 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1.5 transition cursor-pointer ${
                            paymentMethod === m.id
                              ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                              : "border-[var(--border)] surface-elevated text-[var(--text-muted)]"
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Cash Received + Change */}
              {paymentMethod === "CASH" && !exitTarget.subscriptionId && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      Efectivo Recibido (COP)
                    </label>
                    <input
                      type="number"
                      min={estNetTotal}
                      required
                      value={amountReceived}
                      onChange={(e) => setAmountReceived(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl surface-elevated font-mono text-base font-bold"
                    />
                  </div>
                  <div className="rounded-xl surface-elevated p-3 flex flex-col justify-center">
                    <span className="text-[11px] text-[var(--text-muted)]">Cambio / Vuelto</span>
                    <span className="font-mono font-bold text-lg text-sky-400">
                      {formatCOP(estChange)}
                    </span>
                  </div>
                </div>
              )}

              {/* Discount (Admin/Supervisor only) */}
              {canDiscount && !exitTarget.subscriptionId && (
                <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-3.5 space-y-2.5">
                  <div className="text-xs font-semibold text-sky-300">
                    Descuento / Cortesía (Autorizado por {user.roleLabel})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {paymentMethod !== "COURTESY" && (
                      <input
                        type="number"
                        min={0}
                        max={estSubtotal}
                        value={discountAmount}
                        onChange={(e) => setDiscountAmount(e.target.value)}
                        placeholder="Valor descuento COP"
                        className="h-10 px-3 rounded-lg surface-card text-sm font-mono"
                      />
                    )}
                    <input
                      type="text"
                      value={discountReason}
                      onChange={(e) => setDiscountReason(e.target.value)}
                      placeholder="Motivo obligatorio si aplica"
                      required={paymentMethod === "COURTESY" || Number(discountAmount) > 0}
                      className="h-10 px-3 rounded-lg surface-card text-sm sm:col-span-1"
                    />
                  </div>
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setExitTarget(null)}
                  className="flex-1 h-11 rounded-xl surface-elevated font-semibold text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={processingExit}
                  className="flex-1 h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {processingExit ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  Confirmar Salida
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Void Modal (Admin & Supervisor) */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl surface-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-rose-400 flex items-center gap-2">
                <Ban className="w-5 h-5" /> Anular Tiquete {voidTarget.ticketCode}
              </h3>
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Esta acción libera la celda (si sigue activa) y queda registrada en la auditoría de seguridad OWASP A09.
            </p>
            <form onSubmit={handleConfirmVoid} className="space-y-4">
              <textarea
                required
                minLength={5}
                maxLength={250}
                rows={3}
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Motivo de anulación (ej. error de digitación de placa)..."
                className="w-full p-3 rounded-xl surface-elevated text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setVoidTarget(null)}
                  className="flex-1 h-11 rounded-xl surface-elevated font-semibold text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={processingVoid}
                  className="flex-1 h-11 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-sm cursor-pointer disabled:opacity-60"
                >
                  {processingVoid ? "Anulando..." : "Confirmar Anulación"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable 80mm Thermal Receipt Modal */}
      {receiptData && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl surface-card p-5 space-y-4">
            <div
              id="thermal-receipt"
              className="rounded-xl bg-white text-slate-950 p-5 font-mono text-xs space-y-2.5"
            >
              <div className="text-center border-b border-dashed border-slate-400 pb-2.5">
                <div className="font-extrabold text-sm">
                  {config?.parkingName ?? "ParkMix Pro"}
                </div>
                <div>NIT: {config?.nit ?? "901.482.310-7"}</div>
                <div className="text-[11px]">{config?.address}</div>
                <div className="text-[11px]">{config?.phone}</div>
              </div>

              <div className="text-center font-bold uppercase tracking-wider py-1 bg-slate-100 rounded">
                {receiptData.mode === "ENTRY"
                  ? "Comprobante de Ingreso"
                  : "Recibo de Pago / Salida"}
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span>Tiquete:</span>
                  <strong>{receiptData.session.ticketCode}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Placa:</span>
                  <strong className="text-base">{receiptData.session.plate}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Vehículo:</span>
                  <strong>
                    {receiptData.session.vehicleType === "CAR" ? "CARRO" : "MOTO"}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>Celda:</span>
                  <strong>{receiptData.session.spotCode}</strong>
                </div>
                {receiptData.session.helmetCount > 0 && (
                  <div className="flex justify-between">
                    <span>Cascos custodiados:</span>
                    <strong>{receiptData.session.helmetCount}</strong>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Ingreso:</span>
                  <span>{new Date(receiptData.session.entryTime).toLocaleString("es-CO")}</span>
                </div>
                {receiptData.session.exitTime && (
                  <div className="flex justify-between">
                    <span>Salida:</span>
                    <span>{new Date(receiptData.session.exitTime).toLocaleString("es-CO")}</span>
                  </div>
                )}
                {receiptData.session.durationMinutes !== null && (
                  <div className="flex justify-between">
                    <span>Estadía:</span>
                    <strong>{formatDuration(receiptData.session.durationMinutes)}</strong>
                  </div>
                )}
              </div>

              {receiptData.mode === "EXIT" && (
                <div className="border-t border-dashed border-slate-400 pt-2 space-y-1">
                  <div className="flex justify-between">
                    <span>Subtotal:</span>
                    <span>{formatCOP(receiptData.session.subtotal)}</span>
                  </div>
                  {receiptData.session.discountAmount > 0 && (
                    <div className="flex justify-between">
                      <span>Descuento:</span>
                      <span>-{formatCOP(receiptData.session.discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-extrabold pt-1 border-t border-slate-300">
                    <span>TOTAL PAGADO:</span>
                    <span>{formatCOP(receiptData.session.totalAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Método:</span>
                    <span>
                      {PAYMENT_LABELS[
                        (receiptData.session.paymentMethod as PaymentMethod) ?? "CASH"
                      ] ?? receiptData.session.paymentMethod}
                    </span>
                  </div>
                  {receiptData.session.paymentMethod === "CASH" && (
                    <>
                      <div className="flex justify-between">
                        <span>Recibido:</span>
                        <span>{formatCOP(receiptData.session.amountReceived ?? 0)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Cambio:</span>
                        <span>{formatCOP(receiptData.session.changeGiven ?? 0)}</span>
                      </div>
                    </>
                  )}
                </div>
              )}

              <ThermalReceiptQr
                ticketCode={receiptData.session.ticketCode}
                plate={receiptData.session.plate}
              />

              <div className="border-t border-dashed border-slate-400 pt-2 text-[10px] text-center text-slate-600">
                {config?.receiptFooter ??
                  "Conserve este tiquete para retirar su vehículo."}
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setReceiptData(null)}
                className="flex-1 h-10 rounded-xl surface-elevated text-sm font-semibold cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 h-10 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Imprimir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Camera QR Scanner Modal */}
      {scannerOpen && (
        <QrScannerModal
          onDetected={handleQrDetected}
          onClose={() => setScannerOpen(false)}
        />
      )}

      {/* Authenticated Private Photo Lightbox */}
      {photoModalSession && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl surface-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">
                  Foto de Ingreso · {photoModalSession.plate}
                </h3>
                <p className="text-xs text-[var(--text-muted)] font-mono">
                  {photoModalSession.ticketCode} · Vercel Blob Privado
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhotoModalSession(null)}
                className="p-2 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="rounded-xl overflow-hidden bg-slate-950 border border-[var(--border)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/sessions/${photoModalSession.id}/photo`}
                alt={`Evidencia de ingreso ${photoModalSession.plate}`}
                className="w-full max-h-[65vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
