# Plan de Implementación — Poker Cash Tracker

## Fase 0: Infraestructura Firebase
1. Crear proyecto Firebase (Auth, Firestore, Hosting, FCM)
2. Configurar `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`
3. Habilitar auth email/password, Firestore, Hosting, Cloud Messaging

## Fase 1: MVP (Core)
| # | Módulo | Detalle |
|---|--------|---------|
| 1 | **Auth** | Login + Registro (Firebase Auth), perfil básico |
| 2 | **Dashboard** | Lista de sesiones activas + botón "Nueva partida" |
| 3 | **Crear sesión** | Formulario: nombre opcional, seleccionar jugadores registrados + agregar invitados (solo nombre) |
| 4 | **Tabla de jugadores** | Tiempo real con Firestore listeners: jugadores (registrados + invitados), montos, total pozo |
| 5 | **Agregar compras (admin)** | Selector jugador + monto ARS, estado `pending`/`confirmed`/`rejected`/`cancelled` |
| 6 | **Confirmaciones push** | FCM: jugador registrado recibe notificación → acepta/rechaza; invitado confirmación automática |
| 7 | **Cierre de sesión** | Cash-outs → cálculo de netos → algoritmo greedy de liquidación óptima |
| 8 | **Responsive mobile-first** | CSS optimizado para celular |

## Fase 2: Features secundarias
- Rechazo de compra + alerta al admin
- Marcar transferencias como pagadas
- Historial de sesiones pasadas con detalle

## Fase 3: Mejoras futuras
- Edición de compras confirmadas
- Estadísticas por jugador (ganancias/pérdidas históricas)
- Exportación de resultados
- Tema oscuro

---

## Estructura de archivos esperada
```
poker-track/
├── public/           # Frontend (HTML/CSS/JS vanilla)
├── functions/        # Firebase Cloud Functions (FCM push notifications)
├── firestore.rules   # Reglas de seguridad
├── firestore.indexes.json
├── firebase.json
├── .firebaserc
└── poker-track-prompt.md
```

## Puntos clave a considerar
- **Moneda fija ARS** — sin selector
- **Admin = creador de sesión** — rol por sesión, no global
- **Jugadores invitados** — sin cuenta, sin push, confirmación automática
- **Rebuy** = otra compra al mismo jugador (sin lógica especial)
- **Múltiples sesiones activas** simultáneas
- **Liquidación greedy**: deudor más grande → acreedor más grande (mínimas transferencias)
