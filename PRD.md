# PRD — SomnoAlert: Sistema de Gestión de Flotas

| Campo | Valor |
|-------|-------|
| Producto | SomnoAlert — Panel de monitoreo de somnolencia para flotas |
| Versión del documento | 1.0 |
| Fecha | 2026-07-08 |
| Autor | Cristian Gómez |
| Estado | Borrador para aprobación |

---

## 1. Resumen ejecutivo

SomnoAlert es un panel web que monitorea en tiempo real la fatiga/somnolencia de
conductores a partir de telemetría enviada por MQTT y persistida en Supabase.

La versión actual funciona pero es **operada manualmente**: los dispositivos se
configuran editando variables de entorno o código, no existe el concepto de "flota",
y la pantalla expone datos técnicos y credenciales. Este PRD define la evolución hacia
un **sistema de gestión de flotas** en el que:

1. Los dispositivos se **registran y validan por un código único contra la base de datos**.
2. Las flotas se administran desde la app con **backend real en Supabase**.
3. La **pantalla principal no expone ninguna variable ni credencial**.
4. La **configuración técnica queda protegida** detrás de autenticación.

---

## 2. Contexto y problema

- **Origen:** el proyecto fue **rechazado por la universidad por estar "muy manual"**.
- **Problemas actuales:**
  - Registro de dispositivos manual (editar `.env` / código).
  - Credenciales quemadas en el código (`Index.tsx`, `ConnectionForm.tsx`).
  - La UI expone URL de Supabase, host MQTT y la lista de variables `VITE_*`.
  - No hay agrupación por flota ni alta de dispositivos.

- **Oportunidad:** convertirlo en un sistema **automatizado, seguro y multi-flota**
  que se administra íntegramente desde la interfaz.

---

## 3. Objetivos y métricas de éxito

| Objetivo | Métrica de éxito |
|----------|------------------|
| Eliminar la configuración manual de dispositivos | Alta de un dispositivo se hace 100% desde la UI ingresando su código |
| Gestión real de flotas | Crear/editar/eliminar flotas persistidas en Supabase |
| Validación por código | El código ingresado se compara contra la BD y rechaza inválidos |
| No exponer datos sensibles | 0 variables/URLs/credenciales visibles en la pantalla principal |
| Configuración protegida | La sección Configuración solo es accesible autenticado |

### No-objetivos (fuera de alcance)
- App móvil nativa.
- Cambiar el pipeline de detección de somnolencia (modelo/algoritmo).
- Multi-tenant por organización (varias empresas aisladas).
- Roles y permisos granulares (por ahora: autenticado vs. anónimo).

---

## 4. Usuarios y roles

| Rol | Acceso |
|-----|--------|
| **Visitante / Operador (anónimo)** | Ve Monitor, Alertas, Sesiones, Conductores, Histórico y Flotas (solo lectura). No ve variables ni Configuración. |
| **Administrador (autenticado)** | Todo lo anterior + crear/editar flotas, registrar dispositivos y acceder a Configuración. |

**Autenticación:** Supabase Auth (email + contraseña).

---

## 5. Decisiones de diseño (a confirmar)

1. **Auth:** Supabase Auth. El *password gate* de Configuración = requiere sesión activa.
2. **Escritura protegida:** `insert/update/delete` en `fleets`/`devices` solo para rol `authenticated` (RLS).
3. **Código de dispositivo:** `devices.code` (registro, tecleable) es **distinto** de
   `devices.vehicle_id` (ID en la telemetría). Pueden coincidir en valor, pero se modelan aparte.
4. **Lectura:** flotas y dispositivos son legibles por `anon` (igual que el histórico actual).

---

## 6. Requisitos funcionales

### 6.1 Gestión de flotas
- **RF-01** El administrador puede **crear** una flota (nombre, descripción).
- **RF-02** El administrador puede **editar** y **eliminar** una flota.
- **RF-03** Cualquier usuario puede **ver** la lista de flotas con su número de dispositivos.

### 6.2 Registro de dispositivos por código
- **RF-04** El administrador inicia "Agregar dispositivo" y el sistema **solicita el código**.
- **RF-05** El sistema **consulta la BD** (`devices.code`) y valida el código.
- **RF-06** Si el código existe → el dispositivo se **asocia/activa** en la flota.
- **RF-07** Si el código no existe → se muestra **error** ("Código no reconocido").
- **RF-08** Cada dispositivo muestra: código, alias, flota, estado **online/offline**.

### 6.3 Monitor / Home
- **RF-09** La pantalla principal **no muestra** ninguna variable, URL, host ni credencial.
- **RF-10** El estado de conexión se muestra con indicadores genéricos ("Conectado"/"Sin conexión").
- **RF-11** El Monitor puede **filtrarse por flota**.

### 6.4 Configuración protegida
- **RF-12** La sección Configuración solo es accesible tras **autenticarse**.
- **RF-13** El formulario de conexión y las variables solo se ven/editan autenticado.
- **RF-14** Se elimina de la vista pública la tarjeta "Variables esperadas" y la URL de Supabase.

### 6.5 Automatización
- **RF-15** La telemetría entrante se **vincula automáticamente** a un dispositivo por su código/`vehicle_id`.
- **RF-16** El estado online/offline se calcula **automáticamente** por la última telemetría.
- **RF-17** Los reportes pueden generarse **por flota**.

---

## 7. Requisitos no funcionales

