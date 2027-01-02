# Operación y control de costos

## Administrador global y propuestas

El rol global usa `globalAdmin: true` en el token de Firebase Authentication. Para asignarlo a una cuenta existente, ejecutá desde la raíz con credenciales de Application Default con permiso para administrar Firebase Authentication en el proyecto. Reemplazá `EMAIL_DE_LA_CUENTA` al ejecutarlo y no guardes el email en el repositorio.

```powershell
npm --prefix functions run grant:global-admin -- poker-track-ebb4e 'EMAIL_DE_LA_CUENTA'
```

Después de la asignación, la cuenta debe volver a iniciar sesión para recibir el rol. Publicá Functions, Firestore Rules, índices y Hosting juntos. La vista Mesa permite al administrador global consultar partidas activas y cerradas. Las propuestas se envían desde Perfil y el administrador global puede revisar y cambiar su estado en esa misma pantalla.

## Quitar jugadores y anular partidas

`removePlayer` saca de la mesa a quien solo tiene la entrada inicial y marca esa compra como cancelada. `cancelSession` pasa la partida a `status: 'cancelled'` y no borra documentos. Para recuperar una partida anulada por error, cambiá `status` a `active` en su documento desde Firebase Console. Publicá Functions y Hosting juntos: con las Functions anteriores, ambos botones responden con un error.

## Cerrar partidas sin fichas finales

`closeWithoutResults` pasa la partida a `status: 'unrecorded'`. Es para partidas que se jugaron y nadie anotó con cuánto terminó cada jugador. Figura en Historial y en la lista de cerradas del administrador global, sin resultados, liquidación ni lugar en `resultMonths`. Las solicitudes pendientes, las salidas y los pagos anticipados quedan como estaban. La Function rechaza la operación si las fichas finales ya están guardadas. El admin puede reabrir la partida desde la misma pantalla.

En el código, `closed` significa que los resultados se conocen. Toda consulta que sume dinero debe pedir solo ese estado. Las que listan partidas terminadas usan `FINISHED_STATUSES`, en `functions/constants.js`.

Publicá Functions y Hosting juntos. Una pestaña con la versión anterior muestra estas partidas como si siguieran en juego hasta que se recarga, y el servidor rechaza los cambios que intente.

## Publicar una Function nueva

Google puede tardar unos minutos en aceptar llamadas con cuenta a una Function recién creada. Mientras tanto la aplicación muestra "No se pudo…", no se guarda nada y Cloud Run registra `The request was not authorized to invoke this service`. Una llamada sin cuenta puede responder bien antes de que el permiso termine de propagarse, así que no alcanza para darla por lista. Esperá y reintentá antes de buscar un error en el código. Las Functions que ya existían no tienen esta demora.

## Historial y registro de movimientos

Los movimientos nuevos se guardan en `sessions/{sessionId}/activity` junto con cada operación, en la misma transacción o lote. Incluyen autor, nombre visible en ese momento, fecha del servidor, importes y motivos disponibles. Los miembros de la partida y el administrador global pueden leerlos. Las escrituras pasan por Functions.

Las marcas y reversiones de pago usan la callable `setSettlementStatus`, limitada a partidas cerradas. La pueden usar el administrador global, el admin de la partida, el pagador y el receptor. `settleAllPayments` marca todos los pendientes de una partida cerrada y solo la pueden usar su admin y el administrador global. Registra un movimiento por pago y cada uno se deshace por separado. Las escrituras directas en `settlements` quedan bloqueadas para evitar cambios sin registro. Publicar Functions, Firestore Rules y Hosting como una misma entrega. Las pestañas que tengan una versión antigua deberán recargarse para registrar pagos.

No se necesita migración de partidas antiguas: la interfaz reconstruye los hechos disponibles y señala expresamente autores o fechas faltantes. No puede recuperar cambios intermedios que nunca se almacenaron. El registro detallado comienza cuando se despliega esta versión de Functions.

Historial mantiene en tiempo real las páginas visibles, ordenadas por fecha de cierre. Las fechas usan el día de cierre en Argentina. Si una partida se cierra más de 24 horas después de creada, `closedAt` se guarda dentro de esas primeras 24 horas para que cuente en la fecha en que se jugó. El momento real del cierre está en el registro de movimientos. Las partidas cerradas antes de esta versión conservan su fecha. Para corregir una, reabrila y volvé a cerrarla. El CSV incluye todo el período seleccionado. La curva comienza en cero y excluye partidas sin fecha, que siguen incluidas en los totales sin filtro temporal. La cronología se suscribe solo mientras está desplegada.

### Resúmenes mensuales y reintentos

Publicá Functions, reglas de Firestore, índices y Hosting en la misma entrega. El cierre actualiza los documentos privados `users/{uid}/resultMonths/{AAAA-MM}` de los jugadores registrados en la misma transacción. Una reapertura quita esa partida y la vinculación posterior de un invitado agrega su resultado. Solo la cuenta dueña puede leer esos documentos. Las partidas con fecha nula usan el documento `undated`.

