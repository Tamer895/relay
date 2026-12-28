/**
 * Seeds one demo organization into Firestore.
 * Run only against the emulator or a project you explicitly pass.
 *
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx scripts/seed.ts
 *
 * Dedicated demo project:
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json \
 *   FIREBASE_PROJECT_ID=panel-6e766 \
 *   ALLOW_PRODUCTION_SEED=yes \
 *   SEED_OWNER_PASSWORD='...' \
 *   SEED_MANAGER_PASSWORD='...' \
 *   npx tsx scripts/seed.ts
 *
 * Never run this against a client production organization.
 */
import {initializeApp, applicationDefault} from 'firebase-admin/app'
import {getAuth} from 'firebase-admin/auth'
import {getFirestore, Timestamp, type WriteBatch} from 'firebase-admin/firestore'
import {createDemoDataset, DEMO_ACCOUNTS} from '../src/data/demo/dataset.ts'

const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT
const productionSeed = process.env.ALLOW_PRODUCTION_SEED === 'yes'
if (!process.env.FIRESTORE_EMULATOR_HOST && !productionSeed) {
  console.error('Refusing to seed. Set FIRESTORE_EMULATOR_HOST, or ALLOW_PRODUCTION_SEED=yes for a dedicated demo project.')
  process.exit(1)
}

const productionPasswordVars: Record<string, string> = {
  'demo-owner': 'SEED_OWNER_PASSWORD',
  'demo-manager': 'SEED_MANAGER_PASSWORD',
}
const demoPasswords = new Set(DEMO_ACCOUNTS.map((account) => account.password))
const seedAccounts = DEMO_ACCOUNTS.map((account) => {
  if (!productionSeed) return account
  const variable = productionPasswordVars[account.uid]
  const password = variable ? process.env[variable] : undefined
  if (!password || demoPasswords.has(password)) {
    console.error(`Refusing to seed. Set ${variable ?? `a password for ${account.uid}`} to a private password that differs from the demo passwords.`)
    process.exit(1)
  }
  return {...account, password}
})

initializeApp(projectId ? {credential: applicationDefault(), projectId} : {credential: applicationDefault()})
const db = getFirestore()
const auth = getAuth()
const data = createDemoDataset()
const orgId = data.organization.id
const stamp = (iso: string) => Timestamp.fromDate(new Date(iso))

type Writer = {
  set: (path: string, value: Record<string, unknown>) => Promise<void>
  commit: () => Promise<void>
}

function createWriter(): Writer {
  let batch: WriteBatch = db.batch()
  let pending = 0
  const commit = async () => {
    if (pending === 0) return
    await batch.commit()
    batch = db.batch()
    pending = 0
  }
  return {
    async set(path, value) {
      batch.set(db.doc(path), value)
      pending += 1
      if (pending >= 400) await commit()
    },
    commit,
  }
}

async function ensureDemoAuthUsers() {
  const shouldCreate = productionSeed || Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST)
  if (!shouldCreate) {
    console.log('Skipping Auth users. Set ALLOW_PRODUCTION_SEED=yes or FIREBASE_AUTH_EMULATOR_HOST to create them.')
    return
  }

  for (const account of seedAccounts) {
    const member = data.members.find((item) => item.uid === account.uid)
    const displayName = member?.displayName ?? account.email
    try {
      await auth.getUser(account.uid)
      await auth.updateUser(account.uid, {
        email: account.email,
        password: account.password,
        displayName,
        emailVerified: true,
        disabled: false,
      })
      console.log(`Updated Auth user ${account.uid}`)
    } catch (error) {
      const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : ''
      if (code !== 'auth/user-not-found') throw error
      await auth.createUser({
        uid: account.uid,
        email: account.email,
        password: account.password,
        displayName,
        emailVerified: true,
      })
      console.log(`Created Auth user ${account.uid}`)
    }
  }
}

async function main() {
  await ensureDemoAuthUsers()

  const writer = createWriter()
  await writer.set(`organizations/${orgId}`, {...data.organization, createdAt: Timestamp.now(), updatedAt: Timestamp.now()})
  for (const member of data.members) {
    await writer.set(`organizations/${orgId}/members/${member.uid}`, member)
    await writer.set(`users/${member.uid}`, {
      email: member.email,
      displayName: member.displayName,
      photoUrl: null,
      organizationId: orgId,
      role: member.role,
      locale: 'ru',
      theme: 'system',
    })
  }
  for (const lead of data.leads) {
    await writer.set(`organizations/${orgId}/leads/${lead.id}`, {
      ...lead,
      createdAt: stamp(lead.createdAt),
      updatedAt: stamp(lead.updatedAt),
      nextContactAt: lead.nextContactAt ? stamp(lead.nextContactAt) : null,
    })
  }
  for (const note of data.notes) {
    await writer.set(`organizations/${orgId}/leads/${note.leadId}/notes/${note.id}`, {
      ...note,
      createdAt: stamp(note.createdAt),
      updatedAt: stamp(note.updatedAt),
    })
  }
  for (const activity of data.activities) {
    await writer.set(`organizations/${orgId}/leads/${activity.leadId}/activities/${activity.id}`, {
      ...activity,
      createdAt: stamp(activity.createdAt),
    })
  }
  for (const conversation of data.conversations) {
    await writer.set(`organizations/${orgId}/conversations/${conversation.id}`, {
      ...conversation,
      startedAt: stamp(conversation.startedAt),
      lastMessageAt: stamp(conversation.lastMessageAt),
    })
  }
  for (const message of data.messages) {
    await writer.set(`organizations/${orgId}/conversations/${message.conversationId}/messages/${message.id}`, {
      ...message,
      createdAt: stamp(message.createdAt),
    })
  }
  for (const consultation of data.consultations) {
    await writer.set(`organizations/${orgId}/consultations/${consultation.id}`, {
      ...consultation,
      startedAt: stamp(consultation.startedAt),
      endedAt: consultation.endedAt ? stamp(consultation.endedAt) : null,
    })
  }
  for (const assistant of data.assistants) {
    await writer.set(`organizations/${orgId}/assistants/${assistant.id}`, {
      ...assistant,
      lastActivityAt: assistant.lastActivityAt ? stamp(assistant.lastActivityAt) : null,
    })
  }
  await writer.set(`organizations/${orgId}/settings/assistantDefaults`, data.assistantDefaults)
  await writer.set(`organizations/${orgId}/settings/notifications`, data.notificationPrefs)
  for (const entry of data.knowledge) {
    await writer.set(`organizations/${orgId}/knowledgeBase/${entry.id}`, {
      ...entry,
      createdAt: stamp(entry.createdAt),
      updatedAt: stamp(entry.updatedAt),
      validUntil: entry.validUntil ? stamp(entry.validUntil) : null,
    })
  }
  for (const field of data.qualificationFields) {
    await writer.set(`organizations/${orgId}/qualificationFields/${field.id}`, {
      ...field,
      createdAt: stamp(field.createdAt),
      updatedAt: stamp(field.updatedAt),
    })
  }
  for (const notification of data.notifications) {
    await writer.set(`organizations/${orgId}/notifications/${notification.id}`, {
      ...notification,
      createdAt: stamp(notification.createdAt),
    })
  }
  await writer.commit()
  console.log(`Seeded ${data.leads.length} leads into ${orgId} with Auth UIDs demo-owner and demo-manager.`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
