import {fallbackAssistantConfig} from '@/data/demo/schedule'
import type {AssistantBehaviorConfig, AssistantConfig, LocaleCode} from '@/types/models'

export const ASSISTANT_PRESET_KIND = 'assistant-behavior-preset'
export const ASSISTANT_PRESET_VERSION = 1

const TONES = new Set(['formal', 'friendly', 'neutral'])
const LENGTHS = new Set(['short', 'medium', 'long'])
const MISSING = new Set(['ask', 'handoff', 'say_unknown'])
const WORK_MODES = new Set(['always', 'schedule'])
const LANGUAGES = new Set<LocaleCode>(['ru', 'kk', 'en'])

export interface AssistantPresetFile {
  kind: typeof ASSISTANT_PRESET_KIND
  version: typeof ASSISTANT_PRESET_VERSION
  name: string
  config: AssistantBehaviorConfig
}

export type PresetFileError = 'invalid' | 'kind' | 'version' | 'name' | 'config'

export function pickBehaviorConfig(config: AssistantConfig | AssistantBehaviorConfig): AssistantBehaviorConfig {
  return {
    name: config.name,
    role: config.role,
    goal: config.goal,
    tone: config.tone,
    replyLength: config.replyLength,
    languages: [...config.languages],
    extraInstructions: config.extraInstructions,
    forbiddenTopics: config.forbiddenTopics,
    behaviorLimits: config.behaviorLimits,
    handoffRules: config.handoffRules,
    missingInfoAction: config.missingInfoAction,
    workMode: config.workMode,
  }
}

export function applyBehaviorConfig(current: AssistantConfig, behavior: AssistantBehaviorConfig): AssistantConfig {
  return {
    ...current,
    ...pickBehaviorConfig(behavior),
    schedule: current.schedule,
  }
}

export function sameBehaviorConfig(left: AssistantConfig | AssistantBehaviorConfig, right: AssistantConfig | AssistantBehaviorConfig) {
  const a = pickBehaviorConfig(left)
  const b = pickBehaviorConfig(right)
  return (
    a.name === b.name &&
    a.role === b.role &&
    a.goal === b.goal &&
    a.tone === b.tone &&
    a.replyLength === b.replyLength &&
    a.languages.length === b.languages.length &&
    a.languages.every((code) => b.languages.includes(code)) &&
    a.extraInstructions === b.extraInstructions &&
    a.forbiddenTopics === b.forbiddenTopics &&
    a.behaviorLimits === b.behaviorLimits &&
    a.handoffRules === b.handoffRules &&
    a.missingInfoAction === b.missingInfoAction &&
    a.workMode === b.workMode
  )
}

function asString(value: unknown, fallback: string): string | null {
  if (value === undefined || value === null) return fallback
  return typeof value === 'string' ? value : null
}

function parseLanguages(value: unknown, fallback: LocaleCode[]): LocaleCode[] | null {
  if (value === undefined || value === null) return [...fallback]
  if (!Array.isArray(value) || value.length === 0) return null
  const languages: LocaleCode[] = []
  for (const item of value) {
    if (typeof item !== 'string' || !LANGUAGES.has(item as LocaleCode)) return null
    if (!languages.includes(item as LocaleCode)) languages.push(item as LocaleCode)
  }
  return languages.length ? languages : null
}

export function parseBehaviorConfig(raw: unknown): AssistantBehaviorConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const value = raw as Record<string, unknown>
  const fallback = pickBehaviorConfig(fallbackAssistantConfig())
  const name = asString(value.name, fallback.name)
  const role = asString(value.role, fallback.role)
  const goal = asString(value.goal, fallback.goal)
  const extraInstructions = asString(value.extraInstructions, fallback.extraInstructions)
  const forbiddenTopics = asString(value.forbiddenTopics, fallback.forbiddenTopics)
  const behaviorLimits = asString(value.behaviorLimits, fallback.behaviorLimits)
  const handoffRules = asString(value.handoffRules, fallback.handoffRules)
  if ([name, role, goal, extraInstructions, forbiddenTopics, behaviorLimits, handoffRules].some((item) => item === null)) return null
  if (value.tone !== undefined && (typeof value.tone !== 'string' || !TONES.has(value.tone))) return null
  if (value.replyLength !== undefined && (typeof value.replyLength !== 'string' || !LENGTHS.has(value.replyLength))) return null
  if (value.missingInfoAction !== undefined && (typeof value.missingInfoAction !== 'string' || !MISSING.has(value.missingInfoAction))) return null
  if (value.workMode !== undefined && (typeof value.workMode !== 'string' || !WORK_MODES.has(value.workMode))) return null
  const languages = parseLanguages(value.languages, fallback.languages)
  if (!languages) return null
  return {
    name: name!.trim() || fallback.name,
    role: role!.trim() || fallback.role,
    goal: goal!.trim() || fallback.goal,
    tone: (typeof value.tone === 'string' ? value.tone : fallback.tone) as AssistantBehaviorConfig['tone'],
    replyLength: (typeof value.replyLength === 'string' ? value.replyLength : fallback.replyLength) as AssistantBehaviorConfig['replyLength'],
    languages,
    extraInstructions: extraInstructions!,
    forbiddenTopics: forbiddenTopics!,
    behaviorLimits: behaviorLimits!,
    handoffRules: handoffRules!,
    missingInfoAction: (typeof value.missingInfoAction === 'string' ? value.missingInfoAction : fallback.missingInfoAction) as AssistantBehaviorConfig['missingInfoAction'],
    workMode: (typeof value.workMode === 'string' ? value.workMode : fallback.workMode) as AssistantBehaviorConfig['workMode'],
  }
}

export function serializePresetFile(name: string, config: AssistantBehaviorConfig): AssistantPresetFile {
  return {
    kind: ASSISTANT_PRESET_KIND,
    version: ASSISTANT_PRESET_VERSION,
    name: name.trim(),
    config: pickBehaviorConfig(config),
  }
}

export function parsePresetFile(raw: unknown): {ok: true; file: AssistantPresetFile} | {ok: false; error: PresetFileError} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {ok: false, error: 'invalid'}
  const value = raw as Record<string, unknown>
  if (value.kind !== ASSISTANT_PRESET_KIND) return {ok: false, error: 'kind'}
  if (value.version !== ASSISTANT_PRESET_VERSION) return {ok: false, error: 'version'}
  if (typeof value.name !== 'string' || !value.name.trim()) return {ok: false, error: 'name'}
  const config = parseBehaviorConfig(value.config)
  if (!config) return {ok: false, error: 'config'}
  return {ok: true, file: serializePresetFile(value.name, config)}
}

export function downloadJson(filename: string, value: unknown) {
  const blob = new Blob([`${JSON.stringify(value, null, 2)}\n`], {type: 'application/json;charset=utf-8'})
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function presetFilename(name: string) {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9а-яёқғүұһіңөә_-]+/gi, '-').replace(/^-+|-+$/g, '')
  return `${slug || 'assistant-behavior-preset'}.json`
}
