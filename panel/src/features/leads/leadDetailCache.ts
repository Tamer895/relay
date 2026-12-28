import type {WorkspaceRepository} from '@/repositories/types'
import type {Lead, LeadActivity, LeadNote, Message} from '@/types/models'

export interface CachedLeadDetail {
  lead: Lead
  notes: LeadNote[]
  activities: LeadActivity[]
  messages: Message[]
  detailsLoaded: boolean
  messagesLoaded: boolean
  missing: boolean
}

const LIMIT = 30
const stores = new WeakMap<WorkspaceRepository, Map<string, CachedLeadDetail>>()
const pending = new WeakMap<WorkspaceRepository, Map<string, Promise<CachedLeadDetail | null>>>()
const revisions = new WeakMap<WorkspaceRepository, Map<string, {details: number; messages: number; removed: number}>>()

function revision(repository: WorkspaceRepository, id: string) {
  let map = revisions.get(repository)
  if (!map) {
    map = new Map()
    revisions.set(repository, map)
  }
  let value = map.get(id)
  if (!value) {
    value = {details: 0, messages: 0, removed: 0}
    map.set(id, value)
  }
  return value
}

function store(repository: WorkspaceRepository) {
  let map = stores.get(repository)
  if (!map) {
    map = new Map()
    stores.set(repository, map)
  }
  return map
}

function requests(repository: WorkspaceRepository) {
  let map = pending.get(repository)
  if (!map) {
    map = new Map()
    pending.set(repository, map)
  }
  return map
}

export function readLeadCache(repository: WorkspaceRepository, id: string) {
  return store(repository).get(id)
}

export function writeLeadCache(repository: WorkspaceRepository, id: string, patch: Partial<CachedLeadDetail> & {lead?: Lead}, live = false) {
  if (live) {
    const version = revision(repository, id)
    if (patch.detailsLoaded) version.details += 1
    if (patch.messagesLoaded) version.messages += 1
  }
  const map = store(repository)
  const current = map.get(id)
  const lead = patch.lead ?? current?.lead
  if (!lead && !patch.missing) return current
  const next: CachedLeadDetail = {
    lead: lead ?? current!.lead,
    notes: patch.notes ?? current?.notes ?? [],
    activities: patch.activities ?? current?.activities ?? [],
    messages: patch.messages ?? current?.messages ?? [],
    detailsLoaded: patch.detailsLoaded ?? current?.detailsLoaded ?? false,
    messagesLoaded: patch.messagesLoaded ?? current?.messagesLoaded ?? false,
    missing: patch.missing ?? false,
  }
  map.delete(id)
  map.set(id, next)
  while (map.size > LIMIT) {
    const oldest = map.keys().next().value
    if (oldest === undefined) break
    map.delete(oldest)
  }
  return next
}

export function removeLeadCache(repository: WorkspaceRepository, id: string) {
  store(repository).delete(id)
  revision(repository, id).removed += 1
}

export function rememberListLead(repository: WorkspaceRepository, lead: Lead) {
  const current = readLeadCache(repository, lead.id)
  if (!current) {
    writeLeadCache(repository, lead.id, {lead})
    return
  }
  if (current.lead !== lead) writeLeadCache(repository, lead.id, {lead})
}

async function fetchLeadDetail(repository: WorkspaceRepository, id: string, listed?: Lead): Promise<CachedLeadDetail | null> {
  const started = {...revision(repository, id)}
  const knownConversation = listed?.conversationId ?? readLeadCache(repository, id)?.lead.conversationId ?? null
  const earlyMessages = knownConversation
    ? repository.getConversationMessages(knownConversation).catch(() => null)
    : null

  const result = await repository.getLead(id)
  if (!result) {
    if (revision(repository, id).removed !== started.removed) return readLeadCache(repository, id) ?? null
    removeLeadCache(repository, id)
    return null
  }

  const conversationId = result.lead.conversationId
  let messages: Message[] | null
  if (conversationId) {
    if (earlyMessages && conversationId === knownConversation) messages = await earlyMessages
    else {
      messages = await repository.getConversationMessages(conversationId)
    }
  } else {
    messages = []
  }

  const currentVersion = revision(repository, id)
  if (currentVersion.removed !== started.removed) return readLeadCache(repository, id) ?? null
  const current = readLeadCache(repository, id)
  const detailsChanged = currentVersion.details !== started.details
  const messagesChanged = currentVersion.messages !== started.messages

  return writeLeadCache(repository, id, {
    lead: detailsChanged && current ? current.lead : result.lead,
    notes: detailsChanged && current ? current.notes : result.notes,
    activities: detailsChanged && current ? current.activities : result.activities,
    detailsLoaded: true,
    ...(messages && !messagesChanged ? {messages, messagesLoaded: true} : {}),
  }) ?? null
}

export function loadLeadDetail(repository: WorkspaceRepository, id: string, listed?: Lead) {
  const map = requests(repository)
  const existing = map.get(id)
  if (existing) return existing
  const request = fetchLeadDetail(repository, id, listed).finally(() => {
    if (map.get(id) === request) map.delete(id)
  })
  map.set(id, request)
  return request
}

export function prefetchLeadDetail(repository: WorkspaceRepository, lead: Lead, withoutBusy?: <T>(action: () => Promise<T>) => Promise<T>) {
  rememberListLead(repository, lead)
  const cached = readLeadCache(repository, lead.id)
  if (cached?.detailsLoaded && cached.messagesLoaded) return
  const request = () => loadLeadDetail(repository, lead.id, lead)
  void (withoutBusy ? withoutBusy(request) : request()).catch(() => undefined)
}
