# Guía de mejoras — SomnoAlert

## De un panel "manual" a un sistema automatizado de flotas

> Objetivo: responder a la observación de la universidad ("el proyecto está muy
> manual") convirtiendo el panel actual en un **sistema real de gestión de flotas**,
> donde los dispositivos se **registran y validan por código contra la base de datos**,
> las flotas se administran desde la app (backend real en Supabase), la pantalla
> principal **no expone ninguna variable ni credencial**, y la configuración técnica
> queda **protegida con contraseña**.

---

## 0. Resumen de decisiones tomadas

| Tema | Decisión |
|------|----------|
| Flotas | **Backend real en Supabase** (tablas `fleets` y `devices`), no mockup ni localStorage. |
| Ocultar variables | En la **pantalla principal (home)** no se muestra ninguna variable/URL/credencial. Las variables se editan en **Configuración**, protegida con **contraseña**. |
| Código de dispositivo | Cada dispositivo tiene un **código propio guardado en la base de datos**. El sistema **pide ingresar el código** y lo **compara contra la BD** para registrarlo/activarlo. |
| Meta general | Reducir todo lo "manual": auto-registro por código, auto-asignación de telemetría a la flota, estado online/offline automático. |

---

## 1. Diagnóstico del estado actual (lo que hay que corregir)

Problemas detectados hoy que hacen ver el proyecto como "manual" o inseguro:

1. **Credenciales quemadas en el código**
   - `src/pages/Index.tsx:150-151` → usuario y contraseña MQTT en texto plano.
   - `src/components/ConnectionForm.tsx:132` → la contraseña real aparece como *placeholder*.
2. **La pantalla de Configuración expone todo**
   - Muestra la URL de Supabase (`Index.tsx` ~2559) y el host MQTT.
   - Tarjeta **"Variables esperadas"** que lista todos los `VITE_*` (`Index.tsx:2578-2613`).
3. **No existe concepto de flota ni de dispositivo registrado**
   - Los "vehículos" se infieren de la telemetría cruda (`vehicle_id`) — no hay alta, ni código, ni agrupación.
4. **Configuración 100% manual**
   - Para agregar un dispositivo hay que editar `.env` o el código → esto es lo que la universidad marcó como "muy manual".
5. **Supabase solo de lectura**
   - `src/lib/supabaseRest.ts` solo hace `GET` de 5 tablas. No hay escritura (alta de flotas/dispositivos).

---

## 2. Modelo de datos nuevo en Supabase (backend real)

Crear dos tablas nuevas + relación con la telemetría existente.

### 2.1 Tabla `fleets` (flotas)
| Columna | Tipo | Notas |
|---------|------|-------|
| `id` | uuid PK | `default gen_random_uuid()` |
| `name` | text | nombre de la flota (ej. "Flota Norte") |
| `description` | text null | opcional |
| `created_at` | timestamptz | `default now()` |

### 2.2 Tabla `devices` (dispositivos)
| Columna | Tipo | Notas |
|---------|------|-------|
| `id` | uuid PK | `default gen_random_uuid()` |
| `code` | text **UNIQUE** | **el código propio del dispositivo** (lo que el usuario ingresa) |
| `fleet_id` | uuid FK → `fleets.id` | a qué flota pertenece |
| `vehicle_id` | text null | vincula con `telemetry_raw.vehicle_id` para traer telemetría |
| `alias` | text null | nombre legible (ej. "Camión 01") |
| `status` | text | `activo` / `inactivo` |
| `registered_at` | timestamptz | `default now()` |

### 2.3 Relaciones
- `devices.fleet_id` → `fleets.id`
- `devices.vehicle_id` → se usa para cruzar con `telemetry_raw`, `sessions`, etc. (ya existentes).

### 2.4 Seguridad (RLS)
- Seguir el patrón de `supabase/historical_read_access.sql`.
- **Lectura** (`select`) para `anon`: OK en flotas/dispositivos (igual que hoy).
- **Escritura** (`insert`/`update`/`delete`): **solo rol autenticado**, nunca `anon` ni `service_role` desde el frontend.
- Nuevo archivo SQL sugerido: `supabase/fleets_devices.sql`.

**Checklist BD:**
- [ ] Crear tabla `fleets`
- [ ] Crear tabla `devices` con `code` UNIQUE
- [ ] FK `devices.fleet_id → fleets.id`
- [ ] Policies RLS de lectura para `anon`
- [ ] Policies RLS de escritura solo para usuarios autenticados
- [ ] Script `supabase/fleets_devices.sql` versionado en el repo
- [ ] Cargar datos semilla (2-3 flotas, algunos dispositivos con código) para la demo

---

## 3. Registro y validación de dispositivos por código (automatización clave)

Este es el corazón de "dejar de ser manual".

### 3.1 Flujo esperado
1. El usuario abre "Flotas" → **"Agregar dispositivo"**.
2. El sistema **pide el código** del dispositivo.
3. Se hace una consulta a Supabase: `GET devices?code=eq.<codigo>`.
4. **Comparación contra la BD:**
   - Si el código **existe** → se asocia/activa el dispositivo y se muestra en la flota.
   - Si **no existe** → mensaje de error ("Código no reconocido").
5. (Opción) Auto-vincular el `vehicle_id` de la telemetría entrante con ese código.

### 3.2 Qué construir
- Función nueva en `src/lib/supabaseRest.ts`: `findDeviceByCode(config, code)`.
- Función nueva: `assignDeviceToFleet(...)` / `updateDeviceStatus(...)` (escritura con auth).
- UI de ingreso de código con validación y feedback (toast de éxito/error).

**Checklist registro por código:**
- [ ] `findDeviceByCode()` en `supabaseRest.ts`
- [ ] Validación contra la tabla `devices`
- [ ] Manejo de error "código no encontrado"
- [ ] Feedback visual (toast/estado)
- [ ] (Opción) auto-vinculación `vehicle_id` ↔ `code`

---

## 4. Gestión de flotas (CRUD) en el panel

Nueva sección en el sidebar: **"Flotas"**.

- Listar flotas con su número de dispositivos.
- **Crear** flota (nombre + descripción).
- **Editar** / **eliminar** flota.
- Ver dispositivos por flota, cada uno con su **código**, alias y **estado online/offline automático**.
- **Agregar dispositivo** (flujo del punto 3).
- Filtrar el **Monitor** por flota seleccionada.

**Archivos afectados:**
- `src/pages/Index.tsx` → nuevo `SectionKey` `'flotas'` + item de sidebar + render de la sección.
- Nuevo componente sugerido: `src/components/FleetManager.tsx`.
- `src/lib/supabaseRest.ts` → `fetchFleets`, `fetchDevicesByFleet`, `createFleet`, etc.

**Checklist flotas:**
- [ ] Sección "Flotas" en el sidebar
- [ ] Listado de flotas (con conteo de dispositivos)
- [ ] Crear flota
- [ ] Editar / eliminar flota
- [ ] Listar dispositivos por flota
- [ ] Estado online/offline por dispositivo (automático desde telemetría)
- [ ] Filtro de Monitor por flota

---

## 5. Ocultar variables + Configuración protegida por contraseña

### 5.1 Pantalla principal (home)
- **Quitar toda exposición** de: URL de Supabase, host/puerto MQTT, nombres de variables `VITE_*`, usuario/contraseña.
- Reemplazar detalles técnicos por indicadores genéricos (ej. "Conectado" / "Sin conexión").

### 5.2 Sección "Configuración" protegida
- Agregar una **puerta de contraseña** (password gate) antes de mostrar la configuración.
- Solo tras ingresar la contraseña correcta se puede **ver/editar** las variables (host, credenciales, topic, Supabase).
- Mantener el formulario de conexión **dentro** de esa zona protegida.

### 5.3 Limpieza de exposición
- Eliminar la tarjeta **"Variables esperadas"** (`Index.tsx:2578-2613`) o moverla a la zona protegida.
- Quitar la URL de Supabase de cualquier vista pública.

**Checklist ocultar/config:**
- [ ] Home sin ninguna variable/credencial/URL visible
- [ ] Password gate para la sección Configuración
- [ ] Formulario de conexión solo accesible tras la contraseña
- [ ] Tarjeta "Variables esperadas" removida o protegida
- [ ] Indicadores genéricos de estado en home

### 5.4 ⚠️ Decisión pendiente: ¿dónde vive la contraseña de Configuración?
Opciones (elegir una — ver sección 9):
- **(A) Simple**: una contraseña fija en variable de entorno (`VITE_CONFIG_PASSWORD`). Rápido, pero visible en el bundle.
- **(B) Recomendada**: usar **Supabase Auth** (login con email/clave). La config solo se ve autenticado. Más "profesional" para la universidad.
- **(C) Intermedia**: contraseña guardada (hasheada) en una tabla y validada vía función.

---

## 6. Seguridad y limpieza de código (obligatorio)

- [ ] Quitar `DEMO_MQTT_USERNAME` / `DEMO_MQTT_PASSWORD` de `Index.tsx:150-151`.
- [ ] Quitar la contraseña real del placeholder en `ConnectionForm.tsx:132`.
- [ ] Mover cualquier secreto a `.env.local` (ya está en `.gitignore`).
- [ ] Confirmar que **nunca** se usa `SUPABASE_SERVICE_ROLE_KEY` en el frontend.
- [ ] **Rotar** la contraseña `Noviembre0824@` (quedó en el historial de git).
- [ ] Revisar que `.env.local` no esté commiteado.

---

## 7. Automatizaciones extra (para reforzar el "no es manual")

Puntos que ayudan a que la universidad vea un sistema automático, no operado a mano:

- [ ] **Auto-descubrimiento**: si llega telemetría de un `vehicle_id` con código conocido, se marca activo solo.
- [ ] **Estado online/offline automático** por última telemetría (ya hay base: `isVehicleOnline`).
- [ ] **Alertas automáticas** de somnolencia (ya existe lógica en `Index.tsx`) → dejarlas asociadas a flota/dispositivo.
- [ ] **Reportes automáticos** por flota (ya existe `reportExport.ts`; extender a "por flota").

---

## 8. Checklist maestro (lista de todo)

**Base de datos**
- [ ] Tabla `fleets`
- [ ] Tabla `devices` (código único)
- [ ] Policies RLS (lectura anon / escritura autenticada)
- [ ] Script SQL versionado + datos semilla

**Backend de acceso (supabaseRest.ts)**
- [ ] `fetchFleets`, `fetchDevicesByFleet`
- [ ] `findDeviceByCode` (validación por código)
- [ ] `createFleet`, `updateFleet`, `deleteFleet`
- [ ] `assignDeviceToFleet` / `updateDeviceStatus`

**UI Flotas**
- [ ] Sección "Flotas" en sidebar
- [ ] CRUD de flotas
- [ ] Alta de dispositivo por código
- [ ] Estado online/offline por dispositivo
- [ ] Filtro de Monitor por flota

**Ocultar variables / Config protegida**
- [ ] Home sin variables/credenciales/URL
- [ ] Password gate en Configuración
- [ ] Formulario de conexión protegido
- [ ] "Variables esperadas" removida/protegida

**Seguridad**
- [ ] Quitar credenciales quemadas (Index.tsx, ConnectionForm.tsx)
- [ ] Rotar contraseña expuesta
- [ ] Confirmar no service_role en frontend

**Automatización**
- [ ] Auto-descubrimiento por código
- [ ] Estado online/offline automático
- [ ] Alertas y reportes por flota

---

## 9. Orden sugerido de implementación (fases)

1. **Fase 1 — Base de datos**: crear `fleets` + `devices` + RLS + semilla. (Sin esto, nada del resto funciona.)
2. **Fase 2 — Lectura de flotas**: `fetchFleets` / `fetchDevicesByFleet` + sección "Flotas" solo lectura.
3. **Fase 3 — Registro por código**: `findDeviceByCode` + alta de dispositivo validando contra la BD.
4. **Fase 4 — CRUD de flotas**: crear/editar/eliminar (requiere auth de escritura).
5. **Fase 5 — Ocultar variables + password gate** en Configuración.
6. **Fase 6 — Limpieza de seguridad** (credenciales quemadas, rotación).
7. **Fase 7 — Automatizaciones** (auto-descubrimiento, estado, reportes por flota).

---

## 10. Decisiones pendientes antes de codear

1. **Contraseña de Configuración**: ¿opción A, B o C del punto 5.4? (Recomiendo **B: Supabase Auth**.)
2. **Escritura en Supabase**: para crear flotas/dispositivos hace falta autenticación. ¿Usamos Supabase Auth (login) o una función/edge protegida?
3. **Vínculo código ↔ vehículo**: ¿el `code` del dispositivo *es* el `vehicle_id` de la telemetría, o son campos distintos que se mapean?
4. **Semilla de datos**: ¿cuántas flotas/dispositivos de ejemplo quieres para la demo?
