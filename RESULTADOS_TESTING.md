# Resultados de testing — Poker Cash Tracker

App: https://poker-track-ebb4e.web.app
Fecha: 02/08/2026

## Cambios publicados y validados — 20/08/2026

R1, F1, U1, N1 y B1, junto con el nombre automático por fecha/hora y el lugar opcional `Casa de X`, fueron publicados desde el commit `835ab57`.

| Verificación | Resultado | Detalle |
|---|---|---|
| `npm.cmd test` | ✅ Passed | 24 pruebas unitarias: incluye identidad canónica, IDs de invitados en servidor, rate limits y deltas del pozo. |
| `npm.cmd run test:rules` | ✅ Passed | 24 pruebas de Firestore y Storage Rules, incluidos recursos internos de cuotas y eventos. |
| `npm.cmd run check:svelte` | ✅ Passed | 0 errores y 0 advertencias. |
| Auditoría de dependencias | ✅ Passed | 0 vulnerabilidades en la aplicación y 0 en Functions. `firebase-admin` 14.3.0 y `uuid` 11.1.1. |
| `npm.cmd run build` | ✅ Passed | Bundle de producción generado correctamente; queda el aviso no bloqueante del chunk principal mayor a 500 kB. |
| Sintaxis y estructura | ✅ Passed | `npm.cmd run check:project` sin errores; también valida el enlace al manifiesto y la sintaxis del service worker. |
| Navegador local a 360 px | ✅ Passed | Login accesible, manifiesto enlazado y sin desborde horizontal (`scrollWidth = viewportWidth = 360`). |

Functions publicadas: `createBuyin`, `resolveBuyin`, `cancelBuyin` y `replaceCashouts`; también se actualizaron las Functions de sesión, cierre y notificaciones.

La instalación en Android/Chromium y el clic real de una notificación quedan incluidos en las pruebas manuales de dispositivo, porque requieren el origen publicado y permisos push reales.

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

## Nota operativa del despliegue anterior

El código actual ya configura Node.js 22 para Cloud Functions. El próximo despliegue debe incluir Functions, Firestore Rules y Hosting para que la creación segura de partidas y las altas tardías queden disponibles juntas.
