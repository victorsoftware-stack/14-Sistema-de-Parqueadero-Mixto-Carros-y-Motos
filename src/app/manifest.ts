import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ParkMix Pro — Parqueadero Mixto (Carros y Motos)",
    short_name: "ParkMix Pro",
    description:
      "Sistema web instalable para gestión de parqueadero mixto de carros y motos con Neon Postgres, RBAC de 3 roles y seguridad OWASP Top 10.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#080c14",
    theme_color: "#080c14",
    lang: "es-CO",
    categories: ["business", "productivity", "utilities"],
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
    shortcuts: [
      {
        name: "Ingreso y Salida",
        short_name: "Operar",
        description: "Registrar entrada o salida de carros y motos",
        url: "/dashboard",
      },
    ],
  };
}
