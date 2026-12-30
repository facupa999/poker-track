# Resultados de testing — Poker Cash Tracker

App: https://poker-track-ebb4e.web.app
Inicio del registro: 02/08/2026

## Validación local del 30/12/2026

Pasaron las 100 pruebas unitarias, las 71 de reglas e integración y las 8 de Playwright en Chrome con emuladores de Firebase. La prueba nueva del navegador quita a un jugador que tenía la partida abierta, anula la partida y cierra la sesión sin conexión.

El chequeo estricto de Svelte terminó sin errores ni advertencias y la compilación de producción se completó correctamente. npm informó un aviso de severidad baja en `@grpc/grpc-js`, que llega con Firebase y afecta a servidores gRPC. La aplicación no los usa y resolverlo exige pasar a Firebase 13. Functions no tuvo avisos.

También se recorrieron las pantallas en teléfono, a 680 px y en escritorio, con los temas claro y oscuro: creación, compras, salidas anticipadas, cierre con nueve jugadores, pagos, historial, estadísticas, perfil y propuestas.

Quedan por verificar:

- En dispositivos reales, la instalación de la PWA y la recepción y apertura de notificaciones.
- En el sitio publicado, la cabecera `Cache-Control: no-cache` de `/` y `/index.html`. El emulador de Hosting no aplica en Windows las cabeceras de `firebase.json`.
- En una planilla en español, las columnas y los acentos de los CSV.

Esta validación no incluyó un despliegue.

## Validación local del 24/12/2026

Pasaron las 79 pruebas unitarias, las 65 de reglas e integración y las 5 de Playwright en Chrome con emuladores de Firebase. Se verificaron los reintentos tras perder la respuesta y recargar, el registro mediante invitación con QR, la actualización del historial paginado y las estadísticas al cerrar y reabrir una partida.

El chequeo estricto de Svelte terminó sin errores ni advertencias. Las auditorías de npm de la aplicación y Functions informaron cero vulnerabilidades. La compilación de producción se completó correctamente.

El emulador de Functions usó Node 24 y el despliegue está configurado para Node 22. Quedan pendientes las pruebas en dispositivos reales de instalación de la PWA y de recepción y apertura de notificaciones. Esta validación no incluyó un despliegue.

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
