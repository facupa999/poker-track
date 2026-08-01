# Resultados de Testing — Poker Cash Tracker

> **Convención:** Este archivo se actualiza cada vez que se corrigen bugs o se agregan tests.  
> No dejar bugs como pendientes sin actualizar su estado.

App: https://poker-track-ebb4e.web.app
Fecha: 28/07/2026

---

## Resumen

| Estado | Cantidad |
|---|---|
| ✅ Passed | 14 |
| ❌ Failed / Bugs | 7 (7 fixeados, 0 sin fix) |
| ⚠️ No probables | 5 |
| Fixes deployados | 7 |

---

## 1. Auth (Registro + Login)

### 1.1 Registro
| Prueba | Resultado | Notas |
|---|---|---|
| Registro exitoso | ⚠️ No probado | Usuario ya existente |
| Email duplicado | ⚠️ No probado | |
| Contraseña corta | ⚠️ No probado | |
| Campos vacíos | ⚠️ No probado | |

### 1.2 Login
| Prueba | Resultado | Notas |
|---|---|---|
| Login exitoso | ✅ PASSED | Redirige al Dashboard |
| Contraseña incorrecta | ⚠️ No probado | |
| Usuario inexistente | ⚠️ No probado | |

### 1.3 Logout
| Prueba | Resultado | Notas |
|---|---|---|
| Cerrar sesión | ❌ FAILED | Click en "Salir" no redirige al Login. Posible bug en auth flow. |

---

## 2. Dashboard

| Prueba | Resultado | Notas |
|---|---|---|
| Empty state (sin sesiones) | ✅ PASSED | Muestra "No tenés partidas activas" correctamente |
| Ver sesiones activas | ❌ FAILED | Las sesiones no aparecen en el Dashboard. Bug: `createSession` no incluía `createdBy` en `playerIds` → **fixeado** |
| Entrar a sesión | ✅ PASSED | Por URL directa funciona |

---

## 3. Crear partida

### 3.1 Modal
| Prueba | Resultado | Notas |
|---|---|---|
| Abrir modal (click +) | ✅ PASSED | Se abre con "Nueva partida" |
| Cerrar con Cancelar | ✅ PASSED | Se cierra sin crear nada |

### 3.2 Selección de jugadores
| Prueba | Resultado | Notas |
|---|---|---|
| Buscar jugador registrado | ❌ FAILED | `getAllPlayers()` no retorna nada. Bug: `firestore.rules` bloqueaba lectura de `users` → **fixeado**. Además, `register()` no creaba documento en `users` → **fixeado** |
| Agregar invitado | ✅ PASSED | Aparece en lista con badge "invitado" |
| Agregar mismo invitado dos veces | ⚠️ No probado | |
| Quitar jugador (x) | ✅ PASSED | Desaparece de la lista |

### 3.3 Creación
| Prueba | Resultado | Notas |
|---|---|---|
| Crear sin nombre | ✅ PASSED | Se crea con nombre vacío |
| Crear con nombre | ✅ PASSED | Se crea correctamente |
| Sin jugadores | ✅ PASSED | Botón deshabilitado |

---

## 4. Sesión activa — Admin

### 4.1 Tabla de jugadores
| Prueba | Resultado | Notas |
|---|---|---|
| Ver jugadores | ✅ PASSED | Tarjetas con cada jugador y $0 |
| Pozo total | ✅ PASSED | "Pozo total $0" al final |

### 4.2 Agregar compra (Buy-in)
| Prueba | Resultado | Notas |
|---|---|---|
| Ver formulario | ✅ PASSED | Selector + campo monto |
| Seleccionar jugador | ✅ PASSED | Se habilita monto |
| Ingresar monto > 0 | ✅ PASSED | Se habilita "Agregar" |
| Agregar buy-in | ✅ PASSED | Aparece con ⏳ y badge "1 pend." |
| Rebuy | ✅ PASSED | Se agrega más chips al mismo jugador |

### 4.3 Confirmación automática (invitados)
| Prueba | Resultado | Notas |
|---|---|---|
| Buy-in a invitado → ✓ confirmado | ❌ FAILED | Aparecía como ⏳ en vez de ✓. Bug: `addBuyin` siempre usaba `status: 'pending'` → **fixeado** (auto-confirm si `!playerId`) |
| Ver estado | ❌ FAILED | Chip muestra ⏳ en vez de ✓ |

