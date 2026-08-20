# Poker Cash Tracker — Prompt de Planning

## 1. Objetivo

Software web mobile-first para trackear entradas de dinero en partidas de poker cash entre amigos. Cualquier usuario puede crear una sesión y se convierte en admin de esa partida. Cada jugador registrado carga desde su celular únicamente sus propias compras; el admin las confirma o rechaza. Al cerrar la partida el sistema optimiza las transferencias mínimas entre todos.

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
  - Cargar sus propias compras y ver si el admin las confirma desde el celu
- Los jugadores **invitados (sin registro)** son solo un nombre que el admin carga al crear la sesión — no tienen cuenta, no reciben push, el admin gestiona todo por ellos

### 3.2 Gestión de jugadores
- **Jugadores registrados:** se dan de alta ellos mismos (nombre, email, contraseña). Quedan guardados para futuras partidas
- **Jugadores invitados:** el admin los crea al vuelo (solo un nombre visible). No persisten globalmente, solo existen dentro de la sesión
- Al crear una sesión, el admin puede mezclar ambos tipos
- Mientras la sesión está activa, el admin puede agregar jugadores registrados o invitados que lleguen tarde o no hayan sido anunciados

### 3.3 Sesiones de poker
- **Cualquier usuario registrado** puede crear una sesión desde su celular
- Al crear: nombre opcional, selecciona jugadores registrados + agrega jugadores invitados (solo nombre)
- El creador es automáticamente el **admin de esa sesión**
- Al crearla, se sortea un lugar único para cada jugador, numerado del 1 al total
- Cada jugador inicial recibe automáticamente una entrada base confirmada de $4.000
- Un jugador agregado durante la partida recibe un lugar aleatorio dentro del nuevo orden, pero no recibe la entrada base automática
- Estado: `active` | `closed`
- **Multiples sesiones activas simultáneas** — cada jugador ve en su dashboard las sesiones en las que participa
- Historial de sesiones anteriores visibles para los participantes

### 3.4 Tracking de compras (buy-ins)
- Un **jugador registrado** puede cargar compras únicamente para sí mismo
- El **admin de la sesión** confirma, rechaza o anula compras; también registra las compras de jugadores invitados
- **Solo dinero directo (ARS)** — las fichas se manejan físicamente en la mesa, el app no trackea fichas
- Cada compra registra:
  - Jugador
  - Monto en ARS (cuánta plata metió)
  - Timestamp
  - Estado: `pending` (esperando confirmación), `confirmed`, `rejected`, o `cancelled`
- El admin ve y resuelve el estado de todas las solicitudes de compra de su sesión
- Rebuy = simplemente otra compra al mismo jugador

### 3.5 Confirmaciones con notificación push
- Cuando un jugador registrado carga una compra para sí mismo:
  - **Admin:** recibe notificación push (FCM). Al abrir la app ve "Tenés una compra pendiente de confirmar: $XXXX". La acepta o rechaza. Si la rechaza → alerta al jugador
  - **Jugador invitado:** no hay notificación ni confirmación — la compra queda directamente como `confirmed` (el admin la gestiona)
- Histórico de confirmaciones visibles para el admin

### 3.6 Visualización en tiempo real
- El admin y los jugadores registrados pueden ver en la app:
  - Tabla con todos los jugadores (registrados + invitados) y sus montos
  - Total de pozo acumulado
  - Entrada promedio entre jugadores con compras confirmadas, sin contar jugadores que todavía están en $0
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
- **Admin (creador de la sesión):** confirma, rechaza o anula compras; registra compras de invitados, ingresa cash-outs al cierre y finaliza sesión
- **Jugadores registrados:** cargan solo sus propias compras, ven su estado y los datos en tiempo real de las sesiones donde participan, y ven la liquidación
- **Jugadores invitados:** no tienen acceso a la app — el admin gestiona todo por ellos. Aparecen en la tabla y en la liquidación
- Los roles son **por sesión** — cada sesión tiene su propio admin (quien la creó)
- No hay super-admin global

## 4. Reglas de negocio

- No se puede eliminar una compra ya confirmada (solo el admin puede anularla, dejando registro con motivo)
- No se puede cerrar una sesión con solicitudes de compra pendientes de confirmar por el admin (válido solo para jugadores registrados)
- Las compras de jugadores invitados se confirman automáticamente
- Un jugador registrado solo puede cargar y consultar sus propias solicitudes de compra, pero ve la tabla general de su sesión
- El historial de sesiones es visible solo para los participantes registrados de esa sesión
- Un jugador registrado puede estar en múltiples sesiones activas simultáneas

## 5. Flujo de usuario completo

1. **Usuario abre la app** → login/registro
2. **Dashboard:** ve lista de sesiones activas donde participa. Botón "Nueva partida"
3. **Crea una partida:** selecciona jugadores registrados + escribe nombres de invitados. Pone nombre opcional → se crea la sesión, él es admin, se sortean los lugares y se carga la entrada base
4. **Durante la partida (admin):** puede agregar jugadores tardíos; además recibe solicitudes de compra de los registrados y las confirma/rechaza. Para invitados carga la compra, que queda confirmada automáticamente
5. **Durante la partida (jugador registrado):** carga una compra solo para sí mismo, el admin recibe una push y luego ve si fue confirmada o rechazada. Ve la tabla con todos los montos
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
- Lugar sorteado de cada jugador y botón para agregar jugadores durante la partida
- Botón "Agregar compra de invitado" → modal/formulario
- Selector de jugador invitado + monto
  - Indicador y acciones de confirmación (confirmar/rechazar solicitudes pendientes)
- Botón "Finalizar sesión"

