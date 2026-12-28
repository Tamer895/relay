import {generateKeyPairSync} from 'node:crypto'
import {createRequire} from 'node:module'
import worker from '../src/worker.ts'
import type {WorkerEnv} from '../src/types/env.ts'

const {privateKey} = generateKeyPairSync('rsa', {modulusLength: 2048})
const serviceAccount = JSON.stringify({
  client_email: 'test@example.com',
  private_key: privateKey.export({type: 'pkcs8', format: 'pem'}).toString(),
  project_id: 'local-test',
})

const kvStore = new Map<string, string>()
const sessions = {
  async get(key: string) {
    return kvStore.get(key) ?? null
  },
  async put(key: string, value: string, options?: {expirationTtl?: number}) {
    if (options?.expirationTtl !== undefined && options.expirationTtl < 60) {
      throw new Error(`KV PUT failed: 400 Invalid expiration_ttl of ${options.expirationTtl}. Expiration TTL must be at least 60.`)
    }
    kvStore.set(key, value)
  },
  async delete(key: string) {
    kvStore.delete(key)
  },
  async list(options?: {prefix?: string}) {
    const prefix = options?.prefix ?? ''
    return {
      keys: [...kvStore.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({name})),
      list_complete: true,
      cursor: '',
    }
  },
} as unknown as KVNamespace

const env = {
  BOT_TOKEN: '123456:test-token',
  GEMINI_API_KEY: 'test-key',
  GEMINI_MODEL: 'gemini-3.5-flash-lite',
  BOT_ENABLED: 'true',
  FIREBASE_PROJECT_ID: 'local-test',
  FIREBASE_ORG_ID: 'org-test',
  FIREBASE_SERVICE_ACCOUNT: serviceAccount,
  SESSIONS: sessions,
} satisfies WorkerEnv

const docs = new Map<string, Record<string, unknown>>()
const events: string[] = []
const background: Promise<unknown>[] = []
let failCommit = false
let geminiFails = false
let getMeCalls = 0
let commitCalls = 0
let knowledgeContent = ''
let firestoreKnowledgeReads = 0
const replyPrompts: string[] = []
let failSnapshot = false

function encode(value: unknown): unknown {
  if (value === null || value === undefined) return {nullValue: null}
  if (typeof value === 'boolean') return {booleanValue: value}
  if (typeof value === 'number') return Number.isInteger(value) ? {integerValue: String(value)} : {doubleValue: value}
  if (value instanceof Date) return {timestampValue: value.toISOString()}
  if (Array.isArray(value)) return {arrayValue: {values: value.map(encode)}}
  if (typeof value === 'object') {
    return {mapValue: {fields: Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, encode(item)]))}}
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

function documentPath(url: string) {
  const marker = '/documents/'
  const index = url.indexOf(marker)
  return decodeURIComponent(url.slice(index + marker.length).split('?')[0] ?? '')
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input)
  if (url.startsWith('https://oauth2.googleapis.com/token')) {
    return Response.json({access_token: 'test-token', expires_in: 3600})
  }
  if (url.includes('api.telegram.org')) {
    const method = url.split('/').pop() ?? ''
    if (method === 'getMe') getMeCalls += 1
    if (method === 'sendMessage') {
      const raw = init?.body ?? (input instanceof Request ? await input.clone().text() : '{}')
      const body = JSON.parse(String(raw))
      events.push(`reply:${body.text}`)
    }
    return Response.json({ok: true, result: method === 'sendMessage' ? {message_id: 1} : true})
  }
  if (url.includes('generativelanguage.googleapis.com')) {
    if (geminiFails) return Response.json({error: {message: 'model unavailable'}}, {status: 503})
    const body = JSON.parse(String(init?.body ?? '{}'))
    const json = body.generationConfig?.responseMimeType === 'application/json'
    events.push(json ? 'gemini:extract' : 'gemini:reply')
    if (!json) replyPrompts.push(String(body.system_instruction?.parts?.[0]?.text ?? ''))
    const text = json ? '{"profile_updates":{"goal":"IELTS"},"dialogue_phase":"open","correctedFields":[],"handoffRequested":false}' : 'Здравствуйте! Чем могу помочь?'
    return Response.json({candidates: [{content: {parts: [{text}]}}]})
  }
  if (url.includes(':commit')) {
    commitCalls += 1
    events.push('firestore:commit')
    if (failCommit) return Response.json({error: {message: 'commit unavailable'}}, {status: 400})
    const body = JSON.parse(String(init?.body ?? '{}')) as {writes?: Array<{update?: {name?: string; fields?: Record<string, unknown>}; updateMask?: unknown}>}
    for (const write of body.writes ?? []) {
      const path = decodeURIComponent((write.update?.name ?? '').split('/documents/')[1] ?? '')
      const incoming = Object.fromEntries(Object.entries(write.update?.fields ?? {}).map(([key, value]) => [key, decode(value)]))
      docs.set(path, write.updateMask ? {...(docs.get(path) ?? {}), ...incoming} : incoming)
    }
    return Response.json({writeResults: []})
  }
  if (url.includes(':runQuery')) return Response.json([])
  if (url.includes('firestore.googleapis.com')) {
    const path = documentPath(url)
    const method = init?.method ?? 'GET'
    if (method === 'PATCH') {
      const body = JSON.parse(String(init?.body ?? '{}'))
      const incoming = Object.fromEntries(Object.entries(body.fields ?? {}).map(([key, value]) => [key, decode(value)]))
      docs.set(path, url.includes('updateMask') ? {...(docs.get(path) ?? {}), ...incoming} : incoming)
      events.push(`firestore:patch:${path}`)
      return Response.json({name: path})
    }
    if (url.includes('pageSize=')) {
      if (path.endsWith('/knowledgeBase')) {
        firestoreKnowledgeReads += 1
        if (failSnapshot) return Response.json({error: {message: 'knowledge unavailable'}}, {status: 400})
        if (knowledgeContent) {
          return Response.json({documents: [{
            name: `${path}/kb-new`,
            fields: {
              id: {stringValue: 'kb-new'},
              title: {stringValue: 'ГАГС'},
              content: {stringValue: knowledgeContent},
              active: {booleanValue: true},
            },
          }]})
        }
      }
      return Response.json({documents: []})
    }
    const data = docs.get(path)
    if (!data) {
      if (path.endsWith('/settings/assistantDefaults')) {
        return Response.json({name: path, fields: {name: {stringValue: 'Consultant'}, goal: {stringValue: 'Помочь клиенту'}, workMode: {stringValue: 'always'}}})
      }
      return new Response(JSON.stringify({error: {message: 'not found'}}), {status: 404})
    }
    return Response.json({name: path, fields: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)]))})
  }
  return new Response('unexpected', {status: 500})
}) as typeof fetch

