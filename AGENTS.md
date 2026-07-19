# AGENTS.md — poker-track

## Status

**Planning phase.** No code has been written yet. The single source of truth is `poker-track-prompt.md`.

## Stack (committed)

- Frontend: HTML + CSS + JS vanilla (Svelte is a discussed option)
- Backend: Firebase (Firestore, Auth, Hosting, FCM)
- Mobile-first responsive web app (no native)

## Project structure

All planning lives in the root. When implementation starts, expected layout:
- `public/` or `src/` for frontend assets
- `functions/` for Firebase Cloud Functions (push notifications)
- `firestore.rules`, `firestore.indexes.json` for security / indexes
- `firebase.json` for Hosting + Functions config

## Conventions to follow

- **Moneda fija ARS** — no currency selector
- **Admin = creator of session** — per-session, not global
- **Guest players** (no account) are name-only, no push, auto-confirm buy-ins
- **Buy-ins track cash only** — chips are physical, not tracked in app
- **Rebuy = another buy-in** for the same player
- All timestamps stored as Firestore timestamps
- Settlement algorithm: greedy (largest debtor pays largest creditor)
- Multiple simultaneous active sessions allowed

## First-time setup (when starting code)

1. Create Firebase project, enable Auth (email/password), Firestore, Hosting, FCM
2. `npm init` at root if using Firebase CLI or bundler
3. Set up `firebase.json` and `.firebaserc`
