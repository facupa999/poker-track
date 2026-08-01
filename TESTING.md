# Poker Cash Tracker — Pruebas Manuales

App en producción: https://poker-track-ebb4e.web.app

---

## 1. Auth (Registro + Login)

### 1.1 Registro
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Registro exitoso | Abrir app → click "Registrate" → completar nombre, email, contraseña → submit | Redirige al Dashboard. Ver "No hay partidas activas" |
| Email duplicado | Registrar con el mismo email otra vez | Muestra error: "email-already-in-use" |
| Contraseña corta | Usar contraseña < 6 caracteres | Muestra error de Firebase |
| Campos vacíos | Intentar submit sin completar | El navegador muestra "Completa este campo" (validación HTML5) |

### 1.2 Login con Google
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Login exitoso | Click "Ingresar con Google" → elegir cuenta | Redirige al Dashboard. Primera vez: crea doc en Firestore |
| Cancelar popup | Click "Ingresar con Google" → cerrar popup | No pasa nada, sigue en Login |
| Distinta cuenta | Cerrar sesión → Google → elegir otra cuenta | Redirige al Dashboard con la nueva cuenta |

### 1.3 Login con email
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Login exitoso | Email + contraseña correctos → submit | Redirige al Dashboard |
| Contraseña incorrecta | Email correcto + contraseña incorrecta | Muestra error: "invalid-credential" |
| Usuario inexistente | Email no registrado | Misma respuesta genérica |

### 1.4 Logout
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Cerrar sesión | Click "Salir" (top-right del Dashboard) | Redirige al Login |

---

## 2. Dashboard

### 2.1 Sin sesiones
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Empty state | Usuario nuevo, aún sin partidas | Muestra "No tenés partidas activas. Creá una nueva o esperá que te inviten" |

### 2.2 Con sesiones activas
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Ver sesiones | Crear una partida, volver al Dashboard | Aparece tarjeta con nombre y cantidad de jugadores |
| Entrar a sesión | Click en una tarjeta | Navega a la vista de la sesión |

---

## 3. Crear partida

### 3.1 Modal nueva partida
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Abrir modal | Click botón + (abajo a la derecha) | Se abre modal "Nueva partida" |
| Cerrar modal | Click fuera del modal o "Cancelar" | Se cierra sin crear nada |

### 3.2 Selección de jugadores
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Buscar registrado | Escribir nombre en "Buscar jugador registrado..." | Aparecen sugerencias debajo |
| Agregar registrado | Click en una sugerencia | Aparece en la lista de seleccionados |
| Agregar invitado | Escribir nombre en "Nombre de invitado..." + click "Agregar" | Aparece en lista con badge "invitado" |
| Agregar mismo invitado dos veces | Escribir + agregar el mismo nombre dos veces | Se muestran como dos jugadores distintos; compras, cash-outs y liquidación no se mezclan |
| Quitar jugador | Click "x" al lado del nombre | Desaparece de la lista |

### 3.3 Creación
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Crear sin nombre | Dejar nombre vacío, al menos 1 jugador → "Crear partida" | Se crea con nombre "Partida sin nombre" |
| Crear con nombre | Poner nombre opcional → "Crear partida" | Se crea con ese nombre |
| Sin jugadores | Intentar crear sin seleccionar nadie | Botón "Crear partida" deshabilitado |

---

## 4. Sesión activa — Admin

### 4.1 Tabla de jugadores
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Ver jugadores | Entrar a una sesión recién creada | Aparecen tarjetas con cada jugador y $0 |
| Pozo total | Misma pantalla | "Pozo total $0" al final |

### 4.2 Agregar compra (Buy-in)
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Ver formulario | Admin ve formulario "Agregar compra" | Selector de jugador + campo monto |
| Seleccionar jugador | Elegir del dropdown | Se habilita el monto |
| Ingresar monto | Poner número > 0 | Se habilita "Agregar" |
| Agregar buy-in | Submit | Aparece en la tarjeta del jugador con ⏳ (pendiente) y badge "1 pend." si es registrado |
| Rebuy | Agregar otra compra al mismo jugador | Aparece como un chip más |

### 4.3 Confirmación automática (invitados)
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Buy-in a invitado | Agregar compra a jugador con badge "inv" | Aparece inmediatamente como ✓ confirmado |
| Ver estado | Tabla del admin | Chip verde con ✓ |

### 4.4 Confirmación manual (registrados)
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Buy-in a registrado | Agregar compra a jugador registrado | Aparece con ⏳ pendiente |
| Notificación push | (Si se configuró FCM) | El jugador recibe push "Compra pendiente" |

### 4.5 Finalizar sesión
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Ver botón | Admin en sesión activa | Botón "Finalizar sesión" visible |
| Con compras pendientes | Si hay compras ⏳ | Botón oculto, muestra "Hay compras pendientes de confirmar" |
| Sin pendientes | Todas las compras confirmadas/automáticas | Botón "Finalizar sesión" habilitado |

---

## 5. Sesión activa — Jugador registrado

