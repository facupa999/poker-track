# Poker Cash Tracker — Plan de Implementación

> **Convención:** Cada vez que se completa un paso, se tacha con ~~en esta lista~~.  
> Esto permite retomar el plan en cualquier sesión sabiendo exactamente qué falta.
>
> **Importante:** Mantener este archivo actualizado reflejando el estado real del código.
> Si se agrega una feature, se mueve de "pendiente" a "completado" con ~~tachado~~.

## Stack

- **Frontend:** Svelte 5 + Vite + Vanilla CSS (mobile-first)
- **Backend:** Firebase (Auth, Firestore, Hosting, Functions)
- **Push:** Firebase Functions para enviar notificaciones FCM

## Arquitectura de archivos

✓ = creado | · = pendiente

```
poker-track/
├── functions/                    # Firebase Functions (push)
│   ├── index.js                  ✓
│   └── package.json              ✓
├── src/
│   ├── lib/
│   │   ├── firebase.js           ✓  init Firebase
│   │   ├── auth.js               ✓  wrappers de auth
│   │   ├── services/
│   │   │   ├── sessionService.js  ✓  CRUD sesiones
│   │   │   ├── buyinService.js    ✓  CRUD + realtime listener
│   │   ├── notifications.js      ✓  FCM token + foreground handler
│   │   │   ├── cashoutService.js  ✓  CRUD cash-outs
│   │   │   ├── settlementService.js ✓  cálculo + guardado liquidación
│   │   │   └── playerService.js   ✓  listar jugadores registrados
│   │   └── utils/
│   │   └── settlement.js     ✓  algoritmo greedy
│   ├── routes/
│   │   ├── Login.svelte          ✓
│   │   ├── Register.svelte       ✓
│   │   ├── Dashboard.svelte      ✓  sesiones activas + modal nueva partida
│   │   ├── SessionView.svelte    ✓  tabla en vivo + buyins + roles + liquidación integrada
│   │   ├── History.svelte        ✓  historial de sesiones cerradas
│   │   └── Stats.svelte          ✓  estadísticas por jugador
│   ├── components/
│   │   ├── PlayerSelector.svelte  ✓  selector registrados + invitados
│   │   ├── BuyinForm.svelte      ✓  formulario compras (admin)
│   │   ├── PlayerTable.svelte    ✓  tabla en tiempo real + confirmaciones
│   │   ├── CashoutForm.svelte    ✓  formulario cash-outs (cierre)
│   │   └── TransferList.svelte   ✓  lista transferencias + marcar pagado
│   ├── app.css                   ✓
│   ├── App.svelte                ✓
│   └── main.js                   ✓
├── public/
│   ├── index.html                ✓
│   ├── manifest.json             ✓
│   └── firebase-messaging-sw.js   ✓
├── .env.example                  ✓
├── firebase.json                 ✓
├── .firebaserc                   ✓
├── vite.config.js                ✓
└── package.json                  ✓
```

## Fase 1 — MVP (orden de implementación)

| # | Paso | Archivos clave | Qué logra |
|---|------|---------------|-----------|
| ~~1~~ | ~~Setup Firebase + Svelte~~ | ~~`firebase.json`, `.firebaserc`, `vite.config.js`, `firebase.js`~~ | ~~Proyecto corriendo local~~ |
| ~~2~~ | ~~Firebase Auth~~ | ~~`auth.js`, `Login.svelte`, `Register.svelte`, `App.svelte`~~ | ~~Registro/login funcional~~ |
| ~~3~~ | ~~Dashboard + routing~~ | ~~`Dashboard.svelte`, routing setup~~ | ~~Ve sesiones activas, botón nueva partida~~ |
| ~~4~~ | ~~Crear sesión + jugadores~~ | ~~`sessionService.js`, `playerService.js`, `PlayerSelector.svelte`~~ | ~~Admin crea sesión con registrados + invitados~~ |
| ~~5~~ | ~~Buy-ins + tabla realtime~~ | ~~`buyinService.js`, `BuyinForm.svelte`, `PlayerTable.svelte`~~ | ~~Admin agrega compras, tabla en vivo~~ |
| ~~6~~ | ~~Confirmaciones~~ | ~~`PlayerTable.svelte` (incluido en paso 5)~~ | ~~Jugador acepta/rechaza compras~~ |
| ~~7~~ | ~~Push notifications~~ | ~~`functions/index.js`, `firebase-messaging-sw.js`, `messaging.js`~~ | ~~Push al agregar buy-in + al rechazar~~ |
| ~~8~~ | ~~Cierre + liquidación~~ | ~~`cashoutService.js`, `settlementService.js`, `settlement.js`, `SessionView.svelte`~~ | ~~Algoritmo de transferencias mínimas~~ |
| ~~9~~ | ~~Responsive polish~~ | ~~`app.css` + todas las vistas~~ | ~~Mobile-first final~~ |
| ~~10~~ | ~~Google Auth~~ | ~~`auth.js`, `Login.svelte`, `App.svelte`~~ | ~~Login con Google + creación automática de user doc~~ |

