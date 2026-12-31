# Resultados de testing — Poker Cash Tracker

App: https://poker-track-ebb4e.web.app
Inicio del registro: 02/08/2026

## Cambios publicados y validados — 31/12/2026

U7 y R4 fueron publicadas desde el commit `8d8eb03`. Antes de publicar se repitieron todos los controles de `npm run deploy`.

| Verificación en el sitio publicado | Resultado | Detalle |
|---|---|---|
| Functions | ✅ Passed | Las 34 están activas en Node 22, incluidas las nuevas `closeWithoutResults` y `settleAllPayments`. No registraron errores desde el despliegue. |
| Acceso sin cuenta | ✅ Passed | Las 28 Functions que llama la aplicación rechazan la llamada. Firestore no permite leer datos. |
| Pestaña anterior al despliegue | ✅ Passed | Sigue funcionando con la versión anterior y al recargarla toma la nueva. |
| Partidas viejas | ✅ Passed | Las cinco que seguían abiertas mostraban el aviso y se cerraron sin fichas finales desde la aplicación. Figuran en Historial en la fecha en que se jugaron. Estadísticas no cambió. |
| Pagos de toda la mesa | ✅ Passed | En una partida de prueba, **Marcar todo como pagado** saldó los dos pagos juntos y cada uno se pudo deshacer. |

El primer cierre se intentó 45 segundos después del despliegue y Google lo rechazó, porque el permiso de la Function nueva todavía no se había propagado. La aplicación mostró el error, la partida no cambió y el reintento funcionó. La explicación está en `OPERATIONS.md`.

La partida de prueba usó solo invitados y quedó anulada. Siguen pendientes las verificaciones en dispositivos reales y con otra cuenta que se detallan en la publicación del 30/12/2026.

## Cambios publicados y validados — 30/12/2026

U5, U6 y R3 fueron publicadas desde el commit `d442abd`, que también incluye la consulta sin conexión del historial y las estadísticas y el descarte de intentos sin confirmar. `npm run deploy` repitió todos los controles antes de publicar.

| Verificación en el sitio publicado | Resultado | Detalle |
|---|---|---|
| Functions | ✅ Passed | Las 32 están activas en Node 22, incluidas las nuevas `removePlayer` y `cancelSession`. No registraron errores desde el despliegue. |
| Acceso sin cuenta | ✅ Passed | Las 26 Functions que llama la aplicación rechazan la llamada. Firestore no permite leer datos ni Storage listar fotos. |
| Cabeceras | ✅ Passed | `/` y `/index.html` responden `Cache-Control: no-cache`; los archivos de `/assets/`, `immutable`. |
| Sin conexión | ✅ Passed | La aplicación guardada abre y navega sin red. |
| Pestaña anterior al despliegue | ✅ Passed | Se recarga una sola vez y continúa en la misma pantalla. |
| Pantallas públicas | ✅ Passed | Ingreso, registro y página inexistente a 320, 390 y 1280 px, sin errores ni desborde horizontal. |
| Datos existentes | ✅ Passed | Inicio, historial, estadísticas, perfil, propuestas y una partida cerrada, con una cuenta real. |
| Partida completa | ✅ Passed | Creación, compra y su cancelación, quitar jugador, alta tardía, enlace de invitación, salida rechazada, cierre con diferencia, pagos registrados y deshechos, reapertura y anulación. |

La partida de prueba usó solo invitados y quedó anulada. El historial y las estadísticas volvieron a los valores anteriores.

Quedan por verificar:

- En dispositivos reales, la instalación de la PWA y la recepción y apertura de notificaciones.
- En producción, aceptar una invitación desde otra cuenta. También confirmar una salida anticipada y un pago anticipado, porque una partida que los tiene no se puede anular. Las pruebas con emuladores cubren estos casos.
- En una planilla en español, las columnas y los acentos de los CSV.

## Validación local del 30/12/2026

Pasaron las 100 pruebas unitarias, las 71 de reglas e integración y las 8 de Playwright en Chrome con emuladores de Firebase. La prueba nueva del navegador quita a un jugador que tenía la partida abierta, anula la partida y cierra la sesión sin conexión.

El chequeo estricto de Svelte terminó sin errores ni advertencias y la compilación de producción se completó correctamente. npm informó un aviso de severidad baja en `@grpc/grpc-js`, que llega con Firebase y afecta a servidores gRPC. La aplicación no los usa y resolverlo exige pasar a Firebase 13. Functions no tuvo avisos.

También se recorrieron las pantallas en teléfono, a 680 px y en escritorio, con los temas claro y oscuro: creación, compras, salidas anticipadas, cierre con nueve jugadores, pagos, historial, estadísticas, perfil y propuestas.

### U7 y R4

Pasaron las 106 pruebas unitarias, las 75 de reglas e integración y las 9 de Playwright en Chrome con emuladores de Firebase. El chequeo estricto de Svelte terminó sin errores ni advertencias y la compilación se completó correctamente.

La prueba nueva del navegador usa dos cuentas y una partida de hace tres días con una compra pendiente. La cierra sin fichas finales, comprueba el historial y las estadísticas, la reabre, la cierra con resultados y marca todos los pagos juntos.

Se revisaron las pantallas cambiadas en teléfono y en escritorio, con los temas claro y oscuro. A 320 px no hubo desborde horizontal.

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
