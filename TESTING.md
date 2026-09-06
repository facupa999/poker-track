# Pruebas manuales — Poker Track

## Cuentas y perfil

- Registrar dos usuarios con email/contraseña; ambos deben aparecer en el selector de jugadores.
- Editar el nombre desde **Perfil**: el selector debe reflejarlo para partidas nuevas.
- Subir JPEG, PNG y WebP de hasta 5 MB; rechazar formato no permitido o archivo mayor. Eliminar foto debe quitarla del perfil.
- Verificar que otro usuario no puede leer ni modificar la foto mediante Firebase Storage.

## Sesiones y dashboard

- Crear una sesión sin completar el lugar: el nombre debe ser la fecha y hora de inicio y no debe mostrarse ubicación.
- Crear otra sesión completando el nombre del anfitrión: debe mostrarse como `Casa de X` en dashboard, detalle, historial y estadísticas.
- Crear una sesión sin seleccionarse: el creador debe aparecer automáticamente como jugador y admin.
- Al crear una sesión, todos los jugadores deben recibir una compra confirmada de $4.000 y lugares únicos del 1 al total de jugadores.
- Como admin, agregar un jugador registrado y uno invitado durante la partida: deben recibir un lugar sorteado, pero ninguna compra automática.
- Confirmar que un jugador registrado agregado durante la partida pueda abrirla y solicitar su propia compra.
- Confirmar que el jugador registrado agregado durante la partida reciba la notificación de invitación correspondiente.
- Verificar que debajo del pozo figure la entrada promedio de jugadores con compras confirmadas y que un jugador tardío con $0 no reduzca ese valor.
- La tarjeta activa debe mostrar nombre, fecha, cantidad de jugadores y admin.
- Como admin, transferir el rol a otro jugador registrado y activo: el dashboard y el detalle deben actualizarse en tiempo real, el nuevo admin debe recibir push y el anterior debe perder los permisos administrativos.
- Intentar transferir el rol desde una cuenta no admin, a un invitado o a un jugador retirado: todas las operaciones deben rechazarse.
- Crear dos sesiones activas y comprobar que aparecen sin recargar; al cerrar una debe desaparecer del dashboard y aparecer en Historial.
- Crear una sesión con dos invitados de igual nombre: sus compras, cash-outs y transferencias deben mantenerse separados.
- Manipular desde consola el nombre de un usuario registrado y el `playerId` de un invitado al llamar a `createSession`: la Function debe usar el nombre canónico y generar otro ID de invitado.
- Intentar agregar un UID inexistente: la Function debe rechazar la operación antes de modificar la partida.

## Buy-ins y notificaciones

- Como jugador registrado no admin, cargar una compra propia: debe quedar `pending`, sin selector de otros jugadores, y el admin debe recibir push.
- Intentar repetir una solicitud pendiente o enviar otra antes de 30 segundos después de resolverla: la Function debe rechazarla.
- Confirmar que las escrituras directas de compras y cash-outs desde el cliente sean rechazadas, incluso para el admin.
- Como admin, confirmar y rechazar solicitudes pendientes. El jugador debe ver el resultado en tiempo real y recibir push de resolución.
- Como admin, usar el formulario único para cargar una compra propia, de otro registrado y de un invitado: todas deben quedar confirmadas de inmediato y actualizar el pozo.
- Confirmar que el jugador registrado reciba un único push de “Compra agregada” con el monto y la partida, tanto en primer plano como en segundo plano, y que al abrirlo llegue a esa partida.
- Confirmar que las compras propias del admin, de invitados y las compras iniciales no generen el push “Compra agregada”.
- Con una solicitud pendiente de un jugador, comprobar que aparezca deshabilitado en el selector del admin y que una llamada directa a `createBuyin` también sea rechazada hasta resolverla.
- Retirar a un jugador y comprobar que no aparezca en el selector ni pueda recibir una compra por llamada directa hasta ser reactivado.
- Crear una sesión con otro registrado que tenga FCM configurado: debe recibir la notificación de invitación.
- Repetir los casos de push con la app en primer plano y segundo plano.
- Hacer clic en cada notificación: debe enfocar o abrir la app directamente en la partida indicada.
- Habilitar avisos en dos dispositivos y confirmar que ambos reciban el push; cerrar sesión en uno y confirmar que ese dispositivo quede desasociado.
- Verificar en segundo plano que cada evento muestre una sola notificación.
- Superar una cuota de callable con el mismo usuario: debe responder `resource-exhausted`; dos llamadas concurrentes no deben saltar el contador.

