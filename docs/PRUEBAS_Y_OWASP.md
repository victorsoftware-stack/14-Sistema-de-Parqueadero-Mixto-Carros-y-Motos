# Plan de Pruebas de Funcionalidad, Seguridad OWASP Top 10 y E2E Responsive — ParkMix Pro

## 1. Pruebas de Funcionalidad (`npm run test:functional`)

| Archivo de Prueba | Casos Cubiertos | Resultado |
|---|---|---|
| `tests/functional/pricing-and-domain.test.ts` | Normalización de placas; validación diferenciada Carros (`ABC123`) vs Motos (`ABC12D`); rechazo cruzado; matriz de compatibilidad de celdas (`CAR`, `MOTORCYCLE`, `MIXED`); periodo de gracia ($0); cálculo por minuto, fracción y hora; tope diario (`dailyMaxRate`); **tarifa nocturna plena automática por franja horaria (20:00–06:00 COT)**; estadías multi-día (26h); exención por mensualidad vigente ($0); descuentos válidos y cortesías; generación criptográfica de tiquetes `PKM-YYYYMMDD-XXXXXX`; validación magic-byte de fotos JPG/PNG/WebP. | ✅ 15/15 |
| `tests/functional/rbac-matrix.test.ts` | Definición de los 3 roles (`ADMIN`, `SUPERVISOR`, `OPERADOR`); 100% permisos de `ADMIN`; límites exactos de `SUPERVISOR`; mínimo privilegio de `OPERADOR`; aislamiento anti-IDOR en turnos de caja. | ✅ 6/6 |
| `tests/functional/api-handlers.test.ts` | Contratos de validación HTTP 400/403 en endpoints reales (placas, cascos, contraseñas débiles, anulaciones, RBAC en tarifas). | ✅ 5/5 |

## 2. Pruebas de Seguridad OWASP Top 10 (`npm run test:owasp`)

Archivo: `tests/security/owasp-top10.test.ts` (**29 aserciones cubriendo A01 a A10**):

- Incluye validación de **almacenamiento privado Vercel Blob** (`access: "private"` + streaming autenticado con `X-Content-Type-Options: nosniff`), **rechazo de archivos maliciosos SVG XSS / HTML / ejecutables / >3MB** por magic bytes, **ausencia total de contraseñas demo en el bundle de `/login`** (`NEXT_PUBLIC_DEMO_MODE`), **exclusión de `/api/*`, `/dashboard` y `/login` del caché del Service Worker PWA**, y `Permissions-Policy: camera=(self)` exclusivamente para el mismo origen.

## 3. Pruebas E2E Multi-Dispositivo en Navegador Real (`npm run test:e2e`)

Archivo: `tests/e2e/responsive-and-flows.spec.ts` (**Playwright Chromium** en **Escritorio 1440×900**, **Tablet 768×1024** y **Celular 390×844**):
- Verificación del manifiesto PWA (`/manifest.webmanifest`).
- Login en modo producción (verificando cero exposición de contraseñas demo).
- Verificación de KPIs Carros/Motos, cero errores de consola/página y **cero desbordamiento horizontal (`scrollWidth <= innerWidth`)** en los 3 tamaños de pantalla.
- Verificación de barra inferior móvil, modal **Escanear QR**, imagen QR real en recibo térmico 80mm y mapa de celdas por zonas (Carros, Motos, Mixta).

| Código OWASP | Categoría | Verificaciones Automatizadas | Estado |
|---|---|---|---|
| **A01:2021** | Broken Access Control | Escalada vertical bloqueada (`OPERADOR` y `SUPERVISOR`), escalada horizontal (IDOR) en turnos de caja bloqueada, Mass Assignment bloqueado con Zod `.strict()`, validación CSRF `Origin`/`Host`/`Sec-Fetch-Site`. | ✅ Protegido |
| **A02:2021** | Cryptographic Failures | Hash **scrypt** con salt único por usuario (`better-auth/crypto`), códigos de tiquete aleatorios criptográficos, cookies `HttpOnly; SameSite=Lax; Secure`, proyección explícita sin contraseñas ni tokens en `/api/users`. | ✅ Protegido |
| **A03:2021** | Injection | Payloads SQLi bloqueados en placas y parametrización total en Drizzle ORM; payloads XSS (`<script>`, `onerror`, `javascript:`) sanitizados; CSV Formula Injection (`=`, `+`, `-`, `@`, `\t`) neutralizado en reportes. | ✅ Protegido |
| **A04:2021** | Insecure Design | Imposibilidad de manipular `totalAmount`/`subtotal` desde el cliente; rechazo de descuentos > subtotal; compatibilidad estricta carro/moto vs celda; índices parciales únicos anti-race condition en Neon Postgres. | ✅ Protegido |
| **A05:2021** | Security Misconfiguration | `poweredByHeader: false`; cabeceras `CSP`, `HSTS`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `COOP`; respuestas HTTP 500 sanitizadas sin stack traces ni URLs de BD. | ✅ Protegido |
| **A06:2021** | Vulnerable & Outdated Components | Verificación de dependencias vigentes (`next@16`, `@neondatabase/serverless`, `drizzle-orm`, `better-auth`, `@vercel/functions`) y ausencia de paquetes deprecados (`@vercel/postgres`, `@vercel/kv`, `jsonwebtoken`). | ✅ Protegido |
| **A07:2021** | Identification & Authentication Failures | Política de contraseñas fuertes (≥10 chars, mayús/minús/dígito/símbolo), auto-registro público deshabilitado (`disableSignUp: true`), rate limiting persistido en Neon Postgres y revocación inmediata de sesiones al desactivar/cambiar rol. | ✅ Protegido |
| **A08:2021** | Software & Data Integrity Failures | Esquemas Zod `.strict()` en todos los DTOs mutantes, validación de fechas/montos positivos y máquina de estados en servidor para tiquetes y turnos de caja. | ✅ Protegido |
| **A09:2021** | Security Logging & Monitoring Failures | Redacción automática de campos sensibles (`password`, `token`, `secret`, `authorization`, URLs Postgres), prevención de CRLF Log Injection y registro de eventos `DENIED` (RBAC/CSRF/IDOR) en `audit_logs`. | ✅ Protegido |
| **A10:2021** | Server-Side Request Forgery (SSRF) | Bloqueo de Open Redirect (`//evil.com`, `javascript:`, CRLF) y bloqueo SSRF de IPs privadas RFC1918 (`10.x`, `172.16.x`, `192.168.x`), loopback (`127.0.0.1`, `::1`, `localhost`) y metadatos cloud (`169.254.169.254`, `metadata.google.internal`). | ✅ Protegido |
