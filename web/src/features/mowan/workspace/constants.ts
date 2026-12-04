/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type { InterfaceLanguageCode } from '@/i18n/languages'

import type {
  AuthorizedTopMenuItemId,
  AutoRoutingStrategy,
  WorkspaceCategoryTab,
  WorkspaceMainView,
  WorkspaceModelCategory,
  WorkspaceStoredLocale,
  WorkspaceThemePreset,
} from './types'

export const WORKSPACE_ACTIVE_MODEL_STORAGE_KEY = 'mowan-workspace-active-model'
export const WORKSPACE_ACTIVE_CONV_STORAGE_KEY =
  'mowan-workspace-active-conversation'
export const WORKSPACE_THEME_CACHE_STORAGE_KEY = 'mowan-workspace-theme-cache'

/**
 * Temporarily closed top-level workspace views.
 * Clicking their entry buttons or deep-linking into them stays on the active view
 * and shows the localized "暂未开放" notice.
 */
export const WORKSPACE_TEMP_CLOSED_VIEWS: ReadonlySet<WorkspaceMainView> =
  new Set(['agents', 'inspiration'])

export function isWorkspaceViewTemporarilyClosed(
  view: WorkspaceMainView | undefined
): view is 'agents' | 'inspiration' {
  return Boolean(view && WORKSPACE_TEMP_CLOSED_VIEWS.has(view))
}

export const WORKSPACE_CATEGORY_BADGE_KEYS: Record<
  WorkspaceModelCategory,
  string
> = {
  chat: 'workspace.catalog.badgeChat',
  image: 'workspace.catalog.badgeImage',
  video: 'workspace.catalog.badgeVideo',
  audio: 'workspace.catalog.badgeAudio',
}

/**
 * Strictly the 9 authorized items in the top-right 4-dot action menu (A4).
 * Excluded items (desktop pet, daily check-in, price query, API docs, global assets,
 * system announcements, recharge, invite, business, client download) MUST NEVER appear.
 */
export const AUTHORIZED_TOP_MENU_ITEMS: readonly AuthorizedTopMenuItemId[] = [
  'profile',
  'devices',
  'privacy',
  'theme',
  'support',
  'manual',
  'messages',
  'complaint',
  'feedback',
] as const

export const WORKSPACE_CATEGORY_TABS: ReadonlyArray<{
  id: WorkspaceCategoryTab
  labelKey: string
}> = [
  { id: 'all', labelKey: 'workspace.catalog.tabAll' },
  { id: 'chat', labelKey: 'workspace.catalog.tabChat' },
  { id: 'image', labelKey: 'workspace.catalog.tabImage' },
  { id: 'video', labelKey: 'workspace.catalog.tabVideo' },
  { id: 'audio', labelKey: 'workspace.catalog.tabAudio' },
  { id: 'mine', labelKey: 'workspace.catalog.tabMine' },
] as const

export const WORKSPACE_THEME_PRESETS: ReadonlyArray<{
  id: WorkspaceThemePreset
  labelKey: string
  swatch: string
}> = [
  { id: 'dark', labelKey: 'workspace.theme.dark', swatch: '#12151e' },
  { id: 'light', labelKey: 'workspace.theme.light', swatch: '#f8fafc' },
  { id: 'mint', labelKey: 'workspace.theme.mint', swatch: '#e6f5ec' },
  { id: 'sky', labelKey: 'workspace.theme.sky', swatch: '#e6f1fc' },
  {
    id: 'system',
    labelKey: 'workspace.theme.system',
    swatch: 'linear-gradient(135deg, #12151e 50%, #f8fafc 50%)',
  },
] as const

export const WORKSPACE_LIGHT_SWATCHES: readonly string[] = [
  '#f7f1e1',
  '#fbebdd',
  '#fbe9ee',
  '#efeafb',
  '#e3f4f6',
  '#eef5df',
  '#f1eeea',
  '#eceff3',
] as const

export const WORKSPACE_BG_PRESETS: ReadonlyArray<{
  id: string
  labelKey: string
  value: string
  preview: string
}> = [
  {
    id: 'none',
    labelKey: 'workspace.theme.bgNone',
    value: '',
    preview: 'linear-gradient(135deg, #131620, #1d2230)',
  },
  {
    id: 'aurora',
    labelKey: 'workspace.theme.bgAurora',
    value:
      'radial-gradient(circle at 18% 18%, rgba(0, 202, 224, 0.22), transparent 45%), radial-gradient(circle at 82% 24%, rgba(168, 85, 247, 0.2), transparent 48%)',
    preview:
      'radial-gradient(circle at 18% 18%, rgba(0, 202, 224, 0.45), transparent 55%), radial-gradient(circle at 82% 24%, rgba(168, 85, 247, 0.42), transparent 55%), #0f1523',
  },
  {
    id: 'amber',
    labelKey: 'workspace.theme.bgAmber',
    value:
      'radial-gradient(circle at 20% 24%, rgba(245, 158, 11, 0.18), transparent 45%), radial-gradient(circle at 80% 75%, rgba(236, 72, 153, 0.14), transparent 48%)',
    preview:
      'radial-gradient(circle at 20% 24%, rgba(245, 158, 11, 0.42), transparent 55%), radial-gradient(circle at 80% 75%, rgba(236, 72, 153, 0.35), transparent 55%), #191310',
  },
  {
    id: 'emerald',
    labelKey: 'workspace.theme.bgEmerald',
    value:
      'radial-gradient(circle at 22% 20%, rgba(16, 185, 129, 0.2), transparent 46%), radial-gradient(circle at 78% 72%, rgba(14, 165, 233, 0.16), transparent 48%)',
    preview:
      'radial-gradient(circle at 22% 20%, rgba(16, 185, 129, 0.42), transparent 55%), radial-gradient(circle at 78% 72%, rgba(14, 165, 233, 0.35), transparent 55%), #0d1917',
  },
] as const

