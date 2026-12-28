# Architecture

## Application

The UI talks to feature pages. Pages call `useWorkspace` and `useAuth`. Those hooks use a repository. The repository is either Firestore or the local demo store.

```text
pages -> providers/hooks -> repository -> Firestore or demo store
```

Firestore is not queried from presentational components. After the first load, the workspace and the lead card stay current through repository listeners: leads, consultations, assistants, the open lead, and its dialog messages.

Firestore keeps a persistent local cache shared by open tabs, so a later visit can read previously loaded documents from the browser. Server changes still arrive through the listeners.

The lead card first shows the lead already held by the loaded list, or the data cached from a recent opening. Notes, status history, and dialog messages load in parallel. The card reads only the messages of the conversation. Recently opened cards stay in memory, up to 30 leads. Hovering, focusing, or touching a lead link in the list starts that load before navigation. A live update that arrives while a request is in flight stays in the cache.

Saving a status, manager, contact date, or note updates the open card in place. Saving knowledge, organization settings, or channel state refreshes workspace data without the full-page loading skeleton. The list keeps its filters, search, status tab, sorting, and page while the user stays in the panel.

The leads list and the lead card are in the main bundle. Settings, the knowledge base, and assistant pages load as separate bundles. Demo mode notifies listeners in the same tab after a local change, as well as in other tabs through the `storage` event.

## Directories

- `src/app` providers, router, layout
- `src/components/ui` shared primitives
- `src/components/shared` page states, badges, period picker
- `src/features/*` one folder per product section
- `src/repositories` Firestore and demo implementations
- `src/services/firebase` client initialization
- `src/data/demo` consistent demo dataset
- `src/locales/{ru,kk,en}` all interface strings
- `scripts` seed and provisioning, Admin SDK only
- `functions` callable `createManager`, Admin SDK only

## Multi-tenant model

Every client user belongs to one organization.

```text
users/{uid}
  organizationId, role, displayName, photoUrl, locale, theme

organizations/{orgId}
  members/{uid}  role, status, allowedTabs
  leads/{leadId}
    notes/{noteId}
    activities/{activityId}
  conversations/{conversationId}
    messages/{messageId}
  outboundMessages/{messageId}
  consultations/{consultationId}
  assistants/{instagram|whatsapp|telegram}
  knowledgeBase/{entryId}
  qualificationFields/{fieldId}
  analyticsEvents/{eventId}
  notifications/{notificationId}
  integrations/{integrationId}
  settings/assistantDefaults
  settings/notifications
```

Messages are stored as a subcollection, not as an array on the conversation. Lists are capped: leads 400, consultations 800, events 800, notifications 40, messages 200.

## Auth and roles

Firebase Email/Password restores the session on reload. The app then loads `users/{uid}`. If that document is missing, the user is signed in but not provisioned.

Roles:

- `owner` manages organization settings, assistants, knowledge, qualification fields, and manager access.
- `manager` sees only the sections listed in `members/{uid}.allowedTabs`. A missing list keeps all four sections. The owner always sees every section.

The owner creates a manager through the callable function `createManager`. The function checks the owner token, creates the Auth user, and writes `users/{uid}` and `members/{uid}`. The password is not stored. The owner may later update only that manager's `allowedTabs`. The workspace load requests only the collections the signed-in manager is allowed to read.

The client may update only profile fields. Rules reject changes to role, organization, email, connection status of an assistant, and client writes to consultations. A manager cannot read leads, conversations, assistants, consultations, knowledge, assistant presets, or shared assistant defaults unless the matching section is in `allowedTabs`. Members can create a manager message and an outbound queue item for an existing Telegram or WhatsApp lead. Channel workers deliver those messages and update delivery status.

Members can mark a notification as read and clear the organization inbox. Clients still cannot create notifications. Clearing removes the inbox records; it does not change leads or other workspace data.

## Assistant state

`desiredEnabled` is what the organization wants. `connectionStatus` is the real channel state. A disconnected channel is never shown as connected. The WhatsApp process writes `connected` when the Baileys socket opens and `disconnected` when the socket closes, a QR is required, or the process stops.

Shared assistant settings live in `settings/assistantDefaults`. The panel edits that one document for every channel. Channel pages only change `desiredEnabled`. Telegram, WhatsApp, and Instagram consultants read the shared settings, active knowledge, and qualification fields from Firestore, then write conversations and leads with a service account.

## Analytics formulas

All figures come from `src/features/analytics/metrics.ts`.

- Consultation: one `consultations` record. It is not a message count.
- Unique interlocutors: distinct `contactId` on consultations in the period.
- Leads: leads whose `createdAt` is in the period.
- Consultation-to-lead conversion: leads / consultations. A zero denominator is shown as an em dash.
- Successful lead: status `converted`, set by a manager.
- Lead-to-sale conversion: converted leads / leads in the period. A zero denominator is shown as an em dash.
- Unprocessed: status `new`.
- Follow-up: status `follow_up`. Overdue means `nextContactAt` is in the past.
- After hours: consultation `outsideHours`, computed from the organization schedule when the demo data is created.
- Average first response: mean of `firstResponseMs` where the value exists. If none exist, the metric is omitted.

The channel comparison uses the same functions. Status and channel filters narrow the lead set; channel comparison still reports each channel for the selected period.

## Extension points

- Messenger backends can write conversations, messages, consultations, and leads with the Admin SDK.
- Sending a reply to a client from the lead card is temporarily disabled. The dialog remains available for reading. The delivery code stays in place behind `PANEL_REPLIES_ENABLED`, and `sendLeadMessage` and `retryLeadMessage` reject sending while that flag is off.
- The dialog keeps messages in chronological order and opens scrolled to the latest message. If the manager scrolls up to read older messages, a new message does not move that position.
- Managers can reply to a client from the lead card when sending is enabled again. The panel writes `outboundMessages`, and Telegram or WhatsApp delivers the text. Sending a Telegram reply does not pause the Telegram bot. A WhatsApp reply still records `botPaused`.
- The Telegram bot does not stop because of a stored pause, including after a handoff to a manager. Telegram lead writes store `botPaused: false`.
- A Telegram lead is created on the first saved turn, including `/start`, before the client gives a name or phone. Until a name is known, the lead shows the Telegram username or «Клиент Telegram». When the bot hands the request to a manager, the Telegram lead moves to `follow_up`, shown as «Повторный контакт».
- Manual bot pause controls are hidden on the lead card. The card does not show the consultation state, “Pause, manager writes”, or “Return the bot”. A lead where the client asked for a manager still shows that request, the messenger link, and “Take over”.
- The panel listens to Firestore for live lead, dialog, consultation, and assistant updates. Demo mode syncs the same tab and other tabs after a local change.
- An LLM worker can read assistant settings, qualification fields, and active knowledge entries.
- CRM connectors can store `crmExternalId` and `crmSyncStatus` on a lead. API secrets must stay on the server.
- CSV export already works in the browser.
- Storage rules allow an owner to upload an organization logo and a user to upload their own avatar.
