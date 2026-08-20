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

## Orden recomendado

1. R1 — Integridad y abuso de buy-ins.
2. F1 — Carga y cierre financiero confiables.
3. N1 — PWA y notificaciones.
4. C1 — Exportación CSV segura.
5. B1 — Functions, identidades y costos.
6. T1 — Tipado, pruebas y CI.
7. U1 — Experiencia móvil y accesibilidad.
8. P1 — Rendimiento y escalabilidad.
9. A1 — Privacidad estricta de avatares.

## Backlog

- [ ] **R1 — Blindar buy-ins contra bloqueos y abuso**
  - Prioridad: crítica.
  - Esfuerzo estimado: medio.
  - Aplicada: pendiente.
  - [ ] Exigir todos los campos obligatorios en Firestore Rules.
  - [ ] Validar `createdAt == request.time` y restringir `confirmedAt` según el estado.
  - [ ] Limitar montos, nombres, motivos y tamaños de identificadores.
  - [ ] Impedir más de una solicitud pendiente por jugador.
  - [ ] Evitar solicitudes ilimitadas y notificaciones abusivas.
  - [ ] Agregar pruebas para timestamps ausentes, valores extremos y spam.

- [ ] **F1 — Hacer confiable la carga y el cierre financiero**
  - Prioridad: crítica.
  - Esfuerzo estimado: medio/alto.
  - Aplicada: pendiente.
  - [ ] Esperar sesión, buy-ins, cash-outs y settlements antes de habilitar acciones.
  - [ ] Propagar y mostrar errores de los cuatro listeners en tiempo real.
  - [ ] Ofrecer reintento y distinguir carga, error, desconexión y datos completos.
  - [ ] Validar enteros seguros y valores no negativos en cash-outs.
  - [ ] Comparar el total de cash-outs con el pozo antes de calcular la liquidación.
  - [ ] Reemplazar cash-outs mediante una operación transaccional y documentos deterministas por jugador.
  - [ ] Agregar pruebas de concurrencia, cierre duplicado y datos parciales.

- [ ] **N1 — Reparar la instalación PWA y el ciclo de notificaciones**
  - Prioridad: alta.
  - Esfuerzo estimado: medio.
  - Aplicada: pendiente.
  - [ ] Enlazar `/manifest.json` desde `index.html`.
  - [ ] Validar que la instalación funcione realmente en Android/Chromium.
  - [ ] Comprobar soporte antes de inicializar Firebase Messaging.
  - [ ] Solicitar permiso desde una acción explícita que explique el beneficio.
  - [ ] Elegir un único flujo para notificaciones de fondo y evitar duplicados.
  - [ ] Registrar `notificationclick` antes de importar o inicializar FCM en el service worker.
  - [ ] Mantener tokens por dispositivo, admitir varios dispositivos y desasociarlos al cerrar sesión.
  - [ ] Eliminar tokens inválidos o vencidos desde Functions.
  - [ ] Completar `.env.example` con VAPID y configuración de emuladores.

- [ ] **C1 — Asegurar la exportación CSV**
  - Prioridad: alta.
  - Esfuerzo estimado: bajo.
  - Aplicada: pendiente.
  - [ ] Escapar comillas, comas, saltos de línea y demás caracteres especiales.
  - [ ] Neutralizar celdas que puedan interpretarse como fórmulas.
  - [ ] Sanear el nombre del archivo descargado.
  - [ ] Agregar pruebas unitarias de exportación y compatibilidad con Excel.

- [ ] **B1 — Endurecer Functions, identidades y controles de costos**
  - Prioridad: alta.
  - Esfuerzo estimado: medio.
  - Aplicada: pendiente.
  - [ ] Validar en servidor la existencia de usuarios registrados.
  - [ ] Obtener nombres canónicos desde `publicProfiles` o Auth en lugar de confiar en el cliente.
  - [ ] Generar y validar los identificadores de invitados en servidor.
  - [ ] Habilitar App Check gradualmente para callables y productos Firebase.
  - [ ] Añadir límites de frecuencia, cuotas y alertas presupuestarias.
  - [ ] Evitar que `syncTotalPot` relea todos los buy-ins ante escrituras que no cambian el total confirmado.
  - [ ] Diseñar una agregación idempotente para el pozo.

