# Poker Cash Tracker — Prompt de Planning

## 1. Objetivo

Software web mobile-first para trackear entradas de dinero en partidas de poker cash entre amigos. Cualquier usuario puede crear una sesión y se convierte en admin de esa partida. Solo el admin gestiona las compras, los jugadores confirman desde su celu (con notificación push), y al cerrar la partida el sistema optimiza las transferencias mínimas entre todos.

## 2. Stack tecnológico

- **Frontend:** HTML + CSS + JS vanilla (o Svelte si se prefiere algo más estructurado pero igual de liviano)
- **Backend:** Firebase
  - Firestore (base de datos en tiempo real, sin servidor propio)
  - Firebase Auth (email + contraseña)
  - Firebase Hosting (para deploy)
- **Sin app nativa:** web app responsive que funciona en cualquier navegador de celular

## 3. Funcionalidades

### 3.1 Sistema de usuarios
- Registro con email + contraseña
- Login
- Perfil básico (nombre de usuario, foto opcional)
- Los usuarios registrados pueden:
  - Crear sesiones
  - Ser agregados a sesiones (reciben notificaciones push)
  - Confirmar sus compras desde el celu
- Los jugadores **invitados (sin registro)** son solo un nombre que el admin carga al crear la sesión — no tienen cuenta, no reciben push, el admin gestiona todo por ellos

### 3.2 Gestión de jugadores
- **Jugadores registrados:** se dan de alta ellos mismos (nombre, email, contraseña). Quedan guardados para futuras partidas
- **Jugadores invitados:** el admin los crea al vuelo (solo un nombre visible). No persisten globalmente, solo existen dentro de la sesión
- Al crear una sesión, el admin puede mezclar ambos tipos

### 3.3 Sesiones de poker
- **Cualquier usuario registrado** puede crear una sesión desde su celular
- Al crear: nombre opcional, selecciona jugadores registrados + agrega jugadores invitados (solo nombre)
- El creador es automáticamente el **admin de esa sesión**
- Estado: `active` | `closed`
- **Multiples sesiones activas simultáneas** — cada jugador ve en su dashboard las sesiones en las que participa
- Historial de sesiones anteriores visibles para los participantes

### 3.4 Tracking de compras (buy-ins)
- Solo el **admin de la sesión** puede agregar o quitar compras
- **Solo dinero directo (ARS)** — las fichas se manejan físicamente en la mesa, el app no trackea fichas
- Cada compra registra:
  - Jugador
  - Monto en ARS (cuánta plata metió)
  - Timestamp
  - Estado: `pending` (esperando confirmación), `confirmed`, `rejected`, o `cancelled`
- El admin ve el estado de todas las confirmaciones de su sesión
- Rebuy = simplemente otra compra al mismo jugador

### 3.5 Confirmaciones con notificación push
- Cuando el admin registra una compra:
  - **Jugador registrado:** recibe notificación push (FCM). Al abrir la app ve "Tenés una compra pendiente de confirmar: $XXXX". Acepta o rechaza. Si rechaza → alerta al admin
  - **Jugador invitado:** no hay notificación ni confirmación — la compra queda directamente como `confirmed` (el admin la gestiona)
- Histórico de confirmaciones visibles para el admin

### 3.6 Visualización en tiempo real
- El admin y los jugadores registrados pueden ver en la app:
  - Tabla con todos los jugadores (registrados + invitados) y sus montos
  - Total de pozo acumulado
  - Quién confirmó (✅) y quién no (⏳)
- Los datos se actualizan en tiempo real (Firestore realtime listeners)

### 3.7 Cierre de sesión y liquidación
- El admin inicia el cierre de la sesión
- **Paso 1: Cash-outs.** El admin ingresa cuánto se lleva cada jugador (su stack final en pesos, ya que es 1:1 con fichas físicas). Si alguien no está presente, cualquiera puede ver y el admin lo carga.
- **Paso 2: Cálculo de netos.** Neto = cash_out - total_buyins. Positivo = ganó (acreedor), negativo = perdió (deudor).
- **Paso 3: Algoritmo de liquidación óptima (mínimas transferencias):**
  - Ordenar deudores (neto negativo) y acreedores (neto positivo)
  - Greedy: el deudor más grande paga al acreedor más grande, y así sucesivamente
  - Resultado: **cantidad mínima de transferencias** posibles