### 4.4 Confirmación manual (registrados)
| Prueba | Resultado | Notas |
|---|---|---|
| Buy-in a registrado con ⏳ | ⚠️ No probado | No hay jugadores registrados en el sistema |
| Notificación push | ⚠️ No probado | Requiere FCM |

### 4.5 Finalizar sesión
| Prueba | Resultado | Notas |
|---|---|---|
| Botón visible | ✅ PASSED | Aparece cuando no hay compras pendientes |
| Con compras pendientes | ✅ PASSED | Botón oculto, muestra "Hay compras pendientes de confirmar" |
| Sin pendientes | ⚠️ No probado | No se pudo confirmar compras para probar |

---

## 5. Sesión activa — Jugador registrado

| Prueba | Resultado | Notas |
|---|---|---|
| Confirmar/Rechazar compra | ⚠️ No probado | No hay segundo usuario registrado |
| Tabla en tiempo real | ⚠️ No probado | Requiere dos dispositivos |

---

## 6. Cierre y liquidación

| Prueba | Resultado | Notas |
|---|---|---|
| Cash-outs | ⚠️ No probado | Compras pendientes bloquean finalizar sesión |
| Algoritmo greedy | ⚠️ No probado | |
| Cerrar sesión | ⚠️ No probado | |
| Marcar como pagado | ⚠️ No probado | |

---

## 7. Reglas de negocio

| Regla | Resultado | Notas |
|---|---|---|
| No cerrar con compras ⏳ | ✅ PASSED | Botón oculto, muestra advertencia |
| Invitados no confirman | ❌ FAILED | Deberían auto-confirmar → **fixeado** |
| Solo admin agrega compras | ✅ PASSED | Formulario visible solo para admin |
| No-admin no ve finalizar | ⚠️ No probado | |
| Múltiples sesiones activas | ⚠️ No probado | |

---

## 8. Notificaciones push (FCM)

| Prueba | Resultado | Notas |
|---|---|---|
| Permiso | ⚠️ No probado | |
| Push al agregar buy-in | ⚠️ No probado | Requiere plan Blaze + FCM |
| Push al rechazar | ⚠️ No probado | |

---

## 9. Responsive / Mobile

| Prueba | Resultado | Notas |
|---|---|---|
| 375px (iPhone SE) | ✅ PASSED | scrollWidth 360 ≤ clientWidth 360 |
| 414px (iPhone Plus) | ✅ PASSED | scrollWidth 414 ≤ clientWidth 414 |
| 360px (Android) | ✅ PASSED | scrollWidth 360 ≤ clientWidth 360 |
| Touch targets ≥ 44px | ✅ PASSED | Botón "←" ahora cumple 44x44px (padding aumentado a 0.5rem 0.85rem + min-height/min-width) |
| Teclado en inputs | ⚠️ No probado | |

---

## Bugs encontrados y fixes aplicados

### Bug 1: Índice Firestore faltante
- **Archivo**: `firestore.indexes.json`
- **Problema**: La query `getActiveSessions` en `sessionService.js:37` usaba `where('playerIds', 'array-contains', userId)`, `where('status', '==', 'active')`, `orderBy('createdAt', 'desc')` pero no existía el índice compuesto.
- **Fix**: ✅ Agregado índice compuesto a `firestore.indexes.json` y deployado.

### Bug 2: Reglas Firestore bloquean lectura de usuarios
- **Archivo**: `firestore.rules:5`
- **Problema**: `match /users/{userId}` tenía `allow read: if request.auth.uid == userId`, pero `getAllPlayers` necesita leer todos los usuarios.
- **Fix**: ✅ Cambiado a `allow read: if request.auth != null`.

### Bug 3: Creador no puede leer su propia sesión
- **Archivo**: `firestore.rules:9`
- **Problema**: `allow read: if request.auth.uid in resource.data.playerIds` - si el creador no se agrega como jugador, no puede leer la sesión.
- **Fix**: ✅ Agregado `|| request.auth.uid == resource.data.createdBy`.