- [ ] **T1 — Activar chequeo real de tipos y ampliar las pruebas**
  - Prioridad: alta.
  - Esfuerzo estimado: medio/alto.
  - Aplicada: pendiente.
  - [ ] Hacer que `check:svelte` use `jsconfig.json` y diagnostique JavaScript.
  - [ ] Resolver gradualmente los errores mediante JSDoc o migración incremental a TypeScript.
  - [ ] Probar `createSession`, `addPlayersToSession`, `syncTotalPot` y `finalizeSession`.
  - [ ] Unificar o verificar por paridad las implementaciones de liquidación de cliente y Functions.
  - [ ] Agregar pruebas UI/E2E para autenticación, compras, cierre, pagos y deep links.
  - [ ] Incorporar CI con instalación reproducible, checks, emuladores y build.
  - [ ] Añadir observabilidad y logging estructurado sin datos sensibles.

- [ ] **U1 — Mejorar experiencia móvil y accesibilidad**
  - Prioridad: media.
  - Esfuerzo estimado: medio.
  - Aplicada: pendiente.
  - [ ] Reorganizar la cabecera del dashboard para pantallas estrechas.
  - [ ] Mostrar encabezados y una disposición móvil clara en Estadísticas.
  - [ ] Permitir zoom eliminando `user-scalable=no`.
  - [ ] Crear un modal reutilizable con nombre accesible, foco inicial, trap y restauración.
  - [ ] Corregir contraste del modo oscuro y revisar colores WCAG.
  - [ ] Agregar labels, `autocomplete`, `aria-live` y nombres para botones de iconos.
  - [ ] Separar errores de carga y creación en el dashboard.
  - [ ] Excluir al usuario actual del selector al crear una partida.
  - [ ] Conservar el destino original al iniciar sesión desde un deep link.
  - [ ] Corregir textos con problemas de codificación.
  - [ ] Sustituir `prompt()` y errores silenciosos por una interacción accesible.

- [ ] **P1 — Reducir lecturas, latencia y tamaño del cliente**
  - Prioridad: media.
  - Esfuerzo estimado: medio/alto.
  - Aplicada: pendiente.
  - [ ] Cargar las rutas de forma diferida para dividir el bundle principal.
  - [ ] Paginar el historial y ordenarlo por fecha de cierre.
  - [ ] Reemplazar la búsqueda limitada a los primeros 100 perfiles.
  - [ ] Evitar el patrón de consultas `1 + 2N` de Estadísticas.
  - [ ] Materializar resúmenes por usuario al finalizar una partida.
  - [ ] Evaluar caché de app-shell, funcionamiento offline y actualización de la PWA.
  - [ ] Configurar caché y cabeceras de seguridad en Firebase Hosting.

- [ ] **A1 — Definir y garantizar la privacidad estricta de avatares**
  - Prioridad: decisión de producto/privacidad.
  - Esfuerzo estimado: medio.
  - Aplicada: pendiente.
  - [ ] Decidir si la foto debe ser estrictamente privada o compartible mediante enlace.
  - [ ] Si debe ser privada, descargarla mediante `getBlob()` o `getBytes()` respetando Storage Rules.
  - [ ] Evitar persistir URLs de descarga de larga duración como garantía de privacidad.
  - [ ] Revocar los object URLs locales cuando dejan de utilizarse.
  - [ ] Actualizar textos y pruebas para que la promesa de privacidad coincida con la implementación.

## Fortalezas a conservar

- Separación clara entre rutas, componentes, servicios y utilidades.
- Firestore y Storage Rules con denegación predeterminada y pruebas negativas.
- Cierre de sesiones y creación de settlements delegados a Cloud Functions.
- Lockfiles, Node.js 22 para Functions y un gate amplio antes del despliegue.
- Soporte explícito para invitados con identificadores únicos.
