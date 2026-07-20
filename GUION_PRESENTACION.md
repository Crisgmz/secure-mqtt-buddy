# Guion de presentación — SomnoAlert

## Sistema de gestión de flotas para monitoreo de somnolencia

> Guion para presentar los avances a la profesora. Incluye qué decir, qué mostrar
> en pantalla y respuestas a posibles preguntas.
> Duración estimada: 8–12 minutos.

---

## 1. Apertura (30 seg)

> "Buenas, profesora. Le voy a mostrar los avances de SomnoAlert. En la entrega
> anterior el sistema funcionaba, pero era **muy manual**: los dispositivos se
> configuraban a mano y no había forma de administrar flotas. Rehicimos esa parte
> para convertirlo en un **sistema real de gestión de flotas**, con base de datos,
> registro de dispositivos por código y configuración protegida."

**Idea clave a transmitir:** pasamos de un panel manual a un sistema automatizado y multi-flota.

---

## 2. El problema que resolvimos (1 min)

Antes:
- Para dar de alta un dispositivo había que **editar archivos de configuración o código**.
- No existía el concepto de **flota**; los vehículos solo se "adivinaban" desde la telemetría.
- La pantalla **exponía datos técnicos y credenciales** (usuario, contraseña, URLs, variables).

Ahora:
- Los dispositivos se **registran por un código** que se valida contra la base de datos.
- Las **flotas se administran desde la app** (crear, ver, eliminar).
- La configuración técnica está **protegida con contraseña** y **nada sensible queda expuesto**.

---

## 3. Arquitectura en una frase (30 seg)

> "El sistema tiene tres capas: **tiempo real** por MQTT, una **base de datos** en la
> nube (Supabase) con las flotas y dispositivos, y este **panel web** que une todo.
> Todo lo sensible queda del lado protegido."

**Diagrama mental para dibujar en pizarra si preguntan:**

```
[ Dispositivos ] --MQTT--> [ Panel Web ] <--REST--> [ Base de datos (flotas/dispositivos) ]
     (telemetría)            (React)                    (Supabase)
```

---

## 🧭 Ruta de navegación — dónde hacer clic para mostrar cada cosa

### Dónde está cada sección
Todo se navega desde el **menú lateral izquierdo**. De arriba a abajo:

> **Monitor · Alertas · Sesiones · Conductores · Flotas · Histórico · Configuración**

### Orden recomendado del recorrido (sigue este orden exacto)

1. **Monitor** — es lo primero que se ve al entrar. Muestra que no hay variables/credenciales.
2. Menú → **Flotas** — muéstralo en **modo solo lectura**. Di: *"Un usuario normal solo
   consulta; no ve botones para modificar."*
3. Menú → **Configuración** — aparece la pantalla de contraseña → escribe `somnoalert2024`
   → **Desbloquear**. *"Aquí se activa el modo administrador."*
4. Menú → **Flotas** (vuelve) — ahora **sí aparecen** los botones **Nueva flota** y
   **Agregar dispositivo** (arriba a la derecha).
   - **Agregar dispositivo** → escribe `SA-8814` → **Validar** → elige flota → **Registrar** *(éxito)*.
   - **Agregar dispositivo** → escribe `XXX-000` → **Validar** → sale *"Código no reconocido"* *(error)*.
   - **Nueva flota** → nombre + descripción → **Crear**.
5. Menú → **Histórico** — usa el selector **Flota** → botón **Excel** o **PDF** *(reporte por flota)*.
6. Menú → **Configuración** → botón **Bloquear configuración** → vuelve a **Flotas** para
   mostrar que los botones desaparecieron.

### Tabla rápida: qué mostrar → dónde ir

| Qué mostrar | Dónde hacer clic | Qué señalar / decir |
|---|---|---|
| No se exponen variables | Menú → **Monitor** | Solo indicadores de estado, sin URLs ni contraseñas |
| Flotas y dispositivos | Menú → **Flotas** | Código, vehículo y estado "En línea" |
| Protección con contraseña | Menú → **Configuración** | Pide contraseña antes de mostrar nada técnico |
| Desbloquear modo admin | Configuración → `somnoalert2024` → **Desbloquear** | Se habilitan las acciones |
| Registro por código (éxito) | Flotas → **Agregar dispositivo** | `SA-8814` → Validar → Registrar |
| Registro por código (error) | Flotas → **Agregar dispositivo** | `XXX-000` → "Código no reconocido" |
| Crear flota | Flotas → **Nueva flota** | Nombre → Crear |
| Auto-detección | Menú → **Flotas** | Tarjeta "Dispositivos detectados sin registrar" (si hay) |
| Reportes por flota | Menú → **Histórico** | Selector de flota → **Excel** / **PDF** |
| Bloquear de nuevo | Configuración → **Bloquear configuración** | Todo vuelve a ocultarse |

> ⚠️ **Clave para que no falle en vivo:** los botones **Nueva flota** y **Agregar
> dispositivo** solo aparecen **después de desbloquear** el modo administrador en
> Configuración. Por eso el recorrido **desbloquea primero** (paso 3) y luego vuelve a Flotas.

---

## 4. DEMO EN VIVO (5–6 min) — el corazón de la presentación

> Antes de empezar: ten la app corriendo (`npm run dev`) y la base de datos con las
> flotas de ejemplo ya cargadas.
>
> 🔑 **Recuerda el orden:** primero desbloquea el modo admin en **Configuración**, y
> recién ahí aparecen los botones para registrar dispositivos y crear flotas (ver la
> "Ruta de navegación" de arriba).

