import {getAccessToken} from './auth.js'
import type {FirebaseAccess} from './types.js'

type FsValue =
  | {nullValue: null}
  | {booleanValue: boolean}
  | {integerValue: string}
  | {doubleValue: number}
  | {timestampValue: string}
  | {stringValue: string}
  | {arrayValue: {values?: FsValue[]}}
  | {mapValue: {fields?: Record<string, FsValue>}}

export type FsDoc = Record<string, unknown>

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/')
}

function toValue(value: unknown): FsValue {
  if (value === null || value === undefined) return {nullValue: null}
  if (typeof value === 'boolean') return {booleanValue: value}
  if (typeof value === 'number') return Number.isInteger(value) ? {integerValue: String(value)} : {doubleValue: value}
  if (value instanceof Date) return {timestampValue: value.toISOString()}
  if (Array.isArray(value)) return {arrayValue: {values: value.map(toValue)}}
  if (typeof value === 'object') {
    const fields: Record<string, FsValue> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) fields[key] = toValue(item)
    return {mapValue: {fields}}
  }
  return {stringValue: String(value)}
}

function fromValue(value: FsValue | undefined): unknown {
  if (!value) return null
  if ('nullValue' in value) return null
  if ('booleanValue' in value) return value.booleanValue
  if ('integerValue' in value) return Number(value.integerValue)
  if ('doubleValue' in value) return value.doubleValue
  if ('timestampValue' in value) return value.timestampValue
  if ('stringValue' in value) return value.stringValue
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map((item) => fromValue(item))
  if ('mapValue' in value) {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value.mapValue.fields ?? {})) out[key] = fromValue(item)
    return out
  }
  return null
}

function fromDocument(doc: {name?: string; fields?: Record<string, FsValue>} | undefined): FsDoc | null {
  if (!doc?.fields) return null
  const out: FsDoc = {}
  for (const [key, value] of Object.entries(doc.fields)) out[key] = fromValue(value)
  const id = doc.name?.split('/').pop()
  if (id) out.id = id
  return out
}

const RETRY_STATUSES = new Set([429, 503])
const RETRY_DELAYS_MS = [200, 600, 1400]

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isRetryableStatus(status: number) {
  return RETRY_STATUSES.has(status)
}

async function request(access: FirebaseAccess, path: string, init?: RequestInit) {
  const url = `https://firestore.googleapis.com/v1/projects/${access.projectId}/databases/(default)/documents/${path}`
  let lastError: Error | null = null
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    const token = await getAccessToken(access.account)
    const response = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    })
    const text = await response.text()
    let json: Record<string, unknown> = {}
    if (text) {
      try {
        json = JSON.parse(text) as Record<string, unknown>
      } catch {
        json = {}
      }
    }
    if (response.ok) return json
    const message = typeof json.error === 'object' && json.error && 'message' in json.error ? String((json.error as {message: string}).message) : text
    lastError = new Error(`firestore ${response.status}: ${message}`)
    if (!isRetryableStatus(response.status) || attempt === RETRY_DELAYS_MS.length) break
    await sleep(RETRY_DELAYS_MS[attempt])
  }
  throw lastError ?? new Error('firestore-request')
}

export async function getDoc(access: FirebaseAccess, path: string): Promise<FsDoc | null> {
  try {
    const json = await request(access, encodePath(path))
    return fromDocument(json as {name?: string; fields?: Record<string, FsValue>})
  } catch (error) {
    if (error instanceof Error && error.message.includes('firestore 404')) return null
    throw error
  }
}

export async function listCollection(access: FirebaseAccess, path: string): Promise<FsDoc[]> {
  const docs: FsDoc[] = []
  let pageToken = ''
  do {
    const query = pageToken ? `?pageSize=100&pageToken=${encodeURIComponent(pageToken)}` : '?pageSize=100'
    const json = await request(access, `${encodePath(path)}${query}`) as {documents?: Array<{name?: string; fields?: Record<string, FsValue>}>; nextPageToken?: string}
    for (const doc of json.documents ?? []) {
      const parsed = fromDocument(doc)
      if (parsed) docs.push(parsed)
    }
    pageToken = json.nextPageToken ?? ''
  } while (pageToken)
  return docs
}

export async function setDoc(access: FirebaseAccess, path: string, data: Record<string, unknown>, merge = false): Promise<void> {
  const fields: Record<string, FsValue> = {}
  for (const [key, value] of Object.entries(data)) fields[key] = toValue(value)
  const mask = merge ? `?${Object.keys(data).map((key) => `updateMask.fieldPaths=${encodeURIComponent(key)}`).join('&')}` : ''
  await request(access, `${encodePath(path)}${mask}`, {
    method: 'PATCH',
    body: JSON.stringify({fields}),
  })
}