### 5.1 Confirmar/Rechazar compra
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Ver compras pendientes | Abrir sesión donde te agregaron una compra | Aparece sección "Tus compras pendientes" con botones |
| Confirmar | Click "✓ Confirmar" | Chip cambia a ✓, badge "pend." desaparece para el admin |
| Rechazar | Click "✗ Rechazar" | Chip cambia a ✗, el admin lo ve al instante |

### 5.2 Tabla en tiempo real
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Realtime | Dos dispositivos: admin agrega compra, jugador mira la app | Aparece automáticamente sin recargar |

---

## 6. Cierre y liquidación

### 6.1 Cash-outs
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Ingresar cash-outs | Admin click "Finalizar sesión" → aparece formulario con inputs por jugador | Campo para cada jugador |
| Dejar en 0 | Si un jugador no ganó nada | Poner 0 o vacío |
| Calcular | Completar todos → "Calcular liquidación" | Se muestran transferencias sugeridas |
| Editar cash-outs | Desde liquidación, click "Editar cash-outs" | Se recuperan los importes actuales; al guardar se reemplazan sin duplicar registros |
| Total inválido | Ingresar cash-outs cuya suma difiere del pozo confirmado → "Cerrar sesión" | El cierre falla y muestra que ambos totales deben coincidir |

### 6.2 Algoritmo greedy
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Escenario simple | 2 jugadores: A metió $1000, B metió $500, ambos cobran $750 → A debe $250 a B | "A → $250 → B" |
| Escenario múltiple | A debe $1000, B debe $500, C cobra $1200, D cobra $300 | Transferencias mínimas (≤ 3) |

### 6.3 Cerrar sesión
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Guardar settlements | Admin click "Cerrar sesión" | Sesión pasa a `closed`, liquidación guardada en Firestore |
| Verificar | Volver al Dashboard | Sesión ya no aparece en "Partidas activas" |

### 6.4 Marcar como pagado
| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Marcar transferencia | Click "Marcar pagado" en una transferencia | Cambia a "✓ Pagado" con fondo verde |
| Permiso de pago | Abrir una transferencia como tercero no involucrado | No aparece "Marcar pagado"; admin, pagador y receptor sí pueden marcarla |

---

## 7. Reglas de negocio

| Regla | Cómo probarla | Resultado esperado |
|---|---|---|
| No se puede cerrar sesión con compras pendientes | Admin intenta finalizar con buy-in ⏳ | Botón deshabilitado, muestra advertencia |
| Invitados no confirman | Buy-in a invitado | Aparece directamente confirmado |
| Solo admin agrega compras | Jugador no-admin intenta ver formulario | No ve el formulario "Agregar compra" |
| No-admin no ve botón finalizar | Jugador entra a sesión activa | No ve "Finalizar sesión" |
| Integridad al cerrar | Click rápido dos veces "Cerrar sesión" | Se crea una sola liquidación y la sesión queda cerrada una sola vez |
| Sesión cerrada inmutable | Intentar crear/editar buy-ins o cash-outs tras cerrar (cliente o consola) | Firestore rechaza la operación |
| Múltiples sesiones activas | Crear 2+ partidas | Dashboard muestra todas |

---

## 8. Notificaciones push (FCM)

| Paso | Cómo probarlo | Resultado esperado |
|---|---|---|
| Permiso | Abrir app → se solicita permiso de notificaciones | El navegador pregunta "¿Permitir notificaciones?" |
| Push al agregar buy-in | Admin agrega buy-in a jugador registrado con FCM token | Jugador recibe notificación |
| Push al rechazar | Jugador rechaza compra | Admin recibe notificación |
| Push en primer plano | Mantener la app abierta y recibir un push | El navegador muestra la notificación sin requerir que la app esté en segundo plano |

*Nota: Las notificaciones push requieren plan Blaze y FCM configurado.*

---

## 9. Responsive / Mobile

| Prueba | Cómo probarlo | Resultado esperado |
|---|---|---|
| Viewport 375px (iPhone SE) | DevTools → responsive mode 375×667 | Todo se ve bien, sin scroll horizontal |
| Viewport 414px (iPhone Plus) | DevTools → 414×896 | Igual |
| Viewport 360px (Android) | DevTools → 360×800 | Igual |
| Safe areas | En iPhone con notch/ Dynamic Island | Contenido no solapado con notch |
| Touch targets | Todos los botones en vista mobile | Mínimo 44×44px, fácil de tocar |
| Teclado en inputs | Focus en input de monto/modal | No hace zoom (font-size 16px) |

---

## Resumen de flujo completo

```
1. Registrarse → Dashboard vacío
2. Crear partida con 2 registrados + 1 invitado
3. Como admin, agregar compras a cada uno
4. En otro dispositivo, loguearse como jugador y confirmar/rechazar
5. Verificar que la tabla se actualiza en vivo
6. Completar todos los cash-outs
7. Verificar transferencias
8. Cerrar sesión
9. Volver al Dashboard → sesión ya no aparece en activas
```
