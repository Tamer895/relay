import {generateKeyPairSync} from 'node:crypto'
import {persistConsultationTurn, loadConversationContext, loadLeadPause} from '../src/leads.js'
import {replyAnnouncesHandoff} from '../src/prompt.js'
import type {ConsultantSnapshot, FirebaseAccess} from '../src/types.js'

const {privateKey} = generateKeyPairSync('rsa', {modulusLength: 2048})
const access: FirebaseAccess = {
  projectId: 'local-test',
  orgId: 'org-test',
  account: {
    client_email: 'test@example.com',
    private_key: privateKey.export({type: 'pkcs8', format: 'pem'}).toString(),
    project_id: 'local-test',
  },
}

type Stored = Record<string, unknown>
const store = new Map<string, Stored>()

function encode(value: unknown): unknown {
  if (value === null || value === undefined) return {nullValue: null}
  if (typeof value === 'boolean') return {booleanValue: value}
  if (typeof value === 'number') return Number.isInteger(value) ? {integerValue: String(value)} : {doubleValue: value}
  if (value instanceof Date) return {timestampValue: value.toISOString()}
  if (Array.isArray(value)) return {arrayValue: {values: value.map(encode)}}
  if (typeof value === 'object') {
    return {mapValue: {fields: Object.fromEntries(Object.entries(value as Stored).map(([key, item]) => [key, encode(item)]))}}
  }
  return {stringValue: String(value)}
}

function decode(value: any): unknown {
  if (!value || typeof value !== 'object') return null
  if ('nullValue' in value) return null
  if ('booleanValue' in value) return value.booleanValue
  if ('integerValue' in value) return Number(value.integerValue)
  if ('doubleValue' in value) return value.doubleValue
  if ('timestampValue' in value) return value.timestampValue
  if ('stringValue' in value) return value.stringValue
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(decode)
  if ('mapValue' in value) return Object.fromEntries(Object.entries(value.mapValue.fields ?? {}).map(([key, item]) => [key, decode(item)]))
  return null
}

function documentPath(url: string): string {
  const marker = '/documents/'
  const index = url.indexOf(marker)
  return decodeURIComponent(url.slice(index + marker.length).split('?')[0] ?? '')
}

const calls = {commit: 0, patch: 0}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input)
  if (url.startsWith('https://oauth2.googleapis.com/token')) {
    return Response.json({access_token: 'test-token', expires_in: 3600})
  }
  if (url.includes(':commit')) {
    calls.commit += 1
    const body = JSON.parse(String(init?.body ?? '{}')) as {writes?: Array<{update?: {name?: string; fields?: Record<string, unknown>}; updateMask?: {fieldPaths?: string[]}}>}
    for (const write of body.writes ?? []) {
      const name = write.update?.name ?? ''
      const path = decodeURIComponent(name.split('/documents/')[1] ?? '')
      const incoming = Object.fromEntries(Object.entries(write.update?.fields ?? {}).map(([key, value]) => [key, decode(value)]))
      store.set(path, write.updateMask ? {...(store.get(path) ?? {}), ...incoming} : incoming)
    }
    return Response.json({writeResults: []})
  }
  if (url.includes(':runQuery')) {
    const body = JSON.parse(String(init?.body ?? '{}'))
    const parent = documentPath(url.replace(':runQuery', ''))
    const collectionId = body.structuredQuery?.from?.[0]?.collectionId
    const filter = body.structuredQuery?.where?.fieldFilter
    const documents = [...store.entries()]
      .filter(([path]) => path.startsWith(`${parent}/`) && path.slice(parent.length + 1).split('/')[0] === collectionId && path.slice(parent.length + 1).split('/').length === 2)
      .filter(([, data]) => !filter || data[filter.field.fieldPath] === decode(filter.value))
      .map(([path, data]) => ({
        document: {
          name: `projects/local-test/databases/(default)/documents/${path}`,
          fields: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)])),
        },
      }))
    return Response.json(documents)
  }
  const path = documentPath(url)
  const method = init?.method ?? 'GET'
  if (method === 'PATCH') {
    calls.patch += 1
    const body = JSON.parse(String(init?.body ?? '{}'))
    const incoming = Object.fromEntries(Object.entries(body.fields ?? {}).map(([key, value]) => [key, decode(value)]))
    const merge = url.includes('updateMask')
    store.set(path, merge ? {...(store.get(path) ?? {}), ...incoming} : incoming)
    return Response.json({name: path, fields: body.fields})
  }
  if (method === 'GET' && !path.split('/').pop()?.includes('-') && store.has(path) === false && [...store.keys()].some((key) => key.startsWith(`${path}/`))) {
    return Response.json({documents: []})
  }
  const data = store.get(path)
  if (!data) return new Response(JSON.stringify({error: {message: 'not found'}}), {status: 404})
  return Response.json({
    name: `projects/local-test/databases/(default)/documents/${path}`,
    fields: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)])),
  })
}) as typeof fetch