## Cierre, liquidación y permisos

- No permitir pasar a cash-outs mientras exista una solicitud pendiente.
- Como jugador, solicitar una salida indicando las fichas; hasta que el admin confirme, bloquear sólo las compras de ese jugador.
- Confirmar salidas con ganancia, pérdida, empate y cero fichas; mostrar el resultado correcto y sumar sus fichas al balance del pozo.
- Comprobar que el admin debe transferir su rol antes de poder solicitar su propia salida.
- Para una salida perdedora, no registrar ningún pago y verificar que la partida continúa y el jugador conserva su deuda para la liquidación final.
- Registrar el pago completo a un jugador activo, confirmar como receptor y verificar que la deuda se traslada al custodio sin alterar las estadísticas de ganancias.
- Usar un invitado como custodio y confirmar el pago desde el admin.
- Dejar un pago declarado pendiente: la partida debe continuar, pero el cierre debe permanecer bloqueado hasta confirmarlo o cancelarlo.
- Reactivar un jugador retirado, cargar una nueva compra y retirarlo otra vez; los eventos y pagos anteriores deben conservarse y contabilizarse.
- Corregir una salida y un receptor: la versión anterior debe quedar en el historial, la vigente debe usarse en el cálculo y el pago corregido debe requerir nueva confirmación.
- Completar cash-outs que sumen exactamente el pozo confirmado, revisar transferencias y cerrar. La sesión, transfers y estado deben actualizarse sin recargar.
- Dejar al menos un cash-out vacío, usar un decimal, un negativo y un total distinto del pozo: la interfaz debe impedir continuar y la Function debe rechazar cualquier bypass.
- Intentar guardar cash-outs y cerrar simultáneamente desde dos pestañas: los documentos deterministas y la transacción deben conservar un único resultado.
- Intentar cerrar dos veces: el segundo cierre debe rechazarse y no debe duplicar settlements.
- Intentar cerrar con cash-outs distintos del pozo: la Function debe rechazarlo.
- Intentar desde consola del navegador cambiar `sessions.status` o crear un settlement: Firestore debe rechazarlo.
- Verificar que solo admin, pagador o receptor pueden marcar una transferencia como pagada.
- Verificar que no se pueden agregar, resolver, cancelar o editar cash-outs después del cierre.
- Confirmar/rechazar una compra y comprobar que `totalPot` cambia solo por su delta; reprocesar el mismo evento no debe volver a modificarlo.

## App Check y operación

- Desplegar con la clave de reCAPTCHA Enterprise y `ENFORCE_APP_CHECK=false`; verificar tokens válidos en métricas y logs antes de activar enforcement.
- Con `ENFORCE_APP_CHECK=true`, confirmar que un cliente legítimo funciona y que una llamada sin token App Check es rechazada.
- Ejecutar `scripts/setup-budget-alert.ps1` con `-WhatIf` y revisar cuenta, proyecto, moneda y monto antes de crear el presupuesto real.

## Comandos automáticos

- `npm.cmd test` ejecuta las pruebas de liquidación, lugares, validaciones financieras, anti-spam y carga completa.
- `npm.cmd run test:rules` inicia Firestore Emulator y prueba los permisos críticos.
- `npm.cmd run check:project` valida configuración, sintaxis, manifiesto y service worker.
- `npm.cmd run build` valida la compilación de producción.

## Migración de datos activos

- Configurar credenciales de Admin SDK antes de ejecutar el script: `$env:GOOGLE_APPLICATION_CREDENTIALS = 'C:\ruta\service-account.json'` o `gcloud auth application-default login`. El proyecto se toma de `.firebaserc` y también puede indicarse con `--project <id>`.
- Ejecutar `cd functions; npm run migrate:active:dry-run`.
- Revisar los invitados ambiguos informados; no ejecutar la migración hasta resolverlos.
- Ejecutar `npm run migrate:active` y comprobar que solo se modificaron sesiones activas, invitados pendientes y campos derivados.
