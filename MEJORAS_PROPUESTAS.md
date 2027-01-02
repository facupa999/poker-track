# Mejoras propuestas

Este documento funciona como backlog de mejoras detectadas durante la revisión general del proyecto.

## Cómo actualizarlo

- Una mejora pendiente se mantiene como `- [ ]`.
- Cuando una mejora se aplica por completo, debe cambiarse a `- [x]`, tacharse con `~~...~~` y conservarse en este archivo.
- En la línea `Aplicada:` se debe registrar la fecha y, cuando corresponda, el commit.
- Si una mejora se implementa parcialmente, se marcan solamente sus subtareas; el título principal no se tacha hasta completar todo el bloque.

Ejemplo:

```md
- [x] ~~EJEMPLO — Descripción de la mejora~~
  - Aplicada: 20/08/2026, commit `abcdef0`.
```

## Revisión del 30/12/2026

Se recorrió la aplicación con emuladores, en teléfono y en escritorio. El resultado son las mejoras U5, U6 y R3, publicadas ese mismo día. La comprobación en el sitio publicado está en `RESULTADOS_TESTING.md`.

Después se revisaron las partidas reales. Varias seguían abiertas desde hacía meses porque nadie había anotado las fichas finales, y otras se habían cerrado días más tarde y contaban en otro mes. De ahí salen U7 y R4, publicadas el 31/12/2026.

## Revisión del 24/12/2026

Las correcciones se validaron en el entorno local. Para publicarlas hay que desplegar Functions, reglas, índices y Hosting juntos. Queda por verificar en dispositivos reales la instalación de la PWA y la entrega y apertura de notificaciones.

## Backlog

- [x] **~~U7 — Cerrar las partidas viejas y saldar la mesa de una vez~~**
  - Aplicada: 31/12/2026, commit `8d8eb03`.
  - [x] Cerrar una partida sin fichas finales. Queda en el historial sin resultados ni pagos, no cuenta en las estadísticas y se puede reabrir si las fichas aparecen.
  - [x] Avisar en el inicio y dentro de la partida cuando lleva un día o más abierta. A los participantes les recuerda buscar la partida correcta antes de cargar compras.
  - [x] Marcar juntos todos los pagos pendientes de la mesa y poder deshacer cada uno.
  - [x] Separar en los diálogos cancelar un cierre de reabrir una partida cerrada.

- [x] **~~R4 — Contar cada partida en la fecha en que se jugó~~**
  - Aplicada: 31/12/2026, commit `8d8eb03`.
  - [x] Fechar los cierres tardíos y las correcciones dentro de las 24 horas posteriores a la creación de la partida. Antes, una partida de agosto cerrada en octubre sumaba en octubre.
  - [x] Sacar de la tabla de jugadores los botones que fuera del juego siempre estaban deshabilitados.

- [x] **~~U5 — Corregir la mesa cuando alguien no vino o la partida se creó por error~~**
  - Aplicada: 30/12/2026, commit `d442abd`.
  - [x] Quitar a un jugador que solo tiene la entrada inicial. Su compra se anula y la cronología conserva el movimiento.
  - [x] Anular una partida en juego sin salidas ni pagos registrados. Deja de aparecer en el inicio, el historial y las estadísticas.
  - [x] Explicar lo ocurrido a quien tenía la partida abierta en otro dispositivo.

- [x] **~~U6 — Simplificar la creación, el cierre y los pagos desde el teléfono~~**
  - Aplicada: 30/12/2026, commit `d442abd`.
  - [x] Sumar con un toque a quienes jugaron hace poco y contar al invitado escrito aunque no se presione **Agregar**.
  - [x] Mostrar el pozo primero, compactar las tarjetas de jugadores y ocultar el panel de pendientes cuando está vacío.
  - [x] Mantener a la vista la diferencia con el pozo al cargar fichas y completar con $0 a quienes faltan cuando el total ya coincide.
  - [x] Acercar **Marcar pagado** al importe, recordar el último alias en el dispositivo y mostrar solo los filtros que sirven.
  - [x] Ordenar las salidas anticipadas según el rol y dejar plegadas las correcciones.
  - [x] Rehacer el gráfico de resultados y plegar los filtros de Historial y Estadísticas en el teléfono.
  - [x] Unificar importes, fechas y términos: fichas en lugar de cash-out.

- [x] **~~R3 — Corregir errores y mensajes confusos~~**
  - Aplicada: 30/12/2026, commit `d442abd`.
  - [x] Mostrar en español los errores que llegaban en inglés o con códigos técnicos.
  - [x] Cerrar la sesión sin conexión sin que la pantalla quede esperando.
  - [x] Recargar una vez las pestañas abiertas durante un despliegue, cuando piden archivos que ya no existen.
  - [x] Abrir la partida desde un aviso aunque el navegador rechace reutilizar la pestaña abierta.
  - [x] Separar las columnas del CSV con punto y coma y conservar los acentos en planillas en español.
  - [x] Evitar que un diálogo se cierre al seleccionar texto y soltar el mouse afuera.
  - [x] Corregir botones ilegibles en el tema oscuro.