const nodeFetch = createRequire(import.meta.url)('node-fetch') as {default: typeof fetch}
nodeFetch.default = ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init)) as typeof fetch

const failures: string[] = []
function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) console.log('PASS', label)
  else {
    failures.push(label)
    console.log('FAIL', label, detail === undefined ? '' : JSON.stringify(detail))
  }
}

const execution = {
  waitUntil(promise: Promise<unknown>) {
    background.push(promise)
  },
  passThroughOnException() {},
} as ExecutionContext

function update(updateId: number, messageId: number, text: string, chatId = 555) {
  return new Request('https://telegram-gemini-bot.example/', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      update_id: updateId,
      message: {
        message_id: messageId,
        date: 1,
        chat: {id: chatId, type: 'private'},
        from: {id: chatId, is_bot: false, first_name: 'Client', username: 'client'},
        text,
      },
    }),
  })
}

async function deliver(request: Request) {
  const response = await worker.fetch(request, env, execution)
  await Promise.all(background.splice(0))
  return response
}

function messages(chatId: number) {
  return [...docs.entries()]
    .filter(([path]) => path.startsWith(`organizations/org-test/conversations/conv-telegram-${chatId}/messages/`))
    .map(([, data]) => data)
}

async function main() {
  events.length = 0
  const first = await deliver(update(1, 10, 'Здравствуйте'))
  check('webhook accepts a new message', first.status === 200, first.status)
  check('bot information is not requested from Telegram', getMeCalls === 0, getMeCalls)
  const replyIndex = events.findIndex((item) => item.startsWith('reply:'))
  const commitIndex = events.indexOf('firestore:commit')
  check('client receives the generated reply', events.some((item) => item === 'reply:Здравствуйте! Чем могу помочь?'), events)
  check('reply is sent before the panel write is committed', replyIndex >= 0 && commitIndex > replyIndex, events)
  check('Telegram turn writes the panel in one commit', commitCalls === 1, commitCalls)
  check('incoming message and reply are stored for the panel', messages(555).length === 2, messages(555))
  check('first turn creates the Telegram lead', Boolean(docs.get('organizations/org-test/leads/lead-telegram-555')))
  check('qualification from extraction is stored', JSON.stringify(docs.get('organizations/org-test/leads/lead-telegram-555')?.qualification ?? {}).includes('IELTS'))

  const repliesBefore = events.filter((item) => item.startsWith('reply:')).length
  const duplicate = await deliver(update(1, 10, 'Здравствуйте'))
  check('completed update is acknowledged without another reply', duplicate.status === 200 && events.filter((item) => item.startsWith('reply:')).length === repliesBefore, duplicate.status)

  kvStore.set('tg:update:2', JSON.stringify({state: 'processing', at: Date.now()}))
  const busy = await deliver(update(2, 11, 'Повтор'))
  check('update still being processed is not acknowledged as completed', busy.status === 503, busy.status)

  kvStore.set('tg:update:3', JSON.stringify({state: 'processing', at: Date.now() - 120_000}))
  const stale = await deliver(update(3, 12, 'После прерывания', 556))
  check('interrupted update can be processed again', stale.status === 200 && messages(556).some((item) => item.text === 'После прерывания'), {status: stale.status, messages: messages(556)})

  failCommit = true
  const failedWrite = await deliver(update(4, 13, 'Запись не удалась', 557))
  check('client still receives a reply when panel write fails', failedWrite.status === 200 && events.includes('reply:Здравствуйте! Чем могу помочь?'), failedWrite.status)
  const queued = [...kvStore.entries()].filter(([key]) => key.startsWith('tg:pending-persist')).map(([, value]) => value).join('\n')
  check('failed panel write is kept for retry', queued.includes('Запись не удалась'), queued)
  failCommit = false
  await deliver(update(5, 14, 'Следующее сообщение', 557))
  check('queued panel write is saved on a later request', messages(557).some((item) => item.text === 'Запись не удалась'), messages(557))
  const remainingQueue = [...kvStore.keys()].filter((key) => key.startsWith('tg:pending-persist'))
  check('retry queue is cleared after success', remainingQueue.length === 0, remainingQueue)

  events.length = 0
  const handoffRequest = update(9, 18, 'Хочу поговорить с менеджером', 560)
  await deliver(handoffRequest)
  const handoffReplies = events.filter((item) => item.startsWith('reply:'))
  check('handoff sends one final manager reply', handoffReplies.length === 1 && handoffReplies[0] === 'reply:Передаю ваш запрос менеджеру. Он продолжит диалог в этом чате.', handoffReplies)
  check('handoff moves the Telegram lead to follow_up', docs.get('organizations/org-test/leads/lead-telegram-560')?.status === 'follow_up', docs.get('organizations/org-test/leads/lead-telegram-560'))

  geminiFails = true
  events.length = 0
  await deliver(update(6, 15, 'Модель недоступна', 558))
  check('model failure sends the unavailable reply', events.some((item) => item.startsWith('reply:Извините, AI-автоответчик сейчас временно недоступен.')), events)
  check('failed turn is stored in the panel', messages(558).some((item) => item.text === 'Модель недоступна'), messages(558))
  geminiFails = false

  const before = events.length
  await Promise.all([
    deliver(update(7, 16, 'Первое', 559)),
    deliver(update(8, 17, 'Второе', 559)),
  ])
  const ordered = messages(559).filter((item) => item.role === 'contact').map((item) => item.text)
  check('two messages in one chat are both stored', ordered.includes('Первое') && ordered.includes('Второе'), {ordered, events: events.slice(before)})
  const chronological = messages(559)
    .slice()
    .sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)))
    .filter((item) => item.role === 'contact')
    .map((item) => item.text)
  check('two messages in one chat keep their arrival order', chronological.join('|') === 'Первое|Второе', messages(559))

  kvStore.set('tg:snapshot:telegram', JSON.stringify({
    organizationName: 'Organization',
    timezone: 'Asia/Almaty',
    schedule: {},
    config: {name: 'Consultant', role: 'Consultant', goal: 'Старая цель', tone: 'friendly', replyLength: 'medium', languages: ['ru'], workMode: 'always'},
    desiredEnabled: true,
    knowledge: [{id: 'old', title: 'Старая запись', category: 'other', content: 'Старые данные базы знаний', language: 'ru', active: true, validUntil: null}],
    fields: [],
    loadedAt: Date.now(),
  }))
  knowledgeContent = 'ГАГС - Это Генерал Азимов Государственной Станции'
  replyPrompts.length = 0
  const readsBefore = firestoreKnowledgeReads
  await deliver(update(10, 19, 'Что такое ГАГС?', 561))
  const freshPrompt = replyPrompts[replyPrompts.length - 1] ?? ''
  check('Telegram reads the knowledge base from Firestore despite a fresh KV copy', firestoreKnowledgeReads > readsBefore, firestoreKnowledgeReads - readsBefore)
  check('model receives the knowledge added in Firestore', freshPrompt.includes(knowledgeContent) && !freshPrompt.includes('Старые данные базы знаний'), freshPrompt.includes(knowledgeContent))
  check('Telegram prompt gives current knowledge priority over earlier replies', freshPrompt.includes('take priority over earlier consultant replies'))
  const cachedSnapshot = JSON.parse(kvStore.get('tg:snapshot:telegram') ?? '{}')
  check('successful Firestore read refreshes the backup copy', JSON.stringify(cachedSnapshot.knowledge ?? []).includes(knowledgeContent))

  failSnapshot = true
  replyPrompts.length = 0
  const fallback = await deliver(update(11, 20, 'Резервная копия', 562))
  const fallbackPrompt = replyPrompts[replyPrompts.length - 1] ?? ''
  check('Firestore failure uses the saved backup copy', fallback.status === 200 && fallbackPrompt.includes(knowledgeContent), fallback.status)
  failSnapshot = false

  const {buildConsultantPrompt} = await import('../../consultant-runtime/src/prompt.ts')
  const snapshot = cachedSnapshot
  check('WhatsApp prompt gives current knowledge the same priority as Telegram', buildConsultantPrompt(snapshot, 'whatsapp', {}, 'open', 'text').includes('take priority over earlier consultant replies'))
  check('Instagram prompt keeps its previous instructions', !buildConsultantPrompt(snapshot, 'instagram', {}, 'open', 'text').includes('take priority over earlier consultant replies'))

  if (failures.length) {
    console.error(`${failures.length} checks failed`)
    process.exit(1)
  }
  console.log('all Telegram webhook checks passed')
}

void main()