const snapshot = {
  organizationName: 'Test',
  timezone: 'Asia/Almaty',
  schedule: {},
  config: {
    name: 'Consultant',
    role: 'consultant',
    goal: 'Помочь клиенту выбрать курс',
    tone: 'friendly',
    replyLength: 'short',
    languages: ['ru'],
    extraInstructions: '',
    forbiddenTopics: '',
    behaviorLimits: '',
    handoffRules: '',
    missingInfoAction: 'handoff',
    workMode: 'always',
    schedule: {},
  },
  desiredEnabled: true,
  knowledge: [],
  fields: [],
  loadedAt: Date.now(),
} as unknown as ConsultantSnapshot

const failures: string[] = []
function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) console.log('PASS', label)
  else {
    failures.push(label)
    console.log('FAIL', label, detail === undefined ? '' : JSON.stringify(detail))
  }
}

function lead(id: string) {
  return store.get(`organizations/org-test/leads/${id}`)
}

function leadsFor(channel: string) {
  return [...store.entries()].filter(([path, data]) => path.startsWith('organizations/org-test/leads/lead-') && path.split('/').length === 4 && data.channel === channel)
}

async function main() {
  const chatId = 'tg-test-early'
  await persistConsultationTurn(access, {
    channel: 'telegram',
    chatId,
    userText: '/start',
    replyText: 'Здравствуйте! Чем могу помочь?',
    profile: {},
    telegramUsername: 'test_user',
    snapshot,
    messageId: '1',
  })
  const first = lead('lead-telegram-tg-test-early')
  check('first Telegram turn creates a lead without name and phone', Boolean(first), first)
  check('unnamed Telegram lead shows the username', first?.name === '@test_user', first?.name)
  check('new Telegram lead starts with status new', first?.status === 'new', first?.status)
  check('Telegram lead is linked to its conversation', first?.conversationId === 'conv-telegram-tg-test-early', first?.conversationId)

  await persistConsultationTurn(access, {
    channel: 'telegram',
    chatId,
    userText: 'Меня зовут Айгуль, хочу курс английского',
    replyText: 'Приятно познакомиться, Айгуль.',
    profile: {name: 'Айгуль', goal: 'английский', phone: '+77010000000'},
    telegramUsername: 'test_user',
    snapshot,
    messageId: '2',
  })
  const second = lead('lead-telegram-tg-test-early')
  check('later turn replaces placeholder with the client name', second?.name === 'Айгуль', second?.name)
  check('later turn stores phone and goal', second?.phone === '+77010000000' && (second?.qualification as Stored)?.goal === 'английский', second)
  check('repeated Telegram turns keep one lead', leadsFor('telegram').length === 1, leadsFor('telegram').length)

  await persistConsultationTurn(access, {
    channel: 'telegram',
    chatId,
    userText: 'Позовите менеджера',
    replyText: 'Передаю ваш запрос менеджеру. Он продолжит диалог в этом чате.',
    profile: {name: 'Айгуль', goal: 'английский', phone: '+77010000000'},
    telegramUsername: 'test_user',
    snapshot,
    messageId: '3',
    handoffRequested: true,
  })
  const handed = lead('lead-telegram-tg-test-early')
  check('handoff moves Telegram lead to follow_up', handed?.status === 'follow_up', handed?.status)
  check('handoff marks needsManager', handed?.needsManager === true, handed?.needsManager)
  check('handoff does not pause Telegram bot', handed?.botPaused === false, handed?.botPaused)
  check('handoff activity is stored', Boolean(store.get('organizations/org-test/leads/lead-telegram-tg-test-early/activities/act-lead-telegram-tg-test-early-handoff')))

  store.set('organizations/org-test/leads/lead-telegram-tg-test-early', {
    ...handed,
    status: 'in_progress',
    needsManager: false,
    botPaused: true,
  })
  await persistConsultationTurn(access, {
    channel: 'telegram',
    chatId,
    userText: 'А сколько стоит?',
    replyText: 'Курс стоит 44 900 ₸ в месяц.',
    profile: {name: 'Айгуль'},
    telegramUsername: 'test_user',
    snapshot,
    messageId: '4',
  })
  const later = lead('lead-telegram-tg-test-early')
  check('manager status is preserved on the next ordinary message', later?.status === 'in_progress', later?.status)
  check('old stored Telegram pause is cleared', later?.botPaused === false, later?.botPaused)
  check('Telegram pause lookup sees no pause', (await loadLeadPause(access, 'telegram', chatId)) === false)

  await persistConsultationTurn(access, {
    channel: 'telegram',
    chatId: 'tg-test-reply',
    userText: 'Хорошо',
    replyText: 'Передам ваши данные менеджеру, он свяжется с вами.',
    profile: {},
    snapshot,
    messageId: '1',
  })
  const announced = lead('lead-telegram-tg-test-reply')
  check('bot reply about passing data to manager moves unnamed lead to follow_up', announced?.status === 'follow_up' && announced?.name === 'Клиент Telegram', announced)
  check('handoff phrase detection', replyAnnouncesHandoff('Передаю ваш запрос менеджеру.'))
  check('ordinary reply is not treated as handoff', !replyAnnouncesHandoff('Курс стоит 44 900 ₸ в месяц.'))
  check('unavailable reply is not treated as handoff', !replyAnnouncesHandoff('Consultant сейчас временно недоступен. Менеджер свяжется с вами.'))

  const waChat = '77011112233@s.whatsapp.net'
  const waLeadId = 'lead-whatsapp-77011112233_s_whatsapp_net'
  const callsBefore = {...calls}
  await persistConsultationTurn(access, {
    channel: 'whatsapp',
    chatId: waChat,
    userText: 'hello',
    replyText: 'Hi',
    profile: {},
    knownPhone: '+77011112233',
    snapshot,
    messageId: '1',
  })
  const waFirst = lead(waLeadId) ?? leadsFor('whatsapp')[0]?.[1]
  check('first WhatsApp turn creates a lead without a name', Boolean(waFirst), leadsFor('whatsapp').map(([path]) => path))
  check('unnamed WhatsApp lead shows the client phone', waFirst?.name === '+77011112233' && waFirst?.phone === '+77011112233', waFirst)
  check('WhatsApp turn writes the panel in one commit', calls.commit - callsBefore.commit === 1 && calls.patch === callsBefore.patch, {commit: calls.commit - callsBefore.commit, patch: calls.patch - callsBefore.patch})
  const waContext = await loadConversationContext(access, 'whatsapp', waChat)
  check('temporary WhatsApp name is not restored as the client name', !waContext.profile.name, waContext.profile)

  await persistConsultationTurn(access, {
    channel: 'whatsapp',
    chatId: 'wa-no-phone@lid',
    userText: 'hello',
    replyText: 'Hi',
    profile: {},
    snapshot,
    messageId: '1',
  })
  const waNoPhone = leadsFor('whatsapp').map(([, data]) => data).find((data) => data.messengerId === 'whatsapp:wa-no-phone@lid')
  check('unnamed WhatsApp lead without phone shows the placeholder', waNoPhone?.name === 'Клиент WhatsApp', waNoPhone)

  await persistConsultationTurn(access, {
    channel: 'whatsapp',
    chatId: waChat,
    userText: 'Меня зовут Данияр',
    replyText: 'Приятно познакомиться, Данияр.',
    profile: {name: 'Данияр', goal: 'IELTS'},
    knownPhone: '+77011112233',
    snapshot,
    messageId: '2',
  })
  const waNamed = lead(waLeadId) ?? leadsFor('whatsapp')[0]?.[1]
  check('later WhatsApp turn replaces the temporary name', waNamed?.name === 'Данияр', waNamed?.name)

  store.set(`organizations/org-test/leads/${String(waNamed?.id)}`, {...waNamed, botPaused: true})
  await persistConsultationTurn(access, {
    channel: 'whatsapp',
    chatId: waChat,
    userText: 'Позовите менеджера',
    replyText: 'Передаю ваш запрос менеджеру. Он продолжит диалог в этом чате.',
    profile: {name: 'Данияр'},
    knownPhone: '+77011112233',
    snapshot,
    messageId: '3',
    handoffRequested: true,
  })
  const waHanded = lead(String(waNamed?.id))
  check('WhatsApp handoff moves the lead to follow_up with needsManager', waHanded?.status === 'follow_up' && waHanded?.needsManager === true, waHanded)
  check('WhatsApp handoff does not pause the bot and clears an old pause', waHanded?.botPaused === false, waHanded?.botPaused)
  check('WhatsApp handoff activity is stored', Boolean(store.get(`organizations/org-test/leads/${String(waNamed?.id)}/activities/act-${String(waNamed?.id)}-handoff`)))
  check('repeated WhatsApp turns keep one lead per chat', leadsFor('whatsapp').length === 2, leadsFor('whatsapp').length)

  const igBefore = {...calls}
  await persistConsultationTurn(access, {
    channel: 'instagram',
    chatId: 'ig-test',
    userText: 'hello',
    replyText: 'Hi',
    profile: {},
    snapshot,
    messageId: '1',
  })
  check('Instagram still does not create a lead without name and phone', leadsFor('instagram').length === 0)
  check('Instagram keeps separate document writes', calls.commit === igBefore.commit && calls.patch > igBefore.patch, {commit: calls.commit - igBefore.commit, patch: calls.patch - igBefore.patch})
  await persistConsultationTurn(access, {
    channel: 'instagram',
    chatId: 'ig-test',
    userText: 'Меня зовут Асель, +77019998877',
    replyText: 'Спасибо, Асель.',
    profile: {name: 'Асель', phone: '+77019998877'},
    snapshot,
    messageId: '2',
  })
  check('Instagram creates a lead after name and phone', leadsFor('instagram')[0]?.[1]?.name === 'Асель', leadsFor('instagram'))

  if (failures.length) {
    console.error(`${failures.length} checks failed`)
    process.exit(1)
  }
  console.log('all Telegram lead checks passed')
}

void main()
