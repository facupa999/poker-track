# Repository Guidelines

## Project Structure & Module Organization

This is a Svelte 5 SPA built with Vite and Firebase.

- `src/routes/` contains routed screens such as `Dashboard.svelte`, `SessionView.svelte`, and `Profile.svelte`.
- `src/components/` contains reusable UI components.
- `src/lib/` holds Firebase integration, services, and utilities. Put Firestore access in `src/lib/services/` and calculations in `src/lib/utils/`. User data is in `users/`; the player picker uses `publicProfiles/`.
- `src/app.css` defines global styling and `src/App.svelte` owns the router and app-wide behavior.
- `functions/index.js` contains Firebase Cloud Functions.
- `public/` contains PWA and static assets. Firebase security and deployment configuration lives in `firestore.rules`, `storage.rules`, `firestore.indexes.json`, and `firebase.json`.
- `tests/` contains Firestore Rules tests; utility tests live beside their source as `*.test.js`.

## Build, Test, and Development Commands

Run commands from the repository root:

- `npm install` installs web-app dependencies.
- `npm run dev` starts the Vite development server.
- `npm run build` creates the production bundle in `dist/`.
- `npm run test` runs unit tests with Vitest.
- `npm run test:rules` runs Firestore Rules tests through the Firebase Emulator.
- `npm run preview` serves the built bundle locally for a production-like check.
- `npm run deploy` builds the app and deploys Firebase hosting/configuration.
- `cd functions; npm install` installs Cloud Functions dependencies.
- `cd functions; npm run serve` starts the Functions emulator; `npm run deploy` deploys functions only.

## Coding Style & Naming Conventions

Use ES modules, two-space indentation, single quotes, and no unnecessary semicolons. Name Svelte components and routes in PascalCase (`PlayerTable.svelte`); use camelCase for functions, variables, and service modules (`sessionService.js`). Prefer small components and keep Firebase reads/writes out of route markup. Follow existing Svelte 5 rune patterns (`$state`, `$derived`) for reactive state.

## Testing Guidelines

Run `npm run test` and `npm run build` before submitting changes. Run `npm run test:rules` after changing Firestore Rules, roles, or write flows. Follow the remaining relevant manual cases in `TESTING.md`, especially authentication, session lifecycle, profile photos, notifications, and responsive layouts.

## Commit & Pull Request Guidelines

Use short, imperative commit subjects in the existing style, for example `fix PWA install button` or `add session history`. Keep each commit focused. Pull requests should explain the user-visible change, note Firebase rules/functions changes and required configuration, link the relevant issue when available, and include screenshots for UI or mobile-layout changes. Do not commit `.env`, build output, or generated Firebase cache files.

## Security & Configuration

Copy `.env.example` to `.env` and populate `VITE_FIREBASE_*` values locally. Deploy Hosting, Functions, Firestore Rules, and Storage Rules together when a change spans them. Keep email, FCM tokens, and profile photo URLs in `users/`, never in `publicProfiles/`. Never commit `functions/service-account.json`; use it only to run the active-session migration.
