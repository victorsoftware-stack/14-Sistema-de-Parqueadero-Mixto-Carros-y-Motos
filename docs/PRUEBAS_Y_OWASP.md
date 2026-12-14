# Plan de Pruebas de Funcionalidad y Seguridad OWASP Top 10 — ParkMix Pro

## 1. Pruebas de Funcionalidad (`npm run test:functional`)

| Archivo de Prueba | Casos Cubiertos | Resultado |
|---|---|---|
| `tests/functional/pricing-and-domain.test.ts` | Normalización de placas; validación diferenciada Carros (`ABC123`) vs Motos (`ABC12D`); rechazo cruzado; matriz de compatibilidad de celdas (`CAR`, `MOTORCYCLE`, `MIXED`); periodo de gracia ($0); cálculo por minuto, fracción y hora; tope diario (`dailyMaxRate`); estadías multi-día (26h); exención por mensualidad vigente ($0); descuentos válidos y cortesías; generación criptográfica de tiquetes `PKM-YYYYMMDD-XXXXXX`; formateo COP y duraciones. | ✅ 12/12 |
| `tests/functional/rbac-matrix.test.ts` | Definición de los 3 roles (`ADMIN`, `SUPERVISOR`, `OPERADOR`); 100% permisos de `ADMIN`; límites exactos de `SUPERVISOR` (sin usuarios, tarifas, configuración ni borrado de mensualidades/celdas); mínimo privilegio de `OPERADOR` (solo caseta y su turno); aislamiento anti-IDOR en turnos de caja; evaluación de `hasAnyPermission`. | ✅ 6/6 |
| `tests/functional/api-handlers.test.ts` | Rechazo HTTP 400 de placa de moto ingresada como carro; rechazo HTTP 400 de moto con más de 2 cascos; rechazo HTTP 400 de contraseña débil en creación de usuarios; rechazo HTTP 400 de anulación sin motivo mínimo; respuesta HTTP 403 ante denegación RBAC en tarifas. | ✅ 5/5 |

---

## 2. Pruebas de Seguridad OWASP Top 10 (`npm run test:owasp`)

Archivo: `tests/security/owasp-top10.test.ts` (**26 aserciones cubriendo A01 a A10**):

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