### Bug 4: createSession no incluye createdBy en playerIds
- **Archivo**: `src/lib/services/sessionService.js:18`
- **Problema**: `playerIds` solo incluía usuarios con `userId`, el creador quedaba fuera si solo agregaba invitados.
- **Fix**: ✅ `const playerIds = [...new Set([...players.filter((p) => p.userId).map((p) => p.userId), createdBy])]`

### Bug 5: addBuyin no auto-confirma invitados
- **Archivo**: `src/lib/services/buyinService.js:17-27`
- **Problema**: Siempre usaba `status: 'pending'` incluso para invitados.
- **Fix**: ✅ `status: isGuest ? 'confirmed' : 'pending'`, `confirmedAt: isGuest ? serverTimestamp() : null`

### Bug 6: register() no crea documento en users collection
- **Archivo**: `src/lib/auth.js:14`
- **Problema**: `register()` creaba el usuario en Auth pero no en Firestore, por lo que `getAllPlayers()` nunca devolvía nada.
- **Fix**: ✅ `await setDoc(doc(db, 'users', cred.user.uid), { displayName, email, createdAt })`

### Bug 7: Touch targets < 44px
- **Archivo**: `src/routes/SessionView.svelte:147`
- **Problema**: Botón "←" mide 35x32px (debajo del mínimo de 44x44px para móviles)
- **Fix**: ✅ Padding aumentado de `0.3rem 0.65rem` a `0.5rem 0.85rem`.

### Bug 8: Logout no redirige
- **Archivo**: `src/routes/Dashboard.svelte:45`
- **Problema**: Click en "Salir" no redirige al Login.
- **Fix**: ✅ Cambiado de `onclick={logout}` a `onclick={async () => { await logout(); push('/login') }}`.

---

## Archivos modificados

```
firestore.indexes.json                    - Índice compuesto para sessions
firestore.rules                           - Reglas de lectura de usuarios y sesiones
src/lib/services/sessionService.js        - createdBy en playerIds
src/lib/services/buyinService.js          - Auto-confirm para invitados
src/lib/auth.js                           - Crear documento en users al registrarse
src/routes/Dashboard.svelte               - Fix logout redirect + error states
src/routes/SessionView.svelte             - Fix touch targets + error states
src/routes/History.svelte                 - Nueva página de historial
src/App.svelte                            - Ruta /history
src/components/PlayerSelector.svelte      - Loading indicator + error handling
src/components/BuyinForm.svelte           - Error handling
src/components/CashoutForm.svelte         - Saving state + error handling
src/components/PlayerTable.svelte         - Error handling en confirmar/rechazar
src/components/TransferList.svelte        - Error handling en marcar pagado
```

## Deploy

Todos los fixes fueron deployados exitosamente con:
- `firebase deploy --only firestore:indexes`
- `firebase deploy --only firestore:rules`
- `npm run deploy` (hosting + functions)

**Nota histórica**: El CDN de Firebase Hosting puede tardar algunos minutos en propagar los cambios de JS. Con la actualización de 01/08/2026, los usuarios existentes generan su `publicProfiles/{userId}` al iniciar sesión; no requieren edición manual de `users`.

---

## Actualización de integridad y privacidad — 01/08/2026

Estado: **implementado localmente; pendiente de pruebas manuales y despliegue**.

| Área | Cambio aplicado | Verificación pendiente |
|---|---|---|
| Reglas Firestore | Datos privados del usuario restringidos al propietario; perfiles públicos separados; sólo admin modifica movimientos activos | Probar con admin, participante y tercero |
| Cierre | Transacción única con validación de compras pendientes y de igualdad entre pozo y cash-outs | Doble click, error de total y reintento |
| Cash-outs | Reemplazo atómico y edición previa al cierre | Confirmar que no se duplican registros |
| Invitados | ID único por invitado aunque repitan nombre | Cargar dos invitados con el mismo nombre |
| Liquidación | Compras rechazadas excluidas de pozo, CSV y estadísticas | Rechazar una compra y cerrar |
| Pagos | Sólo admin, pagador o receptor pueden marcar una transferencia | Abrir como tercero e involucrados |
| FCM | Mensajes mostrados con la app en primer plano | Probar con permiso concedido |

Validación técnica ejecutada: `npm.cmd run build` ✅. El emulador de Firestore no pudo iniciarse porque falta Java en el entorno local.
