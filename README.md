# Daybreak Inbox

Daybreak Inbox is a Google Workspace morning dashboard for bringing email triage, calendar alerts, tasks, personal notes, reminders, and wellbeing tracking into one responsive workspace. It uses Firebase for Google sign-in and private user data, and a small Express server for AI-assisted briefings and capture tools.

## What it includes

- Sort Gmail threads into **Action Needed**, **Waiting on Reply**, and **FYI**; search, inspect, star, mark read, archive, and reply from the workspace.
- Review Google Calendar events, set event alarms, and create or remove calendar events.
- Read and update Google Tasks, alongside private notes, reminders, preferences, and wellbeing entries.
- Ask Gemini for a morning brief, thread assistance, quick-capture parsing, and wellbeing insights.
- Keep account data scoped to the signed-in user through Cloud Firestore rules.

Google sign-in requests Gmail modify, Calendar events, and Google Tasks access. Gmail, Calendar, and Tasks actions affect the connected Google account, so review the confirmation shown before submitting an action.

## Run locally

Requirements: a supported Node.js release and npm.

```sh
npm install
```

Create a `.env` file from `.env.example`, then add a Gemini API key to `GEMINI_API_KEY`. Keep `.env` private and do not commit real API keys. Start the combined Express and Vite development server:

```sh
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). `npm run build` creates the production frontend in `dist`; `npm start` serves that build with the Express API. `npm run lint` runs the TypeScript check. This repository does not currently define an `npm test` script.

## Firebase and Google setup

The repository includes a Firebase web app configuration in [`firebase-applet-config.json`](firebase-applet-config.json). Firebase web configuration is visible to browsers; it is not a place for private API secrets. Configure Google sign-in for the Firebase project, authorize the local and deployed hostnames, and enable the Gmail, Calendar, and Tasks APIs for the Google OAuth application. Google may require OAuth consent-screen setup and verification before external users can use sensitive scopes.

Create or select the Firestore database used by this app, then deploy [`firestore.rules`](firestore.rules) before enabling user data. The rules use a default deny policy and require a verified account owner for user documents. Configure and test the rules when adding or changing collections.

The Express AI routes verify a Firebase ID token and require `GEMINI_API_KEY` on the server. Never put that Gemini key in frontend code or in `firebase-applet-config.json`.

## Main files

- `src/App.tsx` — dashboard sections and integration workflows
- `src/lib/` — Firebase data, authentication, Gmail, Calendar, Tasks, and formatting helpers
- `src/components/` — dashboard views and controls
- `server.ts` — authenticated Gemini API routes and development/production server
- `firestore.rules` — access rules for account data
- `security_spec.md` — data invariants and adversarial cases for rule review

## Current status

This is an early-stage application. Production readiness depends on configuring and verifying the Firebase project, Google OAuth consent and scopes, Gmail/Calendar/Tasks API access, and the server-side Gemini secret. The app handles personal email and wellbeing data; deploy only with access rules and OAuth settings reviewed for the intended audience.
