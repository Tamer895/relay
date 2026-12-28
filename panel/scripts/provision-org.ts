/**
 * Creates an organization and the first owner account.
 * Uses Firebase Admin. Never ship the service account to the browser.
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json \
 *   npx tsx scripts/provision-org.ts --email owner@example.com --password '...' --name 'Owner' --org 'Academy'
 *
 * Add a manager later:
 *   npx tsx scripts/provision-org.ts --email manager@example.com --password '...' --name 'Manager' --org-id ORG --role manager
 */
import {initializeApp, applicationDefault} from 'firebase-admin/app'
import {getAuth} from 'firebase-admin/auth'
import {getFirestore} from 'firebase-admin/firestore'

function arg(name: string) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const email = arg('email')
const password = arg('password')
const name = arg('name') ?? 'Owner'
const orgName = arg('org')
const orgIdArg = arg('org-id')
const role = arg('role') === 'manager' ? 'manager' : 'owner'

if (!email || !password) {
  console.error('Required: --email and --password')
  process.exit(1)
}
if (!orgIdArg && !orgName) {
  console.error('Pass --org for a new organization, or --org-id to add a member to an existing one.')
  process.exit(1)
}

initializeApp({credential: applicationDefault()})
const auth = getAuth()
const db = getFirestore()

async function main() {
  const user = await auth.createUser({email, password, displayName: name})
  const orgId = orgIdArg ?? db.collection('organizations').doc().id
  if (!orgIdArg) {
    await db.doc(`organizations/${orgId}`).set({
      name: orgName,
      description: '',
      logoUrl: null,
      email,
      phone: '',
      timezone: 'Asia/Almaty',
      createdAt: new Date(),
      updatedAt: new Date(),
    })
  }
  await db.doc(`users/${user.uid}`).set({
    email,
    displayName: name,
    photoUrl: null,
    organizationId: orgId,
    role,
    locale: 'ru',
    theme: 'system',
  })
  await db.doc(`organizations/${orgId}/members/${user.uid}`).set({
    email,
    displayName: name,
    role,
    status: 'active',
    ...(role === 'manager' ? {allowedTabs: ['leads', 'assistants', 'knowledge', 'settings']} : {}),
  })
  console.log(`Created ${role} ${email} in organization ${orgId}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