- [x] **~~R2 — Recuperar pagos y altas de invitados sin duplicados~~**
  - Aplicada: 24/12/2026, cambios locales.
  - [x] Conservar el identificador del pago en efectivo al recargar y validar el cierre al que pertenece.
  - [x] Guardar el comprobante del alta tardía junto con los asientos y los movimientos de la mesa.
  - [x] Verificar ambas operaciones en el navegador al interrumpir la respuesta después de guardar.

- [x] **~~P2 — Mantener el historial en vivo y reducir las lecturas de Estadísticas~~**
  - Aplicada: 24/12/2026, cambios locales.
  - [x] Mantener todas las páginas visibles al recibir cierres y reaperturas.
  - [x] Crear resúmenes mensuales privados y completar los históricos automáticamente.
  - [x] Verificar la paridad de resultados, el filtrado y el acceso por cuenta.


- [x] **~~U3 — Resultados históricos, filtros y evolución acumulada~~**
  - Aplicada: 08/09/2026, cambios locales.
  - [x] Mostrar resultado personal, compras y fichas de salida en cada partida del historial.
  - [x] Compartir cálculos y filtros por fecha de cierre y lugar entre Historial y Estadísticas; filtrar antes de paginar.
  - [x] Mostrar curva acumulada con exploración por partida, pérdidas, empates y períodos filtrados.

- [x] **~~U4 — Registro permanente de movimientos de la mesa~~**
  - Aplicada: 08/09/2026, cambios locales; requiere desplegar Functions, Rules y Hosting.
  - [x] Registrar operaciones y movimientos atómicamente, con autor, fecha, importes y motivos disponibles.
  - [x] Conservar confirmaciones, correcciones, anulaciones, cierres cancelados y reversiones de pago.
  - [x] Agregar cronología con filtros por tipo y búsqueda por persona, acción o motivo.
  - [x] Restringir escritura a Functions y lectura a miembros; reconstruir datos anteriores sin inventar autores ni fechas.

- [x] **~~U2 — Agilizar pendientes, recompras, cierre y liquidación personal~~**
  - Aplicada: 07/09/2026, cambios locales.
  - [x] Reunir las solicitudes de compras, salidas y pagos anticipados en un panel del admin con acciones y contador.
  - [x] Abrir la compra desde la tarjeta del jugador con su selección precargada.
  - [x] Ofrecer montos rápidos desde $4.000, en incrementos de $2.000, hasta el promedio real; conservar monto manual libre.
  - [x] Separar completar montos, revisar diferencias y liquidar; mostrar el progreso también en móvil.
  - [x] Mostrar pagos y cobros personales, copiar importes y compartir un resumen propio o de la mesa por WhatsApp.
  - [x] Diferenciar liquidación preliminar y definitiva, y reflejar pagos y reversiones desde otros dispositivos.

- [x] **~~R1 — Blindar buy-ins contra bloqueos y abuso~~**
  - Prioridad: crítica.
  - Esfuerzo estimado: medio.
  - Aplicada: 20/08/2026, commit `835ab57`.
  - [x] Exigir todos los campos obligatorios mediante Functions y bloquear escrituras directas en Firestore Rules.
  - [x] Generar `createdAt` y `confirmedAt` exclusivamente en servidor según el estado.
  - [x] Limitar montos, nombres, motivos y tamaños de identificadores.
  - [x] Impedir más de una solicitud pendiente por jugador.
  - [x] Evitar solicitudes ilimitadas y notificaciones abusivas con lock transaccional y cooldown.
  - [x] Agregar pruebas para timestamps ausentes, valores extremos y spam.

- [x] **~~F1 — Hacer confiable la carga y el cierre financiero~~**
  - Prioridad: crítica.
  - Esfuerzo estimado: medio/alto.
  - Aplicada: 20/08/2026, commit `835ab57`.
  - [x] Esperar sesión, buy-ins, cash-outs y settlements antes de habilitar acciones.
  - [x] Propagar y mostrar errores de los cuatro listeners en tiempo real.
  - [x] Ofrecer reintento y distinguir carga, error, desconexión y datos completos.
  - [x] Validar enteros seguros y valores no negativos en cash-outs.
  - [x] Comparar el total de cash-outs con el pozo antes de calcular la liquidación.
  - [x] Reemplazar cash-outs mediante una operación transaccional y documentos deterministas por jugador.
  - [x] Agregar regresiones de concurrencia, cierre duplicado y datos parciales.

- [x] **~~N1 — Reparar la instalación PWA y el ciclo de notificaciones~~**
  - Prioridad: alta.
  - Esfuerzo estimado: medio.
  - Aplicada: 20/08/2026, commit `835ab57`.
  - [x] Enlazar `/manifest.json` desde `index.html`.
  - [x] Validar el manifiesto y el layout en Chromium local; conservar Android publicado como regresión manual de dispositivo.
  - [x] Comprobar soporte antes de inicializar Firebase Messaging.
  - [x] Solicitar permiso desde una acción explícita que explique el beneficio.
  - [x] Elegir un único flujo data-only para notificaciones de fondo y evitar duplicados.
  - [x] Registrar `notificationclick` antes de importar o inicializar FCM en el service worker.
  - [x] Mantener tokens por dispositivo, admitir varios dispositivos y desasociarlos al cerrar sesión.
  - [x] Eliminar tokens inválidos o vencidos desde Functions.
  - [x] Completar `.env.example` con VAPID y configuración de emuladores.