export interface FirestoreWrite {
  path: string
  data: Record<string, unknown>
  merge: boolean
}

export async function commitWrites(access: FirebaseAccess, writes: FirestoreWrite[]): Promise<void> {
  if (!writes.length) return
  const url = `https://firestore.googleapis.com/v1/projects/${access.projectId}/databases/(default)/documents:commit`
  const body = {
    writes: writes.map((write) => {
      const fields: Record<string, FsValue> = {}
      for (const [key, value] of Object.entries(write.data)) fields[key] = toValue(value)
      const name = `projects/${access.projectId}/databases/(default)/documents/${write.path.split('/').map(encodeURIComponent).join('/')}`
      return {
        update: {name, fields},
        ...(write.merge ? {updateMask: {fieldPaths: Object.keys(write.data)}} : {}),
      }
    }),
  }
  let lastError: Error | null = null
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    const token = await getAccessToken(access.account)
    const response = await fetch(url, {
      method: 'POST',
      headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
      body: JSON.stringify(body),
    })
    if (response.ok) return
    const text = await response.text()
    let message = text
    try {
      const json = JSON.parse(text) as {error?: {message?: string}}
      if (json.error?.message) message = json.error.message
    } catch {
      // keep response text
    }
    lastError = new Error(`firestore ${response.status}: ${message}`)
    if (!isRetryableStatus(response.status) || attempt === RETRY_DELAYS_MS.length) break
    await sleep(RETRY_DELAYS_MS[attempt])
  }
  throw lastError ?? new Error('firestore-commit')
}

export async function queryCollection(
  access: FirebaseAccess,
  parentPath: string,
  collectionId: string,
  options: {
    orderBy?: string
    direction?: 'ASCENDING' | 'DESCENDING'
    limit?: number
    where?: Array<{field: string; op?: 'EQUAL' | 'IN'; value: string | boolean | number | string[]}>
  } = {},
): Promise<FsDoc[]> {
  const url = `https://firestore.googleapis.com/v1/projects/${access.projectId}/databases/(default)/documents/${encodePath(parentPath)}:runQuery`
  const structuredQuery: Record<string, unknown> = {
    from: [{collectionId}],
  }
  if (options.where?.length) {
    const filters = options.where.map((item) => ({
      fieldFilter: {
        field: {fieldPath: item.field},
        op: item.op ?? 'EQUAL',
        value: Array.isArray(item.value)
          ? {arrayValue: {values: item.value.map((entry) => toValue(entry))}}
          : toValue(item.value),
      },
    }))
    structuredQuery.where = filters.length === 1 ? filters[0] : {compositeFilter: {op: 'AND', filters}}
  }
  if (options.orderBy) {
    structuredQuery.orderBy = [{field: {fieldPath: options.orderBy}, direction: options.direction ?? 'DESCENDING'}]
  }
  if (options.limit) structuredQuery.limit = options.limit

  let lastError: Error | null = null
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    const token = await getAccessToken(access.account)
    const response = await fetch(url, {
      method: 'POST',
      headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
      body: JSON.stringify({structuredQuery}),
    })
    if (response.ok) {
      const rows = await response.json() as Array<{document?: {name?: string; fields?: Record<string, FsValue>}}>
      return rows.map((row) => fromDocument(row.document)).filter((doc): doc is FsDoc => Boolean(doc))
    }
    lastError = new Error(`firestore ${response.status}: firestore-query`)
    if (!isRetryableStatus(response.status) || attempt === RETRY_DELAYS_MS.length) break
    await sleep(RETRY_DELAYS_MS[attempt])
  }
  throw lastError ?? new Error('firestore-query')
}

export async function findLeadByMessenger(access: FirebaseAccess, messengerId: string): Promise<FsDoc | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${access.projectId}/databases/(default)/documents/organizations/${encodeURIComponent(access.orgId)}:runQuery`
  let lastError: Error | null = null
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    const token = await getAccessToken(access.account)
    const response = await fetch(url, {
      method: 'POST',
      headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
      body: JSON.stringify({
        structuredQuery: {
          from: [{collectionId: 'leads'}],
          where: {
            fieldFilter: {
              field: {fieldPath: 'messengerId'},
              op: 'EQUAL',
              value: {stringValue: messengerId},
            },
          },
          limit: 1,
        },
      }),
    })
    if (response.ok) {
      const rows = await response.json() as Array<{document?: {name?: string; fields?: Record<string, FsValue>}}>
      const doc = rows.find((row) => row.document)?.document
      return fromDocument(doc)
    }
    lastError = new Error(`firestore ${response.status}: firestore-query`)
    if (!isRetryableStatus(response.status) || attempt === RETRY_DELAYS_MS.length) break
    await sleep(RETRY_DELAYS_MS[attempt])
  }
  throw lastError ?? new Error('firestore-query')
}