- Mostrar resultado claro: "Juan le tiene que transferir $5000 a Pedro y $2000 a María"
- Opción de marcar cada transferencia como "pagada"

### 3.8 Roles y permisos
- **Admin (creador de la sesión):** agrega/quita compras, ingresa cash-outs al cierre, finaliza sesión
- **Jugadores registrados:** ven datos en tiempo real de las sesiones donde participan, confirman sus compras, ven liquidación
- **Jugadores invitados:** no tienen acceso a la app — el admin gestiona todo por ellos. Aparecen en la tabla y en la liquidación
- Los roles son **por sesión** — cada sesión tiene su propio admin (quien la creó)
- No hay super-admin global

## 4. Reglas de negocio

- No se puede eliminar una compra ya confirmada (solo el admin puede anularla, dejando registro con motivo)
- No se puede cerrar una sesión con compras pendientes de confirmar (válido solo para jugadores registrados)
- Las compras de jugadores invitados se confirman automáticamente
- Un jugador registrado solo ve sus propias confirmaciones pendientes, pero ve la tabla general de su sesión
- El historial de sesiones es visible solo para los participantes registrados de esa sesión
- Un jugador registrado puede estar en múltiples sesiones activas simultáneas

## 5. Flujo de usuario completo

1. **Usuario abre la app** → login/registro
2. **Dashboard:** ve lista de sesiones activas donde participa. Botón "Nueva partida"
3. **Crea una partida:** selecciona jugadores registrados + escribe nombres de invitados. Pone nombre opcional → se crea la sesión, él es admin
4. **Durante la partida (admin):** agrega compras. Si el jugador es registrado → notificación push. Si es invitado → queda confirmada automáticamente
5. **Durante la partida (jugador registrado):** recibe push, abre la app, confirma/rechaza. Ve la tabla con todos los montos
6. **Jugador invitado:** no usa la app. El admin le avisa en persona. Su nombre aparece en la tabla igual
7. **Cierre:** admin ingresa cash-out de cada jugador → sistema calcula netos → muestra transferencias mínimas
8. **Post-partida:** los registrados ven la liquidación en la app. Marcan transferencias como pagadas
9. **Historial:** cualquier participante registrado puede ver sesiones pasadas y sus liquidaciones

## 6. Pantallas (vistas)

### 6.1 Auth
- Login
- Registro

### 6.2 Home / Dashboard
- Lista de **sesiones activas** en las que participa el usuario (como admin o jugador)
  - Cada ítem muestra: nombre de sesión, fecha, cantidad de jugadores, quién es el admin
  - Tap → entra al detalle de esa sesión
- Botón "Nueva partida" → formulario para crear sesión
- Acceso a historial de sesiones anteriores

### 6.3 Sesión activa (admin)
- Lista de jugadores con montos
- Botón "Agregar compra" → modal/formulario
- Selector de jugador + monto
- Indicador de confirmaciones (pendiente ✅ / ❌)
- Botón "Finalizar sesión"

### 6.4 Sesión activa (jugador registrado)
- Misma tabla visible (incluye jugadores invitados)
- Botón "Confirmar compra" si tiene compras pendientes
- Lista de compras pendientes con botón confirmar/rechazar

### 6.5 Liquidación
- Resultado del algoritmo: tabla de transferencias sugeridas
- Checkboxes o botones para marcar como pagado
- Resumen: "Todos saldados" cuando esté completo

### 6.6 Historial
- Lista de sesiones pasadas
- Al hacer clic: detalle de la sesión + liquidación

## 7. Modelo de datos (Firestore)