### Paso 1 — Vista general (Monitor)
- **Ir a:** menú lateral → **Monitor** (es lo que se ve al entrar).
- **Decir:** "Esta es la vista operativa. Fíjese que **no aparece ninguna URL,
  contraseña ni variable técnica** — solo indicadores de estado."

### Paso 2 — Sección Flotas en modo solo lectura
- **Ir a:** menú lateral → **Flotas**.
- **Decir:** "Aquí están las flotas y sus dispositivos. Cada dispositivo tiene su
  **código propio**, su vehículo y su estado **en línea / sin señal**, que se calcula
  **automáticamente** según la telemetría que llega."
- **Señalar:** el dispositivo que está "En línea" (vinculado al vehículo real) y que
  **no hay botones para modificar** — un usuario normal solo consulta.

### Paso 3 — Desbloquear el modo administrador
- **Ir a:** menú lateral → **Configuración** → aparece la pantalla de contraseña.
- **Decir:** "Toda la parte técnica está **detrás de una contraseña**. Un usuario normal
  no ve ni puede tocar nada de esto."
- **Hacer:** escribir `somnoalert2024` → **Desbloquear**. "Ahora entré como administrador."

### Paso 4 — Registrar un dispositivo por código
- **Ir a:** menú lateral → **Flotas** (ahora aparecen los botones de administración).
- **Decir:** "Antes esto se hacía a mano. Ahora se registra por código."
- **Hacer:** botón **Agregar dispositivo** → escribir `SA-8814` → **Validar** → elegir
  flota → **Registrar**. "El sistema **valida el código contra la base de datos**."
- **Mostrar el error:** **Agregar dispositivo** → escribir `XXX-000` → **Validar** →
  aparece "Código no reconocido". "Así evitamos registrar dispositivos que no existen."

### Paso 5 — Crear una flota
- **Hacer:** en **Flotas**, botón **Nueva flota** → nombre y descripción → **Crear**.
- **Decir:** "Las flotas se crean desde la interfaz y se guardan en la base de datos."

### Paso 6 — Reportes por flota
- **Ir a:** menú lateral → **Histórico** → elegir una **flota** en el selector →
  exportar **Excel** o **PDF**.
- **Decir:** "Los reportes se pueden generar **por flota**, con su columna de flota
  y los datos del período."

### Paso 7 (opcional) — Volver a bloquear
- **Ir a:** menú lateral → **Configuración** → botón **Bloquear configuración**.
- **Decir:** "Y vuelvo a ocultarlo todo." Regresa a **Flotas** para mostrar que los
  botones de administración desaparecieron.

---

## 5. Cómo respondimos al "muy manual" (1 min)

Puntos concretos de automatización (menciónalos explícitamente):
1. **Registro por código validado** contra la base de datos (ya no se edita código).
2. **Estado online/offline automático** según la telemetría recibida.
3. **Auto-detección**: si llega telemetría de un vehículo **no registrado**, el sistema
   lo detecta solo y lo muestra para registrarlo.
4. **Reportes automáticos por flota**.

---

## 6. Seguridad (1 min)

> "También reforzamos la seguridad."

- Quitamos las **credenciales que estaban escritas en el código**.
- La configuración técnica quedó **protegida con contraseña**.
- Verificamos que la contraseña **ya no aparece en el archivo publicado** (el build).
- Nada de lo sensible se muestra en la pantalla principal.

---

## 7. Cierre (30 seg)

> "En resumen: SomnoAlert pasó de ser un panel manual a un **sistema de gestión de
> flotas** — con base de datos, registro de dispositivos por código, configuración
> protegida y reportes por flota. Documentamos todo en un **PRD** y una **guía técnica**.
> El siguiente paso sería reemplazar la contraseña por un login de usuarios real."

---

## 8. Posibles preguntas de la profesora (y cómo responder)

**¿Dónde se guardan las flotas y los dispositivos?**
> En una base de datos en la nube (Supabase). Hay dos tablas: `fleets` y `devices`,
> relacionadas entre sí.

**¿Cómo sabe el sistema si un código es válido?**
> Al escribir el código, se hace una consulta a la base de datos. Si el código existe
> en la tabla de dispositivos, se acepta; si no, se rechaza con un mensaje de error.

**¿Cómo se conecta cada dispositivo con su telemetría?**
> Cada dispositivo tiene un `vehicle_id` que lo enlaza con los datos que llegan por
> MQTT. Por eso el estado "en línea" se actualiza solo.

**¿Por qué la configuración pide contraseña?**
> Para que solo un administrador pueda ver o cambiar las conexiones y variables.
> Un usuario común no tiene acceso a nada técnico.

**¿Qué falta / qué mejorarían?**
> Reemplazar la contraseña por un inicio de sesión con usuarios reales (autenticación),
> para tener control por usuario y no una sola clave.

**¿Es seguro tener las claves en el navegador?**
> Las credenciales sensibles ya no están en el código ni en el archivo publicado.
> Para máxima seguridad, el siguiente paso es mover las conexiones a un servidor
> intermedio, pero para esta etapa el enfoque protegido ya cumple.

---

## 9. Checklist antes de presentar

- [ ] App corriendo (`npm run dev`).
- [ ] Base de datos con las flotas de ejemplo cargadas.
- [ ] Snippet de permisos DEMO ejecutado en Supabase (para crear/registrar).
- [ ] Saber la contraseña de administrador (`somnoalert2024` o la que hayas puesto).
- [ ] Tener a mano un código válido (`SA-8814`) y uno inválido (`XXX-000`) para la demo.
- [ ] Documentos `PRD.md` y `GUIA_MEJORAS.md` abiertos por si los pide.