La primera consulta de estadísticas o de todas las mesas llama a `preparePlayerResults` para incorporar el historial existente en lotes de 25. El avance se conserva en `users/{uid}/resultIndex/state`. Si se corta la conexión, el siguiente intento retoma desde el último lote. No hace falta ejecutar una migración manual. Las siguientes consultas leen el indicador y los meses del período. Cada cierre suma una escritura por cuenta participante. Los filtros por día y mesa y la mediana se calculan con esos resúmenes.

Los pagos en efectivo y las altas durante el juego conservan la clave de la operación en el navegador hasta recibir respuesta. Ante un corte, usá el botón de reintento en la misma cuenta, partida y navegador. Si el navegador impide guardar datos tanto en el almacenamiento local como en el de la pestaña, la recuperación solo dura mientras la página siga abierta. No borres los comprobantes internos de `functionEvents` durante una actualización.

## Métricas de preparación, cierre y cobro

Cloud Logging recibe `session_preparation_completed` con el tiempo en milisegundos entre abrir el formulario y enviarlo, y `session_close` con duración, resultado y código de error. Estas métricas omiten identificadores, nombres y montos. La preparación se mide cuando se completa un alta desde la interfaz y el tiempo registrado queda por debajo de una hora. Los reintentos de un alta ya guardada conservan una sola medición.

El siguiente informe consulta las partidas que siguen cerradas, toma la liquidación del último cierre y reconstruye si había saldo pendiente 24 horas después. Solo cuenta liquidaciones con métricas emitidas desde esta versión. Requiere credenciales de lectura y no escribe datos.

```powershell
node functions/scripts/report-session-adoption.js 'ID_DEL_PROYECTO' 30
```

Las invitaciones vencen después de ocho horas. Un enlace de ingreso sirve mientras la partida esté en juego. El enlace de asiento se consume con una cuenta. Publicá Functions, Rules, índices y Hosting en la misma entrega para habilitar los enlaces, los alias y los nuevos filtros.

## Asistentes de IA (MCP)

La función `mcp` responde consultas de asistentes compatibles con MCP y Hosting la publica en `/mcp`. Es de solo lectura. Cada cuenta genera su clave en **Perfil > Conectar un asistente de IA** y puede tener una sola: generar otra reemplaza la anterior. En `mcpAccess/{uid}` se guarda solo el hash, sin acceso desde el navegador.

Herramientas: `mis_resultados`, `mis_pagos_pendientes`, `partidas_abiertas` y `ver_partida`. El Admin SDK no pasa por Firestore Rules, así que `functions/mcpQueries.js` comprueba en cada consulta que la cuenta participe en la partida. El rol de administrador global no amplía el acceso.

El límite es de 600 solicitudes por hora y por cuenta. Para cortar el acceso de alguien, borrá su documento en `mcpAccess`. Este punto de acceso no usa App Check, porque los asistentes no pueden emitir esos tokens. Publicá Functions, Firestore Rules y Hosting en la misma entrega.

Las apps de chat que solo aceptan servidores MCP con inicio de sesión OAuth todavía no se pueden conectar.

## App Check gradual

1. Crear una clave web de reCAPTCHA Enterprise y registrarla para la app web en Firebase App Check.
2. Definir `VITE_FIREBASE_APP_CHECK_SITE_KEY` en `.env`, copiar `functions/.env.example` como `functions/.env` y desplegar inicialmente con `ENFORCE_APP_CHECK=false`.
3. Revisar las métricas de App Check y los logs `callable_without_app_check` hasta confirmar que el tráfico legítimo llega verificado.
4. Cambiar `ENFORCE_APP_CHECK=true` y volver a desplegar Functions. Los callables ya tienen `enforceAppCheck` preparado para rechazar tokens ausentes o inválidos.
5. Activar gradualmente enforcement para Firestore, Storage y Authentication desde Firebase Console, revisando sus métricas antes de cada producto.

No se activa el consumo de tokens de un solo uso: añade latencia y cuota de atestación, y no es necesario para estos endpoints después de incorporar límites transaccionales por usuario.

## Cuotas de aplicación

- Todos los callables tienen límites horarios por usuario almacenados en `rateLimits`.
- Las escrituras son transaccionales, por lo que dos solicitudes concurrentes no pueden eludir el límite.
- Firestore elimina los contadores inactivos mediante la política TTL de `expiresAt` declarada en `firestore.indexes.json`.
- Functions limita instancias, concurrencia, memoria y tiempo máximo para acotar la velocidad de gasto.

## Presupuesto de Cloud Billing

La creación del presupuesto requiere elegir un monto y tener permisos sobre la cuenta de facturación. Primero validar sin cambios:

```powershell
.\scripts\setup-budget-alert.ps1 -BillingAccount '000000-000000-000000' -MonthlyAmount 10 -WhatIf
```

Después, ejecutar el mismo comando sin `-WhatIf`. Crea alertas al 50 %, 80 % y 100 % del gasto real, y al 100 % del gasto previsto. Los destinatarios son los usuarios de IAM que Cloud Billing incluye de forma predeterminada.

Un presupuesto genera alertas; no impone un corte automático del servicio. Los límites de Functions y de la aplicación son la barrera preventiva ante abuso.