export const WORKSPACE_LOCALE_ITEMS: ReadonlyArray<{
  stored: WorkspaceStoredLocale
  uiCode: InterfaceLanguageCode
  label: string
}> = [
  { stored: 'zh', uiCode: 'zhCN', label: '简体中文' },
  { stored: 'zh-TW', uiCode: 'zhTW', label: '繁體中文' },
  { stored: 'en', uiCode: 'en', label: 'English' },
  { stored: 'fr', uiCode: 'fr', label: 'Français' },
  { stored: 'ja', uiCode: 'ja', label: '日本語' },
  { stored: 'ru', uiCode: 'ru', label: 'Русский' },
  { stored: 'vi', uiCode: 'vi', label: 'Tiếng Việt' },
] as const

export function storedLocaleToUiCode(
  stored: string | undefined | null
): InterfaceLanguageCode {
  const found = WORKSPACE_LOCALE_ITEMS.find((item) => item.stored === stored)
  if (found) return found.uiCode
  if (stored === 'zhCN') return 'zhCN'
  if (stored === 'zhTW') return 'zhTW'
  return 'zhCN'
}

export function uiCodeToStoredLocale(
  uiCode: string | undefined | null
): WorkspaceStoredLocale {
  const found = WORKSPACE_LOCALE_ITEMS.find((item) => item.uiCode === uiCode)
  if (found) return found.stored
  if (uiCode === 'zh') return 'zh'
  if (uiCode === 'zh-TW') return 'zh-TW'
  return 'zh'
}

export interface SmartStrategySpec {
  id: AutoRoutingStrategy
  labelKey: string
  shortDescKey: string
  step1Key: string
  step2Key: string
  step3Key: string
  advantageKey: string
  scenarioKey: string
  accentColor: string
}

export const SMART_ROUTING_STRATEGIES: readonly SmartStrategySpec[] = [
  {
    id: 'balanced',
    labelKey: 'workspace.routing.strategyBalanced',
    shortDescKey: 'workspace.routing.strategyBalancedDesc',
    step1Key: 'workspace.routing.balancedStep1',
    step2Key: 'workspace.routing.balancedStep2',
    step3Key: 'workspace.routing.balancedStep3',
    advantageKey: 'workspace.routing.balancedAdvantage',
    scenarioKey: 'workspace.routing.balancedScenario',
    accentColor: '#a855f7',
  },
  {
    id: 'price',
    labelKey: 'workspace.routing.strategyPrice',
    shortDescKey: 'workspace.routing.strategyPriceDesc',
    step1Key: 'workspace.routing.priceStep1',
    step2Key: 'workspace.routing.priceStep2',
    step3Key: 'workspace.routing.priceStep3',
    advantageKey: 'workspace.routing.priceAdvantage',
    scenarioKey: 'workspace.routing.priceScenario',
    accentColor: '#f59e0b',
  },
  {
    id: 'speed',
    labelKey: 'workspace.routing.strategySpeed',
    shortDescKey: 'workspace.routing.strategySpeedDesc',
    step1Key: 'workspace.routing.speedStep1',
    step2Key: 'workspace.routing.speedStep2',
    step3Key: 'workspace.routing.speedStep3',
    advantageKey: 'workspace.routing.speedAdvantage',
    scenarioKey: 'workspace.routing.speedScenario',
    accentColor: '#0ea5e9',
  },
  {
    id: 'success',
    labelKey: 'workspace.routing.strategySuccess',
    shortDescKey: 'workspace.routing.strategySuccessDesc',
    step1Key: 'workspace.routing.successStep1',
    step2Key: 'workspace.routing.successStep2',
    step3Key: 'workspace.routing.successStep3',
    advantageKey: 'workspace.routing.successAdvantage',
    scenarioKey: 'workspace.routing.successScenario',
    accentColor: '#10b981',
  },
] as const

export const COMPLAINT_CATEGORY_KEYS: ReadonlyArray<{
  value: string
  labelKey: string
}> = [
  {
    value: 'improper_reception',
    labelKey: 'workspace.complaint.catImproperReception',
  },
  {
    value: 'private_deal',
    labelKey: 'workspace.complaint.catPrivateDeal',
  },
  {
    value: 'false_promise',
    labelKey: 'workspace.complaint.catFalsePromise',
  },
  {
    value: 'service_attitude',
    labelKey: 'workspace.complaint.catServiceAttitude',
  },
  { value: 'other', labelKey: 'workspace.complaint.catOther' },
] as const

export const FEEDBACK_CATEGORY_KEYS: ReadonlyArray<{
  value: string
  labelKey: string
}> = [
  { value: 'feature', labelKey: 'workspace.feedback.catFeature' },
  { value: 'bug', labelKey: 'workspace.feedback.catBug' },
  { value: 'model', labelKey: 'workspace.feedback.catModel' },
  { value: 'ux', labelKey: 'workspace.feedback.catUx' },
] as const
