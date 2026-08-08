# Pruebas manuales — Poker Track

## Cuentas y perfil

- Registrar dos usuarios con email/contraseña; ambos deben aparecer en el selector de jugadores.
- Editar el nombre desde **Perfil**: el selector debe reflejarlo para partidas nuevas.
- Subir JPEG, PNG y WebP de hasta 5 MB; rechazar formato no permitido o archivo mayor. Eliminar foto debe quitarla del perfil.
- Verificar que otro usuario no puede leer ni modificar la foto mediante Firebase Storage.

## Sesiones y dashboard

- Crear una sesión sin seleccionarse: el creador debe aparecer automáticamente como jugador y admin.
- La tarjeta activa debe mostrar nombre, fecha, cantidad de jugadores y admin.
- Crear dos sesiones activas y comprobar que aparecen sin recargar; al cerrar una debe desaparecer del dashboard y aparecer en Historial.
- Crear una sesión con dos invitados de igual nombre: sus compras, cash-outs y transferencias deben mantenerse separados.

## Buy-ins y notificaciones

- Como jugador registrado no admin, cargar una compra propia: debe quedar `pending`, sin selector de otros jugadores, y el admin debe recibir push.
- Como admin, confirmar y rechazar solicitudes pendientes. El jugador debe ver el resultado en tiempo real y recibir push de resolución.
- Como admin jugador, cargar una compra propia: debe quedar confirmada de inmediato.
- Como admin, cargar una compra de invitado: debe quedar confirmada de inmediato y nunca bloquear el cierre.
- Crear una sesión con otro registrado que tenga FCM configurado: debe recibir la notificación de invitación.
- Repetir los casos de push con la app en primer plano y segundo plano.

## Cierre, liquidación y permisos

- No permitir pasar a cash-outs mientras exista una solicitud pendiente.
- Completar cash-outs que sumen exactamente el pozo confirmado, revisar transferencias y cerrar. La sesión, transfers y estado deben actualizarse sin recargar.
- Intentar cerrar con cash-outs distintos del pozo: la Function debe rechazarlo.
- Intentar desde consola del navegador cambiar `sessions.status` o crear un settlement: Firestore debe rechazarlo.
- Verificar que solo admin, pagador o receptor pueden marcar una transferencia como pagada.
- Verificar que no se pueden agregar, resolver, cancelar o editar cash-outs después del cierre.

## Comandos automáticos

- `npm.cmd test` ejecuta las pruebas del algoritmo de liquidación.
- `npm.cmd run test:rules` inicia Firestore Emulator y prueba los permisos críticos.
- `npm.cmd run build` valida la compilación de producción.

## Migración de datos activos

- Configurar credenciales de Admin SDK antes de ejecutar el script: `$env:GOOGLE_APPLICATION_CREDENTIALS = 'C:\ruta\service-account.json'` o `gcloud auth application-default login`. El proyecto se toma de `.firebaserc` y también puede indicarse con `--project <id>`.
- Ejecutar `cd functions; npm run migrate:active:dry-run`.
- Revisar los invitados ambiguos informados; no ejecutar la migración hasta resolverlos.
- Ejecutar `npm run migrate:active` y comprobar que solo se modificaron sesiones activas, invitados pendientes y campos derivados.