## Fase 2 (post-MVP) — Estado actual

| # | Feature | Estado |
|---|---------|--------|
| ~~10~~ | ~~Marcar transferencias como pagadas~~ | ✅ Implementado en `TransferList.svelte` + `settlementService.markAsPaid` |
| ~~11~~ | ~~Historial de sesiones pasadas~~ | ✅ Implementado `History.svelte` + ruta `/history` |
| ~~12~~ | ~~Rechazo → notificación al admin~~ | ✅ `notifyRejected` ya deployado en producción |
| ~~13~~ | ~~Loading/error/empty states~~ | ✅ Agregado try/catch + feedback visual en todas las vistas y componentes |

## Fase 3 (post-MVP) — Pendiente

| # | Feature | Estado |
|---|---------|--------|
| ~~14~~ | ~~Cancelación de compra confirmada con motivo~~ | ✅ Botón ✗ en chips confirmados (admin), prompt() para motivo, tooltip en cancelados |
| ~~15~~ | ~~Estadísticas por jugador~~ | ✅ `Stats.svelte` + `statsService.js` con resumen y detalle por sesión |
| ~~16~~ | ~~Exportación CSV~~ | ✅ Botón CSV en header de SessionView, descarga con jugadores, compras, cashouts y transferencias |
| ~~17~~ | ~~Tema oscuro~~ | ✅ `[data-theme="dark"]` en CSS, toggle en Dashboard, sigue `prefers-color-scheme`, persistencia localStorage |

## Modelo de datos (Firestore)

| Colección | Documento | Campos clave |
|---|---|---|
| `users` | `{userId}` | `email`, `displayName`, `fcmToken` |
| `publicProfiles` | `{userId}` | `displayName` solamente; fuente del selector de jugadores |
| `sessions` | `{sessionId}` | `name`, `status`, `createdBy`, `players[]`, `playerIds[]`, `playerKeys[]`, `totalPot` |
| `buyins` | `{buyinId}` | `sessionId`, `playerId`, `amount`, `status`, `addedBy` |
| `cashouts` | `{cashoutId}` | `sessionId`, `playerId`, `amount`, `addedBy` |
| `settlements` | `{settlementId}` | `sessionId`, `fromPlayerId`, `toPlayerId`, `amount`, `status` |

## Reglas de negocio clave

- Solo el admin (creador de la sesión) puede agregar/quitar compras e ingresar cash-outs
- No se puede eliminar una compra ya confirmada (solo anular con motivo)
- No se puede cerrar una sesión con compras pendientes de confirmar
- El cierre es una transacción: exige que cash-outs y compras confirmadas sumen el mismo pozo y crea una sola liquidación
- Buy-ins, cash-outs y settlements no se pueden alterar una vez cerrada la sesión
- Las compras de jugadores invitados se confirman automáticamente
- Cada invitado recibe un identificador único, incluso si comparte nombre con otro invitado
- Un pago lo puede marcar el admin, el pagador o el receptor; terceros solo lo consultan
- Los roles son por sesión — no hay super-admin global
- Un jugador registrado puede estar en múltiples sesiones activas simultáneas
- 1 peso = 1 ficha, las fichas no se trackean en el app

## Actualización de integridad y privacidad — 01/08/2026

- `users` pasó a ser privado para su propietario. El selector consulta `publicProfiles`, que solo contiene `displayName`.
- Al registrarse o iniciar sesión se sincroniza el perfil público. Usuarios preexistentes aparecen en el selector después de iniciar sesión una vez.
- Los cash-outs se reemplazan en un batch atómico y se pueden editar antes del cierre.
- Compras rechazadas no forman parte del pozo, estadísticas, CSV ni liquidación.
- Las notificaciones FCM ahora también se muestran con la app en primer plano.
- Antes de desplegar, publicar conjuntamente hosting y `firestore.rules`; no se debe desplegar uno sin el otro.
