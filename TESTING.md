# Pruebas manuales — Poker Track

## Cuentas y perfil

- Registrar dos usuarios con email/contraseña; ambos deben aparecer en el selector de jugadores.
- Editar el nombre desde **Perfil**: el selector debe reflejarlo para partidas nuevas.
- Subir JPEG, PNG y WebP de hasta 5 MB; rechazar formato no permitido o archivo mayor. Eliminar foto debe quitarla del perfil.
- Verificar que otro usuario no puede leer ni modificar la foto mediante Firebase Storage.

## Sesiones y dashboard

- En **Nueva partida**, mostrar al creador como **Vos · Administrador**, sin duplicarlo ni permitir quitarlo. Con un invitado, el resumen debe indicar 2 jugadores, entrada de $4.000 y pozo de $8.000; quitarlo debe volver a 1 jugador y deshabilitar la creación.
- Completar lugar, seleccionar jugadores y dejar un nombre de invitado a medio escribir. Cerrar con el botón, Escape o el fondo y reabrir: conservar todos esos datos mientras se permanezca en el dashboard. Un error de creación debe conservar el borrador; una creación exitosa debe limpiarlo.
- Verificar el resumen y los botones en móvil sin desbordamiento horizontal. Durante el envío, bloquear la edición y el cierre del formulario.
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

### Pendientes, compras rápidas y cierre guiado

- Como admin, comprobar que compras, salidas y pagos anticipados pendientes aparecen juntos al inicio de la partida. Confirmar y rechazar desde ese panel; el contador debe actualizarse y el cierre habilitarse solo cuando no quedan pendientes.
- Como jugador, comprobar que no aparece el panel administrativo y que se mantienen los permisos de las solicitudes propias y de recepción de pagos.
- Usar **Agregar compra** en la tarjeta de un jugador activo: el formulario debe tener ese jugador seleccionado. Un jugador retirado no debe tener esa acción; uno con una compra pendiente debe tenerla deshabilitada.
- Con promedio de $4.000, ofrecer solo $4.000; con $7.000, ofrecer $4.000 y $6.000; con $8.000, incluir también $8.000. Excluir jugadores sin compras confirmadas del promedio y no incluir compras pendientes.
- Con promedio real de $5.999,67, no ofrecer $6.000. Con promedio inferior a $4.000, explicar que solo está disponible la carga manual.
- Seleccionar $6.000 y bajar el promedio desde otra pestaña: el envío rápido debe bloquearse hasta elegir otro monto o editarlo manualmente. Un monto manual mayor al promedio debe seguir permitido dentro de los límites existentes.
- Completar fichas finales, incluido cero, y continuar a **Revisar diferencias**. Volver a editar debe conservar los montos. Revisar tanto un balance exacto como diferencias repartidas entre todos o asignadas a un jugador; los importes finales deben verse antes de guardar.
- Ingresar las fichas finales, incluido cero, y cancelar el cierre desde la carga o la revisión. Agregar una compra olvidada, volver a finalizar y recargar la página. Deben aparecer los mismos montos editables con el pozo actualizado. Si se sumó un jugador, su campo debe aparecer vacío. Repetir desde una liquidación ya calculada con **Corregir compras**.
- Verificar los tres pasos del cierre en escritorio y móvil. En liquidación preliminar, mostrar la advertencia de esperar el cierre y no habilitar **Marcar pagado**.
- Al cerrar, mostrar los pagos y cobros propios antes del detalle de la mesa. Marcar un pago, deshacerlo localmente y deshacerlo desde otra pestaña: el saldo personal debe reflejar siempre el estado compartido.
- Alternar entre **Mis pagos y cobros** y **Toda la mesa**, filtrar pendientes o pagados y comprobar que el progreso y el monto pendiente de toda la mesa se actualicen en vivo. Como receptor, usar **Marcar recibido** y confirmar el cobro.
- Revisar los resultados por jugador: compras confirmadas, fichas retiradas y ganancia o pérdida. Incluir salidas corregidas y reingresos; los pagos anticipados y finales no deben alterar la ganancia. La suma de resultados debe ser cero.
- Al recibir el cierre antes que sus transferencias, mostrar la sincronización de la liquidación final y bloquear los pagos y la exportación hasta completar los registros guardados.
- Copiar importe y resumen; comprobar que **Mis pagos y cobros** excluye operaciones de terceros y **Toda la mesa** incluye todas. El resumen debe distinguir pendientes, pagados y liquidación preliminar. El botón de WhatsApp debe abrir un borrador para que el usuario elija el destinatario y envíe.
- Comprobar en móvil que no haya desbordamiento horizontal, que los botones sean accesibles y que la barra inferior no tape el formulario.
- Repetir con nombres de 80 caracteres y motivos largos; los nombres deben envolver y los importes seguir visibles. Durante el guardado de perfil o agregado de jugadores, bloquear la edición. Al abrir un diálogo, Tab y Shift+Tab deben mantener el foco dentro incluso si hay un formulario deshabilitado.

