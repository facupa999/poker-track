@AGENTS.md

## Notas para Claude Code

- Verificación completa: `npm run check` (proyecto, tipado de Svelte, tests, reglas, dependencias y build). Las pruebas de navegador van aparte: `npm run test:e2e`. Ambas usan los emuladores de Firebase.
- `npm run deploy` publica en producción. No ejecutarlo, ni tampoco `firebase deploy` o `npm run migrate:active`, sin un pedido explícito del usuario.
- `functions/` está configurado para Node 22.
- Documentos de estado: `MEJORAS_PROPUESTAS.md` (mejoras y pendientes), `OPERATIONS.md` (operación), `TESTING.md` (casos manuales) y `RESULTADOS_TESTING.md` (resultados).