```
users/{userId}
  - email: string
  - displayName: string
  - createdAt: timestamp
  - fcmToken: string (para notificaciones push)

sessions/{sessionId}
  - name: string (opcional)
  - createdAt: timestamp
  - closedAt: timestamp (null si activa)
  - status: "active" | "closed"
  - createdBy: userId
  - players: [ (map) ]
      - userId: string | null (null si es invitado)
      - displayName: string
  - totalPot: number

buyins/{buyinId}
  - sessionId: string
  - playerId: string (userId del registrado, o id temporal del invitado)
  - playerDisplayName: string (para mostrarlo siempre)
  - amount: number (ARS)
  - createdAt: timestamp
  - status: "pending" | "confirmed" | "rejected" | "cancelled"
  - confirmedAt: timestamp
  - addedBy: userId (admin)
  - cancelReason: string (si fue cancelada)

cashouts/{cashoutId}
  - sessionId: string
  - playerId: string
  - amount: number (ARS, stack final)
  - createdAt: timestamp
  - addedBy: userId (admin)

settlements/{settlementId}
  - sessionId: string
  - fromPlayerId: string
  - toPlayerId: string
  - amount: number
  - status: "pending" | "paid"
```

## 8. Decisiones tomadas

- [x] **Múltiples sesiones activas simultáneas** — cualquiera puede crear una desde su celu
- [x] **Solo dinero directo (ARS)** — sin trackeo de fichas, se manejan físicamente en la mesa
- [x] **Admin = creador de la sesión** — no hay admin global, cada sesión tiene su propio admin
- [x] **Notificaciones push** — vía Firebase Cloud Messaging
- [x] **Moneda fija en ARS** — sin selector de moneda
- [x] **Sin valor de fichas** — 1 peso = 1 ficha, las fichas no se trackean en el app
- [x] **Rebuy habilitado** — es simplemente otra compra al mismo jugador
- [x] **Jugadores invitados (sin registro)** — el admin los crea al vuelo con solo un nombre. No tienen acceso a la app, no hay confirmaciones. Aparecen en tabla y liquidación

## 9. Priorización (sugerida)

### MVP (Fase 1)
- Auth (email + contraseña)
- CRUD de jugadores registrados (persisten entre sesiones)
- Jugadores invitados (solo nombre, sin cuenta)
- Múltiples sesiones activas simultáneas
- Admin agrega/quita compras + tabla en tiempo real
- Confirmación del jugador registrado con **notificaciones push**
- Confirmación automática para invitados
- Cash-outs al cierre + liquidación óptima
- Responsive mobile-first

### Fase 2
- Rechazo de compra + notificación al admin
- Marcar transferencias como pagadas
- Historial de sesiones con detalle

### Fase 3
- Moderación/edición de compras confirmadas
- Estadísticas por jugador (histórico de ganancias/pérdidas)
- Exportación de resultados
- Tema oscuro

## 10. Estado de implementación — 01/08/2026

Las siguientes decisiones ya están aplicadas al código y prevalecen sobre el texto histórico de este prompt:

- `users/{userId}` es privado e incluye email y token FCM. El selector usa `publicProfiles/{userId}`, limitado a `displayName`.
- Los invitados guardan un `playerId` único además de su nombre; por eso dos invitados con el mismo nombre se liquidan por separado.
- Solo el admin crea buy-ins y cash-outs. El jugador registrado solo puede confirmar o rechazar su propia compra pendiente.
- Las compras rechazadas y canceladas no integran el pozo ni la liquidación.
- Los cash-outs se reemplazan atómicamente mientras la sesión está activa y se pueden editar antes de cerrar.
- El cierre valida que no haya compras pendientes y que el total de cash-outs coincida con el pozo confirmado; luego guarda settlements y cierra la sesión en una única transacción.
- Tras el cierre no se admiten cambios en buy-ins ni cash-outs. Un settlement solo puede marcarse pagado por admin, pagador o receptor.
- FCM muestra mensajes tanto en segundo plano como con la app abierta.
