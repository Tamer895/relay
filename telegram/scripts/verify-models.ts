import {extractConversationFacts, generateClientReply, modelAttemptOrder} from '../src/gemini.js'
import type {AppConfig} from '../src/types/env.js'

const config = {
  botToken: 'test',
  webhookSecret: '',
  geminiApiKey: 'test-key',
  geminiModel: 'gemini-3.5-flash-lite',
  businessName: 'Test',
  botEnabled: true,
  sessions: {} as AppConfig['sessions'],
} satisfies AppConfig

const calls: Array<{model: string; body: any}> = []
let behavior: (model: string, body: any) => Response = () => Response.json({})

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input)
  const model = decodeURIComponent(url.match(/models\/([^:]+):generateContent/)?.[1] ?? '')
  const body = JSON.parse(String(init?.body ?? '{}'))
  calls.push({model, body})
  return behavior(model, body)
}) as typeof fetch

const failures: string[] = []
function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) console.log('PASS', label)
  else {
    failures.push(label)
    console.log('FAIL', label, detail === undefined ? '' : JSON.stringify(detail))
  }
}

function reply(text: string) {
  return Response.json({candidates: [{content: {parts: [{text}]}}]})
}

const history = [
  {role: 'user' as const, text: 'Хочу курс английского'},
  {role: 'model' as const, text: 'Какой у вас уровень?'},
]
const instruction = 'Цель консультанта: помочь клиенту выбрать курс. База знаний: General English.'

async function main() {
  check('configured model is first when no sticky model exists', modelAttemptOrder(undefined, 'custom-model')[0] === 'custom-model', modelAttemptOrder(undefined, 'custom-model'))
  check('successful sticky model stays first on later turns', modelAttemptOrder('gemini-3.6-flash', 'gemini-3.5-flash-lite')[0] === 'gemini-3.6-flash')
  check('configured model outside the fallback chain is included', modelAttemptOrder(undefined, 'custom-model').includes('custom-model'))

  calls.length = 0
  behavior = (model) => model === 'gemini-3.5-flash-lite'
    ? Response.json({error: {message: 'high demand'}}, {status: 503})
    : reply('Какой курс вас интересует?')
  const generated = await generateClientReply(config, history, 'Расскажите о курсах', undefined, instruction)
  check('reply switches to the next model after an API error', generated.model === 'gemini-3.1-flash-lite' && generated.text === 'Какой курс вас интересует?', generated)
  check('fallback request keeps the same history', JSON.stringify(calls[1]?.body.contents.slice(0, 2)) === JSON.stringify([
    {role: 'user', parts: [{text: 'Хочу курс английского'}]},
    {role: 'model', parts: [{text: 'Какой у вас уровень?'}]},
  ]), calls[1]?.body.contents)
  check('fallback request keeps the consultant goal and instruction', calls.every((call) => call.body.system_instruction.parts[0].text === instruction))

  calls.length = 0
  behavior = (model) => model === 'gemini-3.5-flash-lite'
    ? reply('это не json')
    : reply('{"profile_updates":{"goal":"IELTS"},"dialogue_phase":"open","correctedFields":[],"handoffRequested":false}')
  const extracted = await extractConversationFacts(config, undefined, instruction, 'client: хочу IELTS')
  check('invalid extraction JSON switches to the next model', extracted.model === 'gemini-3.1-flash-lite' && extracted.profileUpdates.goal === 'IELTS', {model: extracted.model, calls: calls.map((call) => call.model)})

  calls.length = 0
  behavior = (model) => model === 'gemini-3.6-flash'
    ? reply('Ответ запасной модели')
    : Response.json({error: {message: 'unavailable'}}, {status: 500})
  const sticky = await generateClientReply(config, history, 'Продолжим', 'gemini-3.6-flash', instruction)
  check('later turn starts with the model that previously succeeded', sticky.model === 'gemini-3.6-flash' && calls[0]?.model === 'gemini-3.6-flash', calls.map((call) => call.model))

  calls.length = 0
  behavior = () => Response.json({error: {message: 'unavailable'}}, {status: 500})
  let failed = false
  try {
    await generateClientReply(config, history, 'Продолжим', undefined, instruction, Date.now() + 500)
  } catch {
    failed = true
  }
  check('exhausted time budget stops further model attempts', failed && calls.length === 0, calls.length)

  if (failures.length) {
    console.error(`${failures.length} checks failed`)
    process.exit(1)
  }
  console.log('all Gemini model checks passed')
}

void main()
