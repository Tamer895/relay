import type {Member, PanelTab, Role, UserProfile} from '@/types/models'

export const PANEL_TABS: PanelTab[] = ['leads', 'assistants', 'knowledge', 'settings']

export function isPanelTab(value: unknown): value is PanelTab {
  return typeof value === 'string' && (PANEL_TABS as string[]).includes(value)
}

export function normalizeAllowedTabs(value: unknown): PanelTab[] | undefined {
  if (!Array.isArray(value)) return undefined
  return PANEL_TABS.filter((tab) => value.includes(tab))
}

export function effectiveTabs(role: Role, allowedTabs?: PanelTab[] | null): PanelTab[] {
  if (role === 'owner') return [...PANEL_TABS]
  if (allowedTabs == null) return [...PANEL_TABS]
  return PANEL_TABS.filter((tab) => allowedTabs.includes(tab))
}

export function tabsForUser(user: UserProfile, member?: Member | null): PanelTab[] {
  return effectiveTabs(user.role, member?.allowedTabs ?? user.allowedTabs)
}

export function firstAllowedPath(tabs: PanelTab[]): string | null {
  return tabs[0] ? `/${tabs[0]}` : null
}

export function sectionForPath(pathname: string): PanelTab | null {
  if (pathname.startsWith('/leads')) return 'leads'
  if (pathname.startsWith('/assistants')) return 'assistants'
  if (pathname.startsWith('/knowledge')) return 'knowledge'
  if (pathname.startsWith('/settings')) return 'settings'
  return null
}

export function canReadSection(tabs: PanelTab[], section: 'leads' | 'assistants' | 'knowledge' | 'qualification') {
  if (section === 'qualification') return tabs.includes('leads') || tabs.includes('assistants')
  return tabs.includes(section)
}
