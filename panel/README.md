# Relay

Relay is an MVP workspace for education teams. It collects qualified leads from AI consultants, lets managers process those leads, and shows channel performance. It does not replace a CRM.

The app lives in `panel/` and is separate from the LEVEL website.

## Stack

React, Vite, TypeScript (strict), Tailwind CSS, shadcn-style UI primitives, Lucide, React Router, Firebase Authentication, Cloud Firestore, Firebase Storage rules, React Hook Form, Zod, TanStack Table, Recharts, i18next, Sonner.

Firebase JS SDK is pinned to 12.x because the current Firebase 13 packages require Node 24. TanStack Table is pinned to 8.x.

## Install

```bash
cd panel
npm install
```

## Environment

Copy `.env.example` to `.env`.

- `VITE_DATA_MODE=demo` runs a local workspace. Login still happens. Demo accounts never talk to Firebase.
- `VITE_DATA_MODE=firebase` uses Firebase Auth and Firestore. All `VITE_FIREBASE_*` values must be filled.

This workspace is currently configured for Firebase project `panel-6e766`.

Demo accounts:

- Owner: `owner@relay.demo` / `DemoOwner123!`
- Manager: `manager@relay.demo` / `DemoManager123!`

These demo passwords work only in local demo mode and in the Firebase emulator. The seed script creates the same accounts in a Firebase project only with private passwords passed through `SEED_OWNER_PASSWORD` and `SEED_MANAGER_PASSWORD`.

## Firebase

1. Create a Firebase project.
2. Enable Email/Password in Authentication. Do not enable public sign-up in the app. There is no registration page.
3. Create a Firestore database and a Storage bucket if you want logo and avatar uploads later.
4. Put the web app config into `.env` and set `VITE_DATA_MODE=firebase`.
5. Deploy rules:

```bash
firebase deploy --only firestore:rules,firestore:indexes,storage
```

For `panel-6e766`, Firestore security rules are already published. The Admin SDK account can write data and rules, but it cannot create composite indexes or enable Cloud Storage. Those two steps need a Google account that owns the project:

1. Open Firestore indexes and create the composites from `firestore.indexes.json`, or run the deploy command above after `firebase login`.
2. Enable Storage in the Firebase console, then deploy `storage.rules`.

The current panel queries use single-field ordering, so the workspace can load before the composite indexes exist. After the first load, leads, consultations, assistants, the open lead card, and dialog messages stay current through Firestore listeners. Demo mode updates another tab through the browser `storage` event. Logo and avatar uploads stay unused until Storage is enabled.

Unauthenticated users cannot read the database. A user can read only their organization. Clients cannot change `role` or `organizationId`. Managers can process leads in the sections the owner opened for them. Owners can also change organization settings, assistants, knowledge, qualification fields, and each manager's sections. The owner creates a manager from Settings, Team. That call needs the `createManager` function and the current Firestore rules. Do not publish them until that deploy is confirmed separately. Consultations and analytics events are read-only for the client. Members can add a manager message and queue an outbound reply for Telegram or WhatsApp. Channel workers deliver the message with the Admin SDK.

## First client account

Service account credentials stay on the machine that runs the script. Never put them in the frontend.

```bash
GOOGLE_APPLICATION_CREDENTIALS=./service-account.json \
npx tsx scripts/provision-org.ts \
  --email owner@example.com \
  --password 'a-strong-password' \
  --name 'Owner' \
  --org 'Academy name'
```

Add a manager to an existing organization:

```bash
GOOGLE_APPLICATION_CREDENTIALS=./service-account.json \
npx tsx scripts/provision-org.ts \
  --email manager@example.com \
  --password 'a-strong-password' \
  --name 'Manager' \
  --org-id ORGANIZATION_ID \
  --role manager
```

The script creates the Auth user, `users/{uid}`, the organization when needed, and `organizations/{orgId}/members/{uid}`. After the organization exists, the owner can create more managers from the panel. A manager created by the script receives all four sections.

## Demo data in Firestore

The browser demo does not write to Firebase. To load the same dataset into the emulator:

```bash
firebase emulators:start
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx scripts/seed.ts
```

For the dedicated demo project `panel-6e766`:

```bash
GOOGLE_APPLICATION_CREDENTIALS=./service-account.json \
FIREBASE_PROJECT_ID=panel-6e766 \
ALLOW_PRODUCTION_SEED=yes \
SEED_OWNER_PASSWORD='a-strong-password' \
SEED_MANAGER_PASSWORD='another-strong-password' \
npx tsx scripts/seed.ts
```

The seed script refuses to run against production unless `ALLOW_PRODUCTION_SEED=yes` and both `SEED_OWNER_PASSWORD` and `SEED_MANAGER_PASSWORD` are set to values other than the demo passwords. Do not seed a client organization.

The seed creates Auth users `demo-owner` and `demo-manager` and writes matching `users/{uid}` documents. Keep `service-account.json` on this machine only.

## Run

```bash
npm run dev
```

Open http://localhost:5174

## Production build

```bash
npm run typecheck
npm run lint
npm run build
npm run preview
```
