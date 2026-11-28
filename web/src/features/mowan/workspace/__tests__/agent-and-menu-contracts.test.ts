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
import { describe, expect, it } from 'vitest'

import { AUTHORIZED_TOP_MENU_ITEMS, WORKSPACE_LOCALE_ITEMS } from '../constants'
import {
  MERGED_WORKSPACE_AGENT_MAP,
  PRUNED_WORKSPACE_AGENT_IDS,
  WORKSPACE_VISIBLE_AGENTS,
  getLocalizedAgentCopy,
  getWorkspaceAgentCatalog,
  resolveWorkspaceAgentId,
} from '../lib/agent-catalog'

describe('workspace agent directory & authorized top menu contracts (A1, A4)', () => {
  it('exposes strictly 46 visible agents by default and 47 when conditional claude is unlocked', () => {
    expect(WORKSPACE_VISIBLE_AGENTS).toHaveLength(46)
    expect(getWorkspaceAgentCatalog(false)).toHaveLength(46)

    const withConditional = getWorkspaceAgentCatalog(true)
    expect(withConditional).toHaveLength(47)
    expect(withConditional.some((agent) => agent.id === 'claude')).toBe(true)
    expect(
      WORKSPACE_VISIBLE_AGENTS.some((agent) => agent.id === 'claude')
    ).toBe(false)
  })

  it('prunes deprecated agents and merges redundant entries onto canonical targets', () => {
    const allIds = new Set(getWorkspaceAgentCatalog(true).map((a) => a.id))
    for (const prunedId of PRUNED_WORKSPACE_AGENT_IDS) {
      expect(allIds.has(prunedId)).toBe(false)
      expect(resolveWorkspaceAgentId(prunedId)).toBe('ppt')
    }

    for (const [legacyId, canonicalId] of Object.entries(
      MERGED_WORKSPACE_AGENT_MAP
    )) {
      expect(allIds.has(legacyId)).toBe(false)
      expect(allIds.has(canonicalId)).toBe(true)
      expect(resolveWorkspaceAgentId(legacyId)).toBe(canonicalId)
    }
  })

  it('provides non-empty localized agent names & descriptions across all 7 UI languages', () => {
    const sampleAgent = WORKSPACE_VISIBLE_AGENTS[0]
    expect(sampleAgent).toBeDefined()
    for (const item of WORKSPACE_LOCALE_ITEMS) {
      const copy = getLocalizedAgentCopy(sampleAgent, item.uiCode)
      expect(copy.name.trim().length).toBeGreaterThan(0)
      expect(copy.description.trim().length).toBeGreaterThan(0)
    }
  })

  it('locks the top-right 4-dot action menu strictly to the 9 authorized items with zero excluded items', () => {
    expect(AUTHORIZED_TOP_MENU_ITEMS).toEqual([
      'profile',
      'devices',
      'privacy',
      'theme',
      'support',
      'manual',
      'messages',
      'complaint',
      'feedback',
    ])
    expect(AUTHORIZED_TOP_MENU_ITEMS).toHaveLength(9)

    const excludedIds = [
      'pet',
      'desktop_pet',
      'checkin',
      'daily_checkin',
      'pricing',
      'apidoc',
      'assets',
      'announcement',
      'recharge',
      'topup',
      'invite',
      'business',
      'download',
    ]
    for (const forbidden of excludedIds) {
      expect(AUTHORIZED_TOP_MENU_ITEMS).not.toContain(forbidden)
    }
  })
})