### 6.4 Sesión activa (jugador registrado)
- Misma tabla visible (incluye jugadores invitados)
- Botón "Cargar compra" para registrar únicamente su propia entrada
- Lista de sus compras pendientes, confirmadas o rechazadas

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
  - photoURL: string | null (foto privada opcional)

sessions/{sessionId}
  - name: string (opcional)
  - createdAt: timestamp
  - closedAt: timestamp (null si activa)
  - status: "active" | "closed"
  - createdBy: userId
  - adminDisplayName: string
  - players: [ (map) ]
      - userId: string | null (null si es invitado)
      - playerId: string (solo invitado)
      - displayName: string
      - seatNumber: number (lugar consecutivo desde 1)
  - playerIds: [userId] (participantes registrados)
  - playerKeys: [string] (IDs de registrados e invitados)
  - totalPot: number

buyins/{buyinId}
  - sessionId: string
  - playerId: string (userId del registrado, o id temporal del invitado)
  - playerDisplayName: string (para mostrarlo siempre)
  - amount: number (ARS)
  - createdAt: timestamp
  - status: "pending" | "confirmed" | "rejected" | "cancelled"
  - confirmedAt: timestamp
  - addedBy: userId (jugador registrado que carga su propia compra, o admin para un invitado)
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
- [x] **Jugadores invitados (sin registro)** — el admin los crea al vuelo con solo un nombre. No tienen acceso a la app; el admin registra sus compras, que se confirman automáticamente. Aparecen en tabla y liquidación

## 9. Priorización (sugerida)

### MVP (Fase 1)
- Auth (email + contraseña)
- CRUD de jugadores registrados (persisten entre sesiones)
- Jugadores invitados (solo nombre, sin cuenta)
- Múltiples sesiones activas simultáneas
- Jugador registrado carga su propia compra; admin confirma/rechaza + tabla en tiempo real
- Notificación push al admin ante una solicitud de compra
- Confirmación automática para invitados
- Cash-outs al cierre + liquidación óptima
- Responsive mobile-first

### Fase 2
- Rechazo de compra + notificación al jugador
- Marcar transferencias como pagadas
- Historial de sesiones con detalle

### Fase 3
- Moderación/edición de compras confirmadas
- Estadísticas por jugador (histórico de ganancias/pérdidas)
- Exportación de resultados
- Tema oscuro

## 10. Estado de implementación — 02/08/2026

Las siguientes decisiones están aplicadas al código y prevalecen sobre el texto histórico de este prompt:

- `users/{userId}` es privado e incluye email y token FCM. El selector usa `publicProfiles/{userId}`, limitado a `displayName`.
- Los invitados guardan un `playerId` único además de su nombre; por eso dos invitados con el mismo nombre se liquidan por separado.
- El jugador registrado crea buy-ins únicamente para sí mismo; el admin los confirma o rechaza. El admin crea los buy-ins de invitados y todos los cash-outs. La compra propia del admin queda confirmada al cargarla.
- Las compras rechazadas y canceladas no integran el pozo ni la liquidación.
- Los cash-outs se reemplazan atómicamente mientras la sesión está activa y se pueden editar antes de cerrar.
- El cierre valida que no haya compras pendientes y que el total de cash-outs coincida con el pozo confirmado; luego guarda settlements y cierra la sesión en una única transacción.
- Tras el cierre no se admiten cambios en buy-ins ni cash-outs. Un settlement solo puede marcarse pagado por admin, pagador o receptor.
- FCM muestra mensajes tanto en segundo plano como con la app abierta: avisa invitaciones de sesión, solicitudes de compra al admin y resoluciones al jugador.
- Al hacer clic en una notificación, la app abre o enfoca directamente el detalle de la sesión indicada.
- El cierre se realiza exclusivamente mediante una Cloud Function callable, que valida el pozo y genera settlements de forma atómica. Firestore no admite cierres ni settlements directos desde el cliente.
- El total del pozo se sincroniza desde Cloud Functions a partir de los buy-ins confirmados.
- El creador se incorpora automáticamente a los jugadores de la sesión; las tarjetas activas muestran fecha y admin, y sesión, buy-ins, cash-outs y settlements usan listeners en tiempo real.
- El perfil permite editar el nombre visible y una foto privada opcional en Firebase Storage.
- El script de migración de sesiones activas se ejecutó en producción el 02/08/2026: actualizó 5 sesiones, sin invitados pendientes ni casos ambiguos; el historial cerrado no se modificó.
- Las reglas de Firestore y Storage, Hosting y las Functions actuales fueron desplegadas el 02/08/2026. Las Functions obsoletas `notifyBuyin` y `notifyRejected` fueron eliminadas.

## 11. Cambios implementados localmente — 20/08/2026

- La creación de sesiones pasa por la Cloud Function callable `createSession`; Firestore Rules ya no permite crearlas directamente desde el cliente.
- La entrada base inicial está definida por `INITIAL_BUYIN_AMOUNT` y actualmente vale $4.000. Se crea confirmada para todos los jugadores iniciales, incluido el admin.
- Los jugadores iniciales reciben lugares sorteados y consecutivos mediante `players[].seatNumber`.
- El admin puede agregar registrados o invitados mediante `addPlayersToSession`. Se inserta cada jugador en una posición aleatoria del nuevo orden y se renumeran los lugares.
- Los jugadores agregados durante la partida no reciben una entrada automática; empiezan con total $0 hasta que se carga su compra.
- Un registrado agregado durante la partida obtiene acceso a la sesión y recibe una notificación mediante `notifyPlayersAdded`.
- Estos cambios están validados localmente y pendientes de desplegar junto con Hosting, Functions y Firestore Rules.