- [x] **~~B1 — Endurecer Functions, identidades y controles de costos~~**
  - Prioridad: alta.
  - Esfuerzo estimado: medio.
  - Aplicada: 20/08/2026, commit `835ab57`.
  - [x] Validar en servidor la existencia de usuarios registrados mediante Firebase Auth.
  - [x] Obtener nombres canónicos desde `publicProfiles` o Auth en lugar de confiar en el cliente.
  - [x] Generar y validar los identificadores de invitados en servidor.
  - [x] Habilitar App Check gradualmente para callables y productos Firebase mediante clave web y toggle de enforcement.
  - [x] Añadir límites de frecuencia, cuotas de infraestructura y configuración parametrizada de alertas presupuestarias.
  - [x] Evitar que `syncTotalPot` relea todos los buy-ins ante escrituras que no cambian el total confirmado.
  - [x] Diseñar una agregación por delta con marcadores idempotentes para el pozo.

- [x] **~~T1 — Activar chequeo real de tipos y ampliar las pruebas~~**
  - Prioridad: alta.
  - Esfuerzo estimado: medio/alto.
  - Aplicada: 24/12/2026, verificada en el código local.
  - [x] Hacer que `check:svelte` use `jsconfig.json` y diagnostique JavaScript.
  - [x] Resolver gradualmente los errores mediante JSDoc o migración incremental a TypeScript.
  - [x] Probar `createSession`, `addPlayersToSession`, `syncTotalPot` y `finalizeSession`.
  - [x] Unificar o verificar por paridad las implementaciones de liquidación de cliente y Functions.
  - [x] Agregar pruebas UI/E2E para autenticación, compras, cierre, pagos y deep links.
  - [x] Incorporar CI con instalación reproducible, checks, emuladores y build.
  - [x] Añadir observabilidad y logging estructurado sin datos sensibles.

- [x] **~~U1 — Mejorar experiencia móvil y accesibilidad~~**
  - Prioridad: media.
  - Esfuerzo estimado: medio.
  - Aplicada: 20/08/2026, commit `835ab57`.
  - [x] Reorganizar la cabecera del dashboard para pantallas estrechas.
  - [x] Mostrar encabezados y una disposición móvil clara en Estadísticas.
  - [x] Permitir zoom eliminando `user-scalable=no`.
  - [x] Crear un modal reutilizable con nombre accesible, foco inicial, trap y restauración.
  - [x] Corregir contraste del modo oscuro y revisar colores WCAG.
  - [x] Agregar labels, `autocomplete`, `aria-live` y nombres para botones de iconos.
  - [x] Separar errores de carga y creación en el dashboard.
  - [x] Excluir al usuario actual del selector al crear una partida.
  - [x] Conservar el destino original al iniciar sesión desde un deep link.
  - [x] Corregir textos con problemas de codificación.
  - [x] Sustituir `prompt()` y errores silenciosos por una interacción accesible.

- [x] **~~P1 — Reducir lecturas, latencia y tamaño del cliente~~**
  - Prioridad: media.
  - Esfuerzo estimado: medio/alto.
  - Aplicada: 24/12/2026, verificada en el código local.
  - [x] Cargar las rutas de forma diferida para dividir el bundle principal.
  - [x] Paginar el historial y ordenarlo por fecha de cierre.
  - [x] Reemplazar la búsqueda limitada a los primeros 100 perfiles.
  - [x] Evitar el patrón de consultas `1 + 2N` de Estadísticas.
  - [x] Materializar resúmenes por usuario al finalizar una partida.
  - [x] Evaluar caché de app-shell, funcionamiento offline y actualización de la PWA.
  - [x] Configurar caché y cabeceras de seguridad en Firebase Hosting.

- [x] **~~A1 — Definir y garantizar la privacidad estricta de avatares~~**
  - Prioridad: decisión de producto/privacidad.
  - Esfuerzo estimado: medio.
  - Aplicada: 24/12/2026, verificada en el código local.
  - [x] Decidir si la foto debe ser estrictamente privada o compartible mediante enlace.
  - [x] Si debe ser privada, descargarla mediante `getBlob()` o `getBytes()` respetando Storage Rules.
  - [x] Evitar persistir URLs de descarga de larga duración como garantía de privacidad.
  - [x] Revocar los object URLs locales cuando dejan de utilizarse.
  - [x] Actualizar textos y pruebas para que la promesa de privacidad coincida con la implementación.

## Fortalezas a conservar

- Separación clara entre rutas, componentes, servicios y utilidades.
- Firestore y Storage Rules con denegación predeterminada y pruebas negativas.
- Cierre de sesiones y creación de settlements delegados a Cloud Functions.
- Lockfiles, Node.js 22 para Functions y un gate amplio antes del despliegue.
- Soporte explícito para invitados con identificadores únicos.
