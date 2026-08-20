# Poker Cash Tracker — Estado de implementación

Actualizado: 20/08/2026. R1, F1, U1, N1 y B1 están implementadas localmente y pendientes de despliegue. La versión publicada previamente sigue disponible en https://poker-track-ebb4e.web.app.

## Arquitectura vigente

- **Cliente:** Svelte 5 + Vite, SPA mobile-first y PWA.
- **Firebase:** Auth, Firestore, Cloud Functions v2, Cloud Messaging, Hosting y Storage.
- **Seguridad:** Firestore Rules bloquea sesiones, compras, cash-outs, cierres y settlements directos; las escrituras financieras privilegiadas pasan por Functions transaccionales.
- **Pruebas:** Vitest cubre el algoritmo de liquidación y Firestore Emulator cubre permisos críticos.

## Funcionalidades implementadas

- Registro por email/contraseña y Google; perfiles públicos mínimos para el selector y datos privados en `users`.
- Perfil editable con nombre visible y foto privada opcional en Firebase Storage.
- Sesiones múltiples: el nombre se genera en servidor con fecha y hora de inicio; el único dato descriptivo editable es el lugar opcional `Casa de X`. El creador se incorpora automáticamente como jugador y admin.
- Al crear una sesión, se sortean lugares consecutivos del 1 al total y se registra una entrada base confirmada de $4.000 para cada jugador inicial.
- El admin puede agregar registrados o invitados mientras la sesión está activa. El nuevo jugador recibe un lugar aleatorio dentro del orden actualizado y no recibe entrada base automática.
- Buy-ins mediante Functions: cada jugador registrado carga únicamente su propia solicitud; hay un solo pendiente por jugador y un cooldown de 30 segundos. El admin confirma, rechaza o cancela con motivo.
- Functions verifica que cada usuario seleccionado exista en Firebase Auth, obtiene su nombre desde `publicProfiles` o Auth y genera en servidor los IDs persistentes de invitados.
- App Check se inicializa con reCAPTCHA Enterprise cuando existe una clave; Functions permite observar métricas antes de activar `ENFORCE_APP_CHECK=true`.
- Todos los callables tienen cuotas transaccionales por usuario y límites de instancias, concurrencia, memoria y tiempo. `OPERATIONS.md` incluye el alta parametrizada de un presupuesto de Cloud Billing.
- Push FCM data-only por dispositivo para invitaciones y compras; el permiso se pide explícitamente, los tokens inválidos se limpian y el dispositivo se desasocia al cerrar sesión.
- Datos en tiempo real para sesiones, buy-ins, cash-outs, settlements, dashboard e historial.
- Resumen de pozo con entrada promedio calculada entre jugadores que ya tienen compras confirmadas.
- Las notificaciones llevan directamente al detalle de la partida al hacer clic, tanto con la app abierta como desde segundo plano.
- Cash-outs enteros y no negativos, reemplazados transaccionalmente con IDs deterministas; la suma debe coincidir con el pozo. El cierre valida todo otra vez y genera settlements en una transacción idempotente frente a cierres duplicados.
- La vista espera las cuatro fuentes en tiempo real antes de habilitar acciones y diferencia carga, error, reintento y desconexión.
- Cabeceras móviles, modales accesibles, labels, foco visible, deep links tras autenticación, pantalla 404 y contraste oscuro revisado.
- Liquidación greedy, marcado de pagos, historial, estadísticas, exportación CSV y tema oscuro.

## Modelo y operaciones relevantes

| Recurso | Responsabilidad |
|---|---|
| `sessions` | Incluye nombre de inicio generado, `location`, `adminDisplayName`, `playerIds`, `playerKeys`, `totalPot` y lugares; solo Functions crea o cierra. |
| `buyins` | Solo Functions crea, resuelve o cancela; `buyinRequests` mantiene el lock anti-spam determinista. |
| `cashouts` | Solo Functions reemplaza el conjunto completo con IDs deterministas y suma validada. |
| `users/{uid}/devices` | Tokens FCM privados por instalación, con múltiples dispositivos por usuario. |
| `rateLimits` | Ventanas transaccionales privadas por usuario/acción, eliminadas mediante TTL. |
| `functionEvents` | Marcadores privados permanentes que hacen idempotente cada delta aplicado al pozo. |
| `settlements` | Solo los crea la Function `finalizeSession`; admin, pagador o receptor pueden marcarlos pagados. |
| Functions | Callables con App Check gradual, identidad canónica, rate limiting y límites de infraestructura; `syncTotalPot` aplica deltas idempotentes sin releer toda la colección. |
| Migración | `functions/scripts/migrate-active-sessions.js` corrige únicamente sesiones activas. |

## Operación y verificación

- `npm.cmd test` ejecuta pruebas unitarias.
- `npm.cmd run test:rules` ejecuta las reglas contra Firestore Emulator.
- `npm.cmd run build` genera la aplicación de producción.
- `npm.cmd run deploy` despliega Hosting, Firestore/Storage Rules y Functions.
- Desde `functions/`, ejecutar primero `npm.cmd run migrate:active:dry-run` y luego `npm.cmd run migrate:active` con credenciales de Firebase Admin.

## Despliegue y mantenimiento pendiente

- Desplegar juntos Hosting, Functions y Firestore Rules para activar el nuevo flujo; los clientes anteriores perderán permisos de escritura financiera directa.
- Configurar la clave reCAPTCHA Enterprise, desplegar inicialmente con `ENFORCE_APP_CHECK=false` y activar enforcement después de revisar métricas según `OPERATIONS.md`.
- Elegir el monto mensual y ejecutar `scripts/setup-budget-alert.ps1`; el repositorio no decide ni modifica unilateralmente el presupuesto de la cuenta.
- El código de Functions ya configura Node.js 22; confirmar el runtime después del próximo despliegue.
- Ejecutar los casos manuales de FCM, perfil y flujo de dos dispositivos de `TESTING.md` después de cambios de infraestructura.
