# Roadmap

## Implemented

- Demo mode with local login and a consistent fictional education-center dataset.
- Firebase Auth login, password visibility, validation, error mapping, password reset, logout, session restore, protected routes.
- No public registration.
- Owner and manager roles enforced in the UI and in Firestore rules.
- Overview, leads, lead detail, assistants, assistant settings, knowledge CRUD, analytics, integrations, settings.
- CSV export.
- RU / KZ / EN interface, light / dark / system theme.
- Firestore rules, indexes, Storage rules, seed script, provisioning script.
- Seed creates Auth accounts for the provisioned organization.
- Telegram runtime writes assistant `connectionStatus` (`connected` or `error`) after a turn.
- Sending a text reply to a client from the lead card is temporarily disabled. The dialog remains available for reading.
- The Telegram bot keeps consulting, including after a handoff to a manager. Pause controls are hidden on the lead card.
- A Telegram lead appears in the panel from the first saved turn. A handoff to a manager moves that lead to «Повторный контакт».

## Needs setup

- A real Firebase project and `.env` values before production use.
- Deployed Firestore and Storage rules.
- The web app domain must be listed in Firebase Authentication authorized domains.
- CORS is not required for Firebase itself.

## Known limits

- Demo mode stores data in `localStorage`. It is isolated from production Firebase.
- Analytics are computed in the browser from a capped query, not from pre-aggregated reports.
- Lead search and table pagination run on the loaded lead window.
- Password reset in demo mode only shows the confirmation. It does not send email.
- Logo and avatar upload UI is not built yet. Storage rules are ready.
- The production bundle is not code-split.

## Prepared integration points

- Bitrix24, amoCRM, and a custom webhook are listed and disabled.
- Leads already have `crmExternalId` and `crmSyncStatus`.
- Conversations and messages are stored for the panel dialog and manager replies.
- Assistant configuration is typed for the channel workers.

## Next stages

1. Real Instagram and WhatsApp connections using the same consultant runtime.
2. Server-side CRM sync without client-visible secrets.
3. Aggregated analytics for larger organizations.
