# Arquitectura de Software — ParkMix Pro (Sistema de Parqueadero Mixto: Carros y Motos)

## 1. Visión General

**ParkMix Pro** es una aplicación web responsive (*Mobile-First*, adaptada a **celular, tablet y computador**) diseñada para gestionar la operación integral de un parqueadero mixto para **carros y motos**. Combina control de acceso en tiempo real, mapa interactivo de celdas diferenciadas y mixtas, tarifación automática por tipo de vehículo, mensualidades/abonados, turnos y cuadre de caja, reportes financieros exportables, control de acceso basado en roles (**RBAC de 3 niveles**) y auditoría de seguridad alineada con **OWASP Top 10**.

---

## 2. Arquitectura de Alto Nivel (Capas y Despliegue)

```mermaid
flowchart TB
    subgraph Clients["Clientes Responsive (HTTPS / TLS 1.3)"]
        M["📱 Celular (Caseta móvil / Bottom Nav)"]
        T["📟 Tablet (Operación táctil / Split View)"]
        D["💻 Computador (Panel completo / Sidebar)"]
    end

    subgraph Vercel["Vercel Platform (Fluid Compute — Node.js Runtime)"]
        Proxy["proxy.ts (Cabeceras Seguridad + Gate de Cookie de Sesión)"]
        UI["Next.js 16 App Router (React 19 + Tailwind CSS v4)"]
        API["Route Handlers REST (/api/*) + Zod Validation + CSRF Origin Check"]
        RBAC["Capa RBAC (ADMIN / SUPERVISOR / OPERADOR)"]
        Domain["Servicios de Dominio (Tarifador Mixto, Placas, Celdas, Caja)"]
        Auth["Better Auth (Scrypt + Sesiones DB + Rate Limit DB)"]
        Metrics["@vercel/functions metric() (Telemetría de negocio y latencia)"]
    end

    subgraph Neon["Neon Serverless Postgres (Vercel Marketplace)"]
        PG[("PostgreSQL 17\nÍndices Parciales Únicos\nConstraints Atómicos")]
    end

    Clients --> Proxy
    Proxy --> UI
    Proxy --> API
    UI --> API
    API --> Auth
    API --> RBAC
    RBAC --> Domain
    Domain --> PG
    Auth --> PG
    API --> Metrics
```

---

## 3. Decisiones Arquitectónicas Clave

| Capa | Tecnología | Justificación |
|---|---|---|
| **Frontend & SSR** | Next.js 16 (App Router) + React 19 + Tailwind CSS v4 | Renderizado híbrido, excelente rendimiento en dispositivos móviles/tablets de gama media y escritorio, soporte nativo de seguridad HTTP y Fluid Compute en Vercel. |
| **Base de Datos** | **Neon Serverless Postgres** (`@neondatabase/serverless` + `pg` Pool) | Postgres administrado con escalado a cero, branching por entorno, pooling nativo y cumplimiento ACID para evitar doble ocupación de celdas o doble ingreso de placas. |
| **ORM & Migraciones** | **Drizzle ORM** + `drizzle-kit` | Consultas 100% parametrizadas (protección estructural contra SQL Injection — OWASP A03), tipado estricto TypeScript e inicialización perezosa (`getDb()`) segura para tiempo de build. |
| **Autenticación** | **Better Auth** (auto-hospedado en Neon Postgres) | Hash de contraseñas con **scrypt** y salt único por usuario, cookies firmadas `HttpOnly; SameSite=Lax; Secure`, rate limiting persistido en Postgres y cero dependencia de terceros externos. |
| **Autorización (RBAC)** | Matriz de permisos por rol en `src/lib/rbac.ts` | Defensa en profundidad: validación obligatoria en el servidor en cada Route Handler y Server Component (`requirePermission`), además de adaptación visual por rol. |
| **Validación de Datos** | **Zod** (`.strict()` en DTOs) | Validación tipada de entrada, prevención de Mass Assignment (OWASP A01/A08), normalización de placas de carros y motos y protección contra payloads maliciosos. |
| **Observabilidad** | `@vercel/functions` (`metric()`) + `audit_logs` | Métricas de negocio de baja cardinalidad (ingresos, salidas, pagos, denegaciones RBAC) y trazabilidad forense completa (OWASP A09). |
| **Calidad & Seguridad** | **Vitest** (Pruebas Funcionales + Suite OWASP Top 10) | Cobertura automatizada de reglas de negocio y verificación de controles para las 10 categorías de OWASP Top 10. |

---

## 4. Modelo Entidad-Relación (Neon Postgres)