### Regresiones del cierre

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
- Intentar cerrar dos veces o desde dos pestañas a la vez: ambos intentos deben devolver la misma liquidación guardada, conservar la fecha del primer cierre y no duplicar settlements ni eventos. Repetir después de marcar un pago: debe conservar su estado.
- Cerrar una partida donde todos recuperan exactamente sus compras: debe mostrar cero transferencias y el reintento debe devolver el mismo resultado vacío.
- Comprobar deudas de $8.000, $7.000 y $5.000 con cobros de $12.000 y $8.000: deben generarse tres pagos al priorizar el saldo exacto de $8.000. Reordenar jugadores y mantener iguales la vista preliminar y la liquidación final.
- Verificar que cada jugador activo tenga un cash-out, incluso con cero fichas; cash-outs duplicados, jugadores desconocidos o montos inválidos deben impedir el cierre aunque la suma global coincida. Los jugadores retirados deben tener una salida confirmada, y las salidas anteriores a un reingreso deben conservarse en el cálculo.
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
- `npm.cmd run test:rules` también ejecuta operaciones reales contra Firestore Emulator para validar cronología atómica, permisos de pagos, concurrencia, correcciones y cierres.

## Historial, estadísticas y cronología

- Verificar que el resultado de cada partida sea igual en Historial y Estadísticas, incluyendo compras anuladas, salidas corregidas y jugadores reactivados. Los pagos anticipados y transferencias no deben contarse como ganancias nuevas.
- Filtrar una partida anterior a las primeras 25 filas: debe aparecer sin cargar páginas manualmente. Probar fechas inclusivas, cierres después de medianoche UTC pero dentro del día anterior en Argentina, lugares sin nombre y fechas invertidas.
- Comparar la curva acumulada con la suma cronológica del detalle filtrado. Probar períodos con pérdidas, empate, una sola partida y ningún resultado. Explorar el gráfico con teclado y en móvil.
- Abrir el registro de movimientos como miembro y verificar actualizaciones en vivo, filtros por tipo y búsqueda por persona o motivo. Cerrar el desplegable debe cancelar su suscripción.
- Confirmar, corregir, rechazar y anular compras/salidas/pagos. Cada acción debe conservar su propio autor y fecha de servidor. Las correcciones de fichas y receptor deben mostrar los cambios y el motivo opcional ingresado.
- Marcar un pago, deshacer y volver a marcar: deben quedar los tres eventos. Dos solicitudes concurrentes para el mismo estado no deben duplicar eventos. Un usuario sin permisos no debe modificar ni el pago ni el registro.
- Intentar crear, modificar o eliminar un evento desde el cliente, incluso como admin: debe rechazarse. Un usuario externo no puede leer el registro.
- En partidas antiguas, los datos faltantes deben aparecer como autor o fecha no registrados. No inferir quién confirmó una compra a partir del admin actual.
- Verificar la entrega conjunta de Functions, Firestore Rules y Hosting y recargar clientes antiguos antes de probar pagos.

## Migración de datos activos

- Configurar credenciales de Admin SDK antes de ejecutar el script: `$env:GOOGLE_APPLICATION_CREDENTIALS = 'C:\ruta\service-account.json'` o `gcloud auth application-default login`. El proyecto se toma de `.firebaserc` y también puede indicarse con `--project <id>`.
- Ejecutar `cd functions; npm run migrate:active:dry-run`.
- Revisar los invitados ambiguos informados; no ejecutar la migración hasta resolverlos.
- Ejecutar `npm run migrate:active` y comprobar que solo se modificaron sesiones activas, invitados pendientes y campos derivados.