- **RNF-01 Seguridad:** ninguna credencial en el código; la `service_role` nunca en el frontend.
- **RNF-02 Seguridad:** rotar la contraseña `Noviembre0824@` (quedó en el historial de git).
- **RNF-03 Persistencia:** flotas y dispositivos en Supabase (no localStorage).
- **RNF-04 Tiempo real:** la telemetría MQTT sigue actualizándose en vivo (sin regresión).
- **RNF-05 Usabilidad:** el alta de un dispositivo se completa en ≤ 3 pasos.
- **RNF-06 Compatibilidad:** sin romper las 5 tablas/consultas de histórico existentes.

---

## 8. Modelo de datos (nuevo)

### Tabla `fleets`
| Columna | Tipo | Notas |
|---------|------|-------|
| `id` | uuid PK | `gen_random_uuid()` |
| `name` | text | requerido |
| `description` | text | opcional |
| `created_at` | timestamptz | `now()` |

### Tabla `devices`
| Columna | Tipo | Notas |
|---------|------|-------|
| `id` | uuid PK | `gen_random_uuid()` |
| `code` | text UNIQUE | código de registro (lo teclea el operador) |
| `fleet_id` | uuid FK → `fleets.id` | flota a la que pertenece |
| `vehicle_id` | text null | vincula con `telemetry_raw.vehicle_id` |
| `alias` | text null | nombre legible |
| `status` | text | `activo` / `inactivo` |
| `registered_at` | timestamptz | `now()` |

### RLS
- `select` para `anon` en `fleets` y `devices`.
- `insert/update/delete` solo para `authenticated`.
- Script: `supabase/fleets_devices.sql`.

---

## 9. Flujos de usuario principales

### Flujo A — Registrar un dispositivo por código
1. Admin entra a **Flotas** → selecciona flota → **"Agregar dispositivo"**.
2. Ingresa el **código** del dispositivo.
3. Sistema consulta `GET devices?code=eq.<código>`.
4. **Existe** → se asocia a la flota, aparece con estado online/offline.
5. **No existe** → error "Código no reconocido".

### Flujo B — Crear una flota
1. Admin (autenticado) entra a **Flotas** → **"Nueva flota"**.
2. Ingresa nombre y descripción → guarda.
3. La flota aparece en el listado, lista para recibir dispositivos.

### Flujo C — Acceder a Configuración
1. Usuario intenta abrir **Configuración**.
2. Si no hay sesión → se pide **login (Supabase Auth)**.
3. Autenticado → puede ver/editar variables y formulario de conexión.

---

## 10. Arquitectura e integraciones

- **Frontend:** React + Vite + shadcn/ui + React Query (existente).
- **Tiempo real:** MQTT sobre WebSocket/TLS (EMQX) — existente.
- **Backend de datos:** Supabase REST (lectura) + Supabase Auth (nuevo) + escritura autenticada (nuevo).
- **Archivos clave a tocar:**
  - `src/lib/supabaseRest.ts` — funciones de flotas/dispositivos (lectura y escritura).
  - `src/pages/Index.tsx` — nueva sección Flotas, ocultar variables, gate de Configuración.
  - `src/components/FleetManager.tsx` — **nuevo** componente de gestión de flotas.
  - `src/components/ConnectionForm.tsx` — quitar credenciales del placeholder.
  - `supabase/fleets_devices.sql` — **nuevo** script de tablas + RLS.

---

## 11. Seguridad

- Quitar `DEMO_MQTT_USERNAME`/`DEMO_MQTT_PASSWORD` de `src/pages/Index.tsx`.
- Quitar la contraseña real del placeholder en `src/components/ConnectionForm.tsx`.
- Rotar `Noviembre0824@`.
- Confirmar que `SUPABASE_SERVICE_ROLE_KEY` no está en el frontend.
- RLS de escritura solo para `authenticated`.

---

## 12. Roadmap por fases

| Fase | Entregable | Depende de |
|------|-----------|------------|
| **1** | Tablas `fleets` + `devices` + RLS + semilla (`fleets_devices.sql`) | — |
| **2** | Lectura de flotas: `fetchFleets`/`fetchDevicesByFleet` + sección Flotas (solo lectura) | Fase 1 |
| **3** | Registro por código: `findDeviceByCode` + alta de dispositivo | Fase 2 |
| **4** | Auth (Supabase) + CRUD de flotas (escritura protegida) | Fase 1 |
| **5** | Ocultar variables en Home + gate de Configuración | Fase 4 |
| **6** | Limpieza de seguridad (credenciales, rotación) | — |
| **7** | Automatización (auto-vínculo por código, reportes por flota) | Fase 3 |

---

## 13. Preguntas abiertas / riesgos

1. **Auth:** ¿Supabase Auth con email/clave está OK, o prefieres un solo usuario admin?
2. **Semilla:** ¿cuántas flotas y dispositivos de ejemplo para la demo?
3. **Vínculo telemetría:** ¿el `vehicle_id` que llega por MQTT ya es estable/único por dispositivo?
4. **Riesgo:** exponer `fleets`/`devices` a `anon` en lectura; aceptable para demo, revisar en producción.

---

## 14. Criterios de aceptación (checklist de "hecho")

- [ ] Puedo crear una flota desde la UI y persiste en Supabase.
- [ ] Puedo registrar un dispositivo ingresando su código y se valida contra la BD.
- [ ] Un código inválido es rechazado con mensaje claro.
- [ ] La pantalla principal no muestra ninguna variable, URL ni credencial.
- [ ] Configuración solo es accesible autenticado.
- [ ] No quedan credenciales quemadas en el código.
- [ ] El Monitor puede filtrarse por flota.
