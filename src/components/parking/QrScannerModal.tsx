"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, QrCode, X, AlertCircle, Keyboard } from "lucide-react";

interface Props {
  onDetected: (code: string) => void;
  onClose: () => void;
}

export function QrScannerModal({ onDetected, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [scanning, setScanning] = useState(true);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let rafId = 0;
    let stopped = false;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "Este navegador no expone acceso a cámara. Puede usar un lector USB o ingresar el código manualmente."
        );
        setScanning(false);
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });

        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const tick = () => {
          if (stopped) return;
          const canvas = canvasRef.current;
          if (video.readyState === video.HAVE_ENOUGH_DATA && canvas) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const qr = jsQR(imageData.data, imageData.width, imageData.height, {
                inversionAttempts: "dontInvert",
              });
              if (qr?.data) {
                const cleaned = qr.data.trim().toUpperCase();
                if (/^[A-Z0-9-]{5,24}$/.test(cleaned)) {
                  stopped = true;
                  stream?.getTracks().forEach((t) => t.stop());
                  onDetected(cleaned);
                  return;
                }
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
      } catch {
        setCameraError(
          "No se pudo acceder a la cámara (permiso denegado o sin cámara disponible). Use el ingreso manual o lector USB abajo."
        );
        setScanning(false);
      }
    }

    startCamera();

    return () => {
      stopped = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [onDetected]);

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = manualCode.trim().toUpperCase();
    if (cleaned.length >= 5) {
      onDetected(cleaned);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl surface-card p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-sky-400" />
            <h3 className="font-bold text-base">Escanear Tiquete QR</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar escáner QR"
            className="p-2 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Camera Viewport */}
        <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-[var(--border)] aspect-[4/3] flex items-center justify-center">
          {cameraError ? (
            <div className="p-5 text-center space-y-2">
              <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
              <p className="text-xs text-slate-300 leading-relaxed">{cameraError}</p>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
              {scanning && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="w-48 h-48 rounded-2xl border-2 border-sky-400 shadow-[0_0_0_9999px_rgba(8,12,20,0.45)]" />
                </div>
              )}
              <div className="absolute bottom-2 inset-x-0 text-center">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/80 text-[11px] text-sky-300 font-medium">
                  <Camera className="w-3.5 h-3.5" /> Apunte al código QR del recibo
                </span>
              </div>
            </>
          )}
        </div>

        {/* USB Barcode / Manual Fallback */}
        <form onSubmit={handleManualSubmit} className="space-y-2">
          <label className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <Keyboard className="w-3.5 h-3.5" />
            Lector láser USB o código manual (PKM-... o Placa)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              autoFocus
              maxLength={24}
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value.toUpperCase())}
              placeholder="PKM-20261214-XXXXXX"
              className="flex-1 h-11 px-3 rounded-xl surface-elevated font-mono text-sm uppercase"
            />
            <button
              type="submit"
              className="h-11 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              Buscar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
