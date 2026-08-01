# Repository Guidelines

## Project Structure & Module Organization

This is a Svelte 5 single-page app built with Vite and backed by Firebase.

- `src/routes/` contains routed screens such as `Dashboard.svelte` and `SessionView.svelte`.
- `src/components/` contains reusable UI components.
- `src/lib/` holds Firebase integration, services, and utilities. Put Firestore access in `src/lib/services/`; keep calculation helpers in `src/lib/utils/`.
- `src/app.css` defines global styling and `src/App.svelte` owns the router and app-wide behavior.
- `functions/index.js` contains Firebase Cloud Functions.
- `public/` contains PWA and static assets. Firebase security and deployment configuration lives in `firestore.rules`, `firestore.indexes.json`, and `firebase.json`.

## Build, Test, and Development Commands

Run commands from the repository root:

- `npm install` installs web-app dependencies.
- `npm run dev` starts the Vite development server.
- `npm run build` creates the production bundle in `dist/`.
- `npm run preview` serves the built bundle locally for a production-like check.
- `npm run deploy` builds the app and deploys Firebase hosting/configuration.
- `cd functions; npm install` installs Cloud Functions dependencies.
- `cd functions; npm run serve` starts the Functions emulator; `npm run deploy` deploys functions only.

## Coding Style & Naming Conventions

Use ES modules, two-space indentation, single quotes, and no unnecessary semicolons. Name Svelte components and routes in PascalCase (`PlayerTable.svelte`); use camelCase for functions, variables, and service modules (`sessionService.js`). Prefer small components and keep Firebase reads/writes out of route markup. Follow existing Svelte 5 rune patterns (`$state`, `$derived`) for reactive state.

## Testing Guidelines

There is no automated test runner configured. Before submitting changes, run `npm run build` and follow relevant manual cases in `TESTING.md`, especially authentication, session lifecycle, settlement calculations, responsive layouts, and notifications. For utility logic, cover normal, zero-value, cancelled, and multi-player cases manually. Add automated tests only with the required runner and script.

## Commit & Pull Request Guidelines

Use short, imperative commit subjects in the existing style, for example `fix PWA install button` or `add session history`. Keep each commit focused. Pull requests should explain the user-visible change, note Firebase rules/functions changes and required configuration, link the relevant issue when available, and include screenshots for UI or mobile-layout changes. Do not commit `.env`, build output, or generated Firebase cache files.

## Security & Configuration

Copy `.env.example` to `.env` and populate `VITE_FIREBASE_*` values locally. Treat Firebase configuration, Firestore rules, and notification behavior as one change set: validate least-privilege access in `firestore.rules` before deploying.
