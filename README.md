# ParkMix Pro — Sistema de Parqueadero Mixto (Carros y Motos)

Aplicación web **100% responsive** (celular, tablet y computador) para la gestión integral de un parqueadero mixto de **carros y motos**, desarrollada con **Next.js 16**, **React 19**, **Tailwind CSS v4**, **Drizzle ORM**, **Neon Serverless Postgres**, **Better Auth**, **RBAC de 3 roles**, observabilidad con `@vercel/functions`, pruebas funcionales y suite automatizada **OWASP Top 10**.

---

## Características Principales

- **Gestión Mixta Carros y Motos**:
  - Validación de placas diferenciadas (`ABC123` para carros y `ABC12D` para motos).
  - Mapa visual interactivo con 3 zonas: **Zona A — Carros**, **Zona B — Motos** y **Zona C — Mixta** (celdas flexibles para hora pico).
  - Control de **custodia de cascos (0, 1 o 2)** para motocicletas.
  - Tarifas independientes por tipo de vehículo (por minuto, fracción u hora, minutos de gracia, tope máximo diario, **tarifa nocturna plena automática por franja horaria** y tarifa mensual).
  - **Evidencia fotográfica privada en Vercel Blob** (cámara trasera en móvil/tablet, validación magic-byte JPG/PNG/WebP y descarga exclusivamente autenticada).
  - **Código QR real en recibos térmicos (80mm) + escáner QR con cámara** para liquidación de salidas en 1 segundo.
  - **PWA Instalable** (Web App Manifest + íconos + Service Worker seguro que jamás almacena rutas autenticadas ni `/api/*`).
  - **Rotación de contraseña autoservicio** y bloqueo de credenciales demo en producción (`NEXT_PUBLIC_DEMO_MODE=false`).
- **Mensualidades / Abonados**: Exención automática de cobro cuando el vehículo tiene mensualidad vigente.
- **Caja y Turnos**: Apertura con base inicial, conteo automático por medio de pago y arqueo/cierre con cálculo de sobrante o faltante.
- **Reportes y Exportación CSV Segura**: Comparativa de ingresos Carros vs Motos y descarga CSV protegida contra CSV Formula Injection.
- **Diseño Multi-Dispositivo**:
  - **Celular**: Barra de navegación inferior fija + menú deslizable + botones táctiles grandes.
  - **Tablet**: Vista dividida de registro rápido y vehículos activos.
  - **Computador**: Barra lateral completa, tablero KPI de 4 columnas y modo oscuro/claro.

---

## Roles y Permisos (RBAC — 3 Niveles)

| Rol | Correo (Seed Demo) | Contraseña (Seed Demo) | Alcance Principal |
|---|---|---|---|
| **Administrador (`ADMIN`)** | `admin@parkmix.co` | `AdminPark#2026!` | Control total: usuarios, roles, tarifas, celdas, reportes, auditoría y configuración global. |
| **Supervisor (`SUPERVISOR`)** | `supervisor@parkmix.co` | `SuperPark#2026!` | Operación, reportes, exportación CSV, supervisión/cierre de turnos, mensualidades, descuentos, anulaciones y auditoría. |
| **Operador (`OPERADOR`)** | `operador@parkmix.co` | `OperaPark#2026!` | Operación de caseta: entradas/salidas de carros y motos, cobro automático, consulta de mapa/tarifas y su propio turno de caja. |

---

## Arquitectura y Documentación

Consulte el documento completo de arquitectura, diagramas Mermaid (capas, ER de Neon Postgres), matriz completa de permisos y controles OWASP en [`docs/ARQUITECTURA.md`](./docs/ARQUITECTURA.md).

---

## Scripts Disponibles

```bash
npm install               # Instalar dependencias
npm run db:push           # Sincronizar esquema Drizzle en Neon Postgres
npm run db:seed           # Cargar usuarios RBAC, tarifas, 44 celdas y datos iniciales
npm run dev               # Ejecutar en desarrollo local (http://localhost:3000)
npm run typecheck         # Verificación estricta de TypeScript
npm run test:functional   # Ejecutar pruebas de funcionalidad
npm run test:owasp        # Ejecutar pruebas automatizadas OWASP Top 10 (A01–A10)
npm test                  # Ejecutar toda la suite de pruebas
npm run build             # Compilación de producción
```
