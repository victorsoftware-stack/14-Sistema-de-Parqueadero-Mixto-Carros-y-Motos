"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

interface Props {
  ticketCode: string;
  plate: string;
}

export function ThermalReceiptQr({ ticketCode, plate }: Props) {
  const [qrUrl, setQrUrl] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    // Encode ticket code cleanly so camera scanner resolves the exact active ticket
    QRCode.toDataURL(ticketCode, {
      width: 156,
      margin: 1,
      errorCorrectionLevel: "M",
      color: {
        dark: "#080c14",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (mounted) setQrUrl(url);
      })
      .catch(() => {
        if (mounted) setQrUrl(null);
      });

    return () => {
      mounted = false;
    };
  }, [ticketCode]);

  if (!qrUrl) {
    return (
      <div className="h-32 w-32 mx-auto rounded-lg bg-slate-100 flex items-center justify-center text-[10px] text-slate-500">
        Generando QR...
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center py-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={qrUrl}
        alt={`Código QR tiquete ${ticketCode} placa ${plate}`}
        width={136}
        height={136}
        className="rounded border border-slate-200"
      />
      <span className="text-[10px] text-slate-600 mt-1">
        Escanear en caseta para salida rápida
      </span>
    </div>
  );
}