```mermaid
erDiagram
    user ||--o{ session : "tiene"
    user ||--o{ account : "autentica"
    user ||--o{ cash_shifts : "opera"
    user ||--o{ parking_sessions : "registra_entrada"
    user ||--o{ audit_logs : "genera"

    parking_spots ||--o{ parking_sessions : "ocupa"
    parking_spots ||--o{ monthly_subscriptions : "asigna"
    tariffs ||--o{ parking_sessions : "aplica"
    monthly_subscriptions ||--o{ parking_sessions : "cubre"
    cash_shifts ||--o{ parking_sessions : "recauda"

    user {
        text id PK
        text name
        text email UK
        text role "ADMIN | SUPERVISOR | OPERADOR"
        boolean is_active
        text document_id
        text phone
        timestamptz created_at
    }

    parking_config {
        integer id PK
        text parking_name
        text nit
        text address
        text phone
        integer grace_minutes
        text currency
        text receipt_footer
        timestamptz updated_at
    }

    tariffs {
        uuid id PK
        text vehicle_type "CAR | MOTORCYCLE"
        text name
        integer minute_rate
        integer hour_rate
        integer fraction_minutes
        integer daily_max_rate
        integer night_flat_rate
        integer monthly_rate
        integer grace_minutes
        boolean is_active
        timestamptz updated_at
    }

    parking_spots {
        uuid id PK
        text code UK "C-01, M-01, X-01"
        text zone "Zona Carros | Zona Motos | Zona Mixta"
        text floor
        text allowed_vehicle_type "CAR | MOTORCYCLE | MIXED"
        text status "AVAILABLE | OCCUPIED | MAINTENANCE | RESERVED"
        text notes
    }

    monthly_subscriptions {
        uuid id PK
        text plate
        text vehicle_type "CAR | MOTORCYCLE"
        text owner_name
        text owner_document
        text owner_phone
        uuid spot_id FK
        timestamptz starts_at
        timestamptz ends_at
        integer monthly_fee
        text status "ACTIVE | EXPIRED | SUSPENDED"
    }

    cash_shifts {
        uuid id PK
        text operator_id FK
        timestamptz opened_at
        timestamptz closed_at
        integer opening_cash
        integer expected_cash
        integer declared_cash
        integer difference
        integer total_cash
        integer total_card
        integer total_transfer
        integer tickets_count
        text status "OPEN | CLOSED"
    }

    parking_sessions {
        uuid id PK
        text ticket_code UK
        text plate
        text vehicle_type "CAR | MOTORCYCLE"
        text vehicle_brand
        text vehicle_color
        integer helmet_count "0..2 para motos"
        uuid spot_id FK
        uuid tariff_id FK
        uuid subscription_id FK
        text entry_operator_id FK
        text exit_operator_id FK
        uuid shift_id FK
        timestamptz entry_time
        timestamptz exit_time
        integer duration_minutes
        integer subtotal
        integer discount_amount
        integer total_amount
        text payment_method "CASH | CARD | TRANSFER | SUBSCRIPTION | COURTESY"
        text status "ACTIVE | COMPLETED | VOIDED"
    }

    audit_logs {
        uuid id PK
        text actor_id
        text actor_email
        text actor_role
        text action
        text resource_type
        text resource_id
        text status "SUCCESS | DENIED | FAILURE"
        text ip_address
        text user_agent
        jsonb metadata
        timestamptz created_at
    }
```

### Garantías de Integridad en PostgreSQL (Neon)
- **Índice único parcial de placa activa**: `CREATE UNIQUE INDEX parking_sessions_active_plate_uidx ON parking_sessions (plate) WHERE status = 'ACTIVE'` — impide a nivel de motor de base de datos que un mismo carro o moto ingrese dos veces simultáneamente.
- **Índice único parcial de celda activa**: `CREATE UNIQUE INDEX parking_sessions_active_spot_uidx ON parking_sessions (spot_id) WHERE status = 'ACTIVE'` — impide colisiones de concurrencia en la asignación de una misma celda.
- **Índice único parcial de turno abierto**: `CREATE UNIQUE INDEX cash_shifts_open_operator_uidx ON cash_shifts (operator_id) WHERE status = 'OPEN'` — garantiza un único turno activo por operador.
- **Índices en todas las llaves foráneas** y restricciones `CHECK` en tipos de vehículo, estados, montos no negativos y rango de cascos (`0 <= helmet_count <= 2`).

---

## 5. Modelo de Roles y Permisos (RBAC — 3 Niveles)

El sistema implementa el **Principio de Mínimo Privilegio** con 3 roles diferenciados:

| Módulo / Permiso | `ADMIN` (Administrador) | `SUPERVISOR` (Supervisor / Auditor) | `OPERADOR` (Operador / Cajero) |
|---|:---:|:---:|:---:|
| Dashboard operativo (cupos carros/motos, vehículos activos) | ✅ | ✅ | ✅ |
| Registrar entrada de carros y motos (con cascos/celda) | ✅ | ✅ | ✅ |
| Registrar salida, liquidar cobro y emitir recibo | ✅ | ✅ | ✅ |
| Consultar mapa de celdas en tiempo real | ✅ | ✅ | ✅ |
| Cambiar estado de celdas (disponible / mantenimiento) | ✅ | ✅ | ❌ |
| Crear / editar / eliminar celdas del parqueadero | ✅ | ❌ | ❌ |
| Aplicar descuentos o cortesías en salida | ✅ | ✅ | ❌ |
| Anular tickets activos o completados (con motivo auditado) | ✅ | ✅ | ❌ |
| Abrir y cerrar **su propio** turno de caja | ✅ | ✅ | ✅ |
| Ver y auditar turnos de caja de **todos** los operadores | ✅ | ✅ | ❌ |
| Consultar tarifas vigentes | ✅ | ✅ | ✅ |
| Crear / editar tarifas de carros y motos | ✅ | ❌ | ❌ |
| Consultar abonados / mensualidades | ✅ | ✅ | ✅ |
| Crear / renovar / suspender mensualidades | ✅ | ✅ | ❌ |
| Eliminar mensualidades | ✅ | ❌ | ❌ |
| Reportes financieros completos y exportación CSV segura | ✅ | ✅ | ❌ |
| Consultar registros de auditoría y seguridad | ✅ | ✅ | ❌ |
| Gestión de usuarios, roles y activación de cuentas | ✅ | ❌ | ❌ |
| Configuración global del parqueadero (NIT, nombre, gracia) | ✅ | ❌ | ❌ |

---

## 6. Arquitectura de Seguridad (OWASP Top 10)

| Categoría OWASP Top 10 | Controles Implementados en ParkMix Pro |
|---|---|
| **A01 — Broken Access Control** | Guardias RBAC en cada Route Handler (`requirePermission`), verificación de pertenencia (anti-IDOR) en turnos de caja, validación CSRF por `Origin`/`Host`, bloqueo de Mass Assignment con `.strict()` e `input: false` en el campo `role`. |
| **A02 — Cryptographic Failures** | Contraseñas hasheadas con **scrypt** + salt aleatorio único (Better Auth), cookies `HttpOnly; SameSite=Lax; Secure` (en HTTPS), secreto de sesión de alta entropía en variables de entorno de Vercel, cero exposición de credenciales o hashes en respuestas JSON. |
| **A03 — Injection** | Consultas SQL 100% parametrizadas con Drizzle ORM, validación de formato estricto en placas (`^[A-Z0-9]{5,7}$`) y campos de texto con Zod, escape React y neutralización de **CSV Formula Injection** (`=`, `+`, `-`, `@`, `\t`, `\r`). |
| **A04 — Insecure Design** | Cálculo autoritativo de tarifas exclusivamente en el servidor (el cliente jamás puede imponer el total a pagar), restricciones atómicas en Neon Postgres contra doble ingreso/doble celda, validación de compatibilidad carro/moto vs tipo de celda. |
| **A05 — Security Misconfiguration** | Cabeceras HTTP reforzadas en `next.config.ts` y `proxy.ts`: `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`; `poweredByHeader: false`; respuestas de error sanitizadas sin stack traces. |
| **A06 — Vulnerable & Outdated Components** | Dependencias modernas y vigentes (Next.js 16, React 19, Drizzle ORM, `@neondatabase/serverless`, Better Auth), sin paquetes deprecados (`@vercel/postgres`, `@vercel/kv`), verificación con `npm audit`. |
| **A07 — Identification & Authentication Failures** | Política robusta de contraseñas (mín. 10 caracteres, mayúscula, minúscula, número y carácter especial), rate limiting persistido en Neon Postgres, validación en tiempo real del estado `isActive` de la cuenta, mensajes genéricos anti-enumeración en login. |
| **A08 — Software & Data Integrity Failures** | Máquina de estados verificada en servidor para tickets (`ACTIVE -> COMPLETED | VOIDED`) y turnos (`OPEN -> CLOSED`), esquemas Zod estrictos sin campos inesperados, cookies firmadas con HMAC. |
| **A09 — Security Logging & Monitoring Failures** | Tabla `audit_logs` en Neon Postgres registrando acciones críticas y accesos denegados (`403`), sanitización contra Log Injection (CRLF) y redacción automática de campos sensibles (`password`, `token`, `secret`), métricas de negocio con `@vercel/functions`. |
| **A10 — Server-Side Request Forgery (SSRF)** | Validación estricta de rutas de redirección (`safeRedirectPath`) bloqueando esquemas externos, URLs protocolo-relativas (`//`) e IPs privadas/metadatos cloud (`169.254.169.254`, `127.0.0.1`, `10.x`, `192.168.x`), y arquitectura sin peticiones `fetch` controladas por el usuario. |

---

## 7. Diseño Responsive Multi-Dispositivo

- **Celular (`< 768px`)**: Barra inferior fija táctil (Inicio, Operación, Mapa, Caja, Menú) con áreas táctiles ≥ 44px, flujo de ingreso/salida optimizado para una mano y tarjetas apiladas sin desbordamiento horizontal.
- **Tablet (`768px – 1024px`)**: Navegación lateral compacta con vista dividida de ingreso rápido y lista de vehículos activos en tiempo real.
- **Computador (`> 1024px`)**: Barra lateral completa con indicadores de capacidad en vivo (Carros vs Motos), tablero KPI de 4 columnas, mapa interactivo por zonas y tablas completas con filtros instantáneos y recibo imprimible de 80mm.
