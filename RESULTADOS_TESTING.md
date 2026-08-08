# Resultados de testing — Poker Cash Tracker

App: https://poker-track-ebb4e.web.app
Fecha: 02/08/2026

## Validación automatizada

| Verificación | Resultado | Detalle |
|---|---|---|
| `npm.cmd test` | ✅ Passed | 5 pruebas del algoritmo greedy: caso simple, cero, compras rechazadas/canceladas, invitados duplicados y múltiples participantes. |
| `npm.cmd run test:rules` | ✅ Passed | 5 pruebas con Firestore Emulator: compra propia, prohibición de compra ajena, invitado, confirmación por admin y bloqueo de cierre/settlement directos. Los `PERMISSION_DENIED` del log son esperados en `assertFails`. |
| `npm.cmd run build` | ✅ Passed | Bundle de producción generado correctamente. |
| Sintaxis de Functions y migración | ✅ Passed | `node --check` sin errores. |

## Migración y despliegue

| Operación | Resultado |
|---|---|
| Dry-run de sesiones activas | ✅ 5 sesiones detectadas; 0 compras de invitados pendientes; 0 casos ambiguos. |
| Aplicación de migración | ✅ 5 sesiones activas actualizadas; historial cerrado sin cambios. |
| Firestore Rules e índices | ✅ Publicados. |
| Storage Rules | ✅ Publicadas después de inicializar Firebase Storage. |
| Cloud Functions | ✅ Publicadas: `finalizeSession`, `notifySessionInvite`, `notifyBuyinRequest`, `notifyBuyinResolution` y `syncTotalPot`. |
| Functions obsoletas | ✅ Eliminadas: `notifyBuyin` y `notifyRejected`, evitando duplicados. |
| Hosting | ✅ Versión nueva publicada. |

## Pruebas manuales pendientes

- FCM en primer plano y segundo plano para invitación, solicitud, confirmación y rechazo.
- Flujo completo con dos usuarios: compra propia del jugador y resolución del admin.
- Subida, reemplazo y eliminación de foto privada de perfil.
- Cierre de sesión desde la interfaz y marcado de una transferencia por cada rol permitido.

## Nota operativa

Firebase advierte que Node.js 20 para Cloud Functions será retirado el 30/10/2026. La versión desplegada funciona, pero debe migrarse a Node.js 22 antes de esa fecha.
