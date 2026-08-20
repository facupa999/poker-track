# Poker Cash Tracker — Estado de implementación

Actualizado: 20/08/2026. Los cambios de lugares, entrada base y altas tardías están implementados localmente y pendientes de despliegue. La versión publicada previamente sigue disponible en https://poker-track-ebb4e.web.app.

## Arquitectura vigente

- **Cliente:** Svelte 5 + Vite, SPA mobile-first y PWA.
- **Firebase:** Auth, Firestore, Cloud Functions v2, Cloud Messaging, Hosting y Storage.
- **Seguridad:** Firestore Rules bloquea cierres y settlements directos; Storage mantiene las fotos de perfil privadas por usuario.
- **Pruebas:** Vitest cubre el algoritmo de liquidación y Firestore Emulator cubre permisos críticos.

## Funcionalidades implementadas

- Registro por email/contraseña y Google; perfiles públicos mínimos para el selector y datos privados en `users`.
- Perfil editable con nombre visible y foto privada opcional en Firebase Storage.
- Sesiones múltiples: el creador se incorpora automáticamente como jugador y admin; se admiten registrados e invitados con identificadores únicos.
- Al crear una sesión, se sortean lugares consecutivos del 1 al total y se registra una entrada base confirmada de $4.000 para cada jugador inicial.
- El admin puede agregar registrados o invitados mientras la sesión está activa. El nuevo jugador recibe un lugar aleatorio dentro del orden actualizado y no recibe entrada base automática.
- Buy-ins: cada jugador registrado carga únicamente su propia solicitud; el admin confirma o rechaza. La compra propia del admin y las de invitados se confirman automáticamente.
- Push FCM para invitación a sesión, solicitud de compra al admin y resolución al jugador.
- Datos en tiempo real para sesiones, buy-ins, cash-outs, settlements, dashboard e historial.
- Resumen de pozo con entrada promedio calculada entre jugadores que ya tienen compras confirmadas.
- Las notificaciones llevan directamente al detalle de la partida al hacer clic, tanto con la app abierta como desde segundo plano.
- Cash-outs editables mientras la sesión está activa; cierre mediante Cloud Function callable que valida pendientes, total del pozo y genera settlements en una transacción.
- Liquidación greedy, marcado de pagos, historial, estadísticas, exportación CSV y tema oscuro.

## Modelo y operaciones relevantes

| Recurso | Responsabilidad |
|---|---|
| `sessions` | Incluye `adminDisplayName`, `playerIds`, `playerKeys`, `totalPot` y `players[].seatNumber`; el pozo se sincroniza desde Functions. |
| `buyins` | Registrados crean solo su propio `pending`; admin resuelve; invitados se crean `confirmed`. |
| `settlements` | Solo los crea la Function `finalizeSession`; admin, pagador o receptor pueden marcarlos pagados. |
| Functions | `createSession`, `addPlayersToSession`, `notifySessionInvite`, `notifyPlayersAdded`, `notifyBuyinRequest`, `notifyBuyinResolution`, `syncTotalPot` y `finalizeSession`. |
| Migración | `functions/scripts/migrate-active-sessions.js` corrige únicamente sesiones activas. |

## Operación y verificación

- `npm.cmd test` ejecuta pruebas unitarias.
- `npm.cmd run test:rules` ejecuta las reglas contra Firestore Emulator.
- `npm.cmd run build` genera la aplicación de producción.
- `npm.cmd run deploy` despliega Hosting, Firestore/Storage Rules y Functions.
- Desde `functions/`, ejecutar primero `npm.cmd run migrate:active:dry-run` y luego `npm.cmd run migrate:active` con credenciales de Firebase Admin.

## Despliegue y mantenimiento pendiente

- Desplegar juntos Hosting, Functions y Firestore Rules para activar el nuevo flujo; la creación de sesiones ahora se realiza exclusivamente mediante `createSession`.
- El código de Functions ya configura Node.js 22; confirmar el runtime después del próximo despliegue.
- Ejecutar los casos manuales de FCM, perfil y flujo de dos dispositivos de `TESTING.md` después de cambios de infraestructura.
