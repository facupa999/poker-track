# Operación y control de costos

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
