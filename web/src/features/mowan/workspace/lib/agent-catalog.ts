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
import sourceAgents from '@/features/mowan/llm-demo/data/source-agents.json'
import type { InterfaceLanguageCode } from '@/i18n/languages'

/**
 * Deprecated / redundant legacy agents pruned in production workspace (A1):
 * - `dianshang`, `tongyongyijianshengtu`: pruned
 * - `wuxianhuabu1` -> merged into `wuxianhuabu`
 * - `dianshangshipin` -> merged into `dianshangshipins2`
 */
export const PRUNED_WORKSPACE_AGENT_IDS = [
  'dianshang',
  'tongyongyijianshengtu',
] as const

export const MERGED_WORKSPACE_AGENT_MAP: Readonly<Record<string, string>> = {
  wuxianhuabu1: 'wuxianhuabu',
  dianshangshipin: 'dianshangshipins2',
}

export type WorkspaceAgentCatalogEntry = (typeof sourceAgents)[number]

const REMOVED_FROM_DIRECTORY = new Set<string>([
  ...PRUNED_WORKSPACE_AGENT_IDS,
  ...Object.keys(MERGED_WORKSPACE_AGENT_MAP),
])

const LOCALE_KEY_MAP: Record<InterfaceLanguageCode, string> = {
  en: 'en-US',
  zhCN: 'zh-CN',
  zhTW: 'zh-TW',
  fr: 'fr-FR',
  ru: 'ru-RU',
  ja: 'ja-JP',
  vi: 'vi-VN',
}

/**
 * Returns the exact 46 visible agents for `/workspace` (or 47 when conditional hidden `claude` is unlocked).
 */
export function getWorkspaceAgentCatalog(
  includeConditionalClaude = false
): WorkspaceAgentCatalogEntry[] {
  return sourceAgents
    .filter((agent) => {
      if (REMOVED_FROM_DIRECTORY.has(agent.id)) return false
      if (agent.conditionalHidden && !includeConditionalClaude) return false
      return true
    })
    .sort((a, b) => Number(b.sortWeight ?? 0) - Number(a.sortWeight ?? 0))
}

export const WORKSPACE_VISIBLE_AGENTS: readonly WorkspaceAgentCatalogEntry[] =
  getWorkspaceAgentCatalog(false)

export function resolveWorkspaceAgentId(
  rawId: string,
  includeConditionalClaude = false
): string {
  const mapped = MERGED_WORKSPACE_AGENT_MAP[rawId] ?? rawId
  if ((PRUNED_WORKSPACE_AGENT_IDS as readonly string[]).includes(mapped)) {
    return 'ppt'
  }
  const catalog = getWorkspaceAgentCatalog(includeConditionalClaude)
  if (catalog.some((agent) => agent.id === mapped)) {
    return mapped
  }
  return catalog.at(0)?.id ?? 'ppt'
}

export function getLocalizedAgentCopy(
  agent: WorkspaceAgentCatalogEntry,
  uiLanguage: InterfaceLanguageCode
): { name: string; description: string } {
  const localeKey = LOCALE_KEY_MAP[uiLanguage]
  const translations = agent.translations as Record<
    string,
    { name?: string; description?: string } | undefined
  >
  const hit = translations[localeKey]
  return {
    name: hit?.name || agent.name,
    description: hit?.description || agent.description,
  }
}
