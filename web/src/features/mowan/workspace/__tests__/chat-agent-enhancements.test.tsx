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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { strToU8, zipSync } from 'fflate'
import { useState } from 'react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n, { resources } from '@/i18n/config'

import { AdvancedSettingsDialog } from '../agent/AdvancedSettingsDialog'
import * as agentApi from '../agent/api'
import { MemoryDialog } from '../agent/MemoryDialog'
import { ModelMultiSelectDialog } from '../agent/ModelMultiSelectDialog'
import { extractSkillTextFromFile } from '../agent/skill-import'
import { SkillsDialog } from '../agent/SkillsDialog'
import {
  DEFAULT_ADVANCED_SETTINGS,
  type ActiveSkillsSummary,
  type AdvancedSettingsResponse,
  type UserAdvancedSettings,
  type WorkspaceSkillItem,
} from '../agent/types'
import * as workspaceApi from '../api'
import { DocumentArtifactCard } from '../artifacts/DocumentArtifactCard'
import { MarkmapCard } from '../artifacts/MarkmapCard'
import {
  buildVChartSpec,
  SUPPORTED_VCHART_TYPES,
} from '../artifacts/vchart-spec'
import { VChartCard } from '../artifacts/VChartCard'
import { WebSandboxCard } from '../artifacts/WebSandboxCard'
import * as assetsApi from '../assets/api'
import { ChatToolCalls } from '../chat/ChatToolCalls'
import { closeAllHelpPopovers, HelpPopover } from '../components/shared'
import type { WorkspaceModelItem } from '../types'

const capturedVChartSpecs: Array<Record<string, unknown>> = []

vi.mock('@visactor/react-vchart', () => ({
  VChart: (props: { spec: Record<string, unknown> }) => {
    capturedVChartSpecs.push(props.spec)
    return (
      <div data-testid='mock-vchart-canvas-wrap'>
        <canvas data-testid='mock-vchart-canvas' width={320} height={200} />
      </div>
    )
  },
}))

vi.mock('markmap-lib', () => ({
  Transformer: class MockTransformer {
    transform(md: string) {
      return { root: { content: md, children: [] } }
    }
  },
}))

vi.mock('markmap-view', () => ({
  Markmap: {
    create: (svg: SVGSVGElement) => {
      svg.innerHTML =
        '<g data-testid="markmap-rendered-node"><text>Root</text></g>'
      return {
        fit: async () => {},
        rescale: async () => {},
        destroy: () => {},
      }
    },
  },
}))

const IMAGE_MODEL: WorkspaceModelItem = {
  model_name: 'flux-pro',
  display_name: 'FLUX Pro',
  category: 'image',
  vendor: 'BFL',
  icon_url: '',
  summary: 'Image gen',
  guide_markdown: '',
  is_new: false,
  sort_order: 1,
  success_rate: 99,
  samples_24h: 10,
  latency_ms: 400,
  response_samples_1h: 10,
  selectable_channel_count: 1,
  quote: { comparison: 'available', currency: 'USD', prices: [] },
  attachment_limits: {
    max_count: 10,
    max_image_count: 4,
    max_doc_count: 6,
    max_single_mb: 100,
    max_total_mb: 300,
    supported_types: ['image'],
  },
}

function makeSettingsResponse(
  overrides: Partial<UserAdvancedSettings> = {}
): AdvancedSettingsResponse {
  const settings: UserAdvancedSettings = {
    ...DEFAULT_ADVANCED_SETTINGS,
    ...overrides,
  }
  return {
    settings,
    effective: {
      ...settings,
      deep_research_active: settings.deep_research,
      effective_doc_chunk_threshold: Math.min(
        settings.doc_chunk_threshold,
        Math.floor(settings.max_submit_tokens * 0.7)
      ),
      effective_tool_chunk_threshold: Math.min(
        settings.tool_chunk_threshold,
        Math.floor(settings.max_submit_tokens * 0.7)
      ),
      effective_history_turns: settings.history_recall ? 4 : 10,
      admin_default_failover_retries: 2,
      effective_failover_retries:
        (settings.failover_retries ?? -1) < 0
          ? 2
          : (settings.failover_retries ?? 0),
    },
    limits: {
      max_search_count: 20,
      max_history_turns: 50,
      min_chunk_threshold: 10_000,
      max_chunk_threshold: 1_000_000,
      max_image_gen: 100,
      max_video_gen: 30,
      max_audio_gen: 30,
      max_tool_loops: 100,
      min_submit_tokens: 100_000,
      max_submit_tokens: 1_000_000,
      min_task_token_budget: 500_000,
      max_task_token_budget: 3_000_000,
      max_failover_retries: 5,
    },
  }
}

function createQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
}

beforeEach(async () => {
  capturedVChartSpecs.length = 0
  i18n.addResourceBundle(
    'en',
    'translation',
    resources.en.translation,
    true,
    true
  )
  await i18n.changeLanguage('en')
})

afterEach(() => {
  vi.useRealTimers()
  closeAllHelpPopovers()
  cleanup()
  vi.restoreAllMocks()
})

describe('AdvancedSettingsDialog — 29 settings, ? HelpPopovers, 4 guards & long-press stepper (A16)', () => {
  it('renders 3-line fixed header rules, all 29 ? HelpPopovers, 70% threshold hint, cross-chat guard, smart-context risk modal, deep-research 4-row takeover & restore, model validation, unsaved close modal, and load-fail lock', async () => {
    vi.spyOn(agentApi, 'getAdvancedSettings').mockResolvedValue(
      makeSettingsResponse({
        web_search: false,
        max_search_count: 7,
        web_fetch: false,
        max_tool_loops: 14,
        max_submit_tokens: 100_000,
        doc_chunk_threshold: 90_000,
      })
    )
    const saveSpy = vi
      .spyOn(agentApi, 'saveAdvancedSettings')
      .mockImplementation(async (s) => makeSettingsResponse(s))
    const toastWarningSpy = vi.spyOn(toast, 'warning')
    const toastErrorSpy = vi.spyOn(toast, 'error')
    const onOpenChange = vi.fn()
    const scrollIntoViewMock = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      value: scrollIntoViewMock,
      configurable: true,
      writable: true,
    })

    render(
      <QueryClientProvider client={createQueryClient()}>
        <AdvancedSettingsDialog
          open
          onOpenChange={onOpenChange}
          modelsOverride={[IMAGE_MODEL]}
        />
      </QueryClientProvider>
    )

    // 1. 3-line fixed header rules present
    const headerRules = await screen.findByTestId('adv-header-fixed-rules')
    expect(headerRules.querySelectorAll(':scope > span').length).toBe(3)

    // 2. 70% effective threshold inline hint shown when 90,000 > 0.7 * 100,000 (70,000)
    const effHint = screen.getByTestId('adv-effective-doc-chunk-hint')
    expect(effHint.textContent).toContain('70,000')

    // 3. Turn ON web_search + image_gen/video_gen/audio_gen to verify ALL 29+ `?` HelpPopover triggers exist and open!
    fireEvent.click(screen.getByTestId('adv-switch-web_search'))
    fireEvent.click(screen.getByTestId('adv-switch-image_gen'))
    fireEvent.click(screen.getByTestId('adv-switch-video_gen'))
    fireEvent.click(screen.getByTestId('adv-switch-audio_gen'))
    const helpButtons = document.querySelectorAll('button.adv-help-trigger')
    expect(helpButtons.length).toBeGreaterThanOrEqual(29)
    fireEvent.click(helpButtons[0])
    expect(
      screen.getByText(
        i18n.t('workspace.advancedSettings.items.web_search.help')
      )
    ).toBeInTheDocument()
    closeAllHelpPopovers()

    // 4. Mandatory model-pick validation blocks Save when media gen is ON with 0 models + scrolls to invalid row
    fireEvent.click(screen.getByTestId('adv-save-btn'))
    expect(toastErrorSpy).toHaveBeenCalled()
    expect(saveSpy).not.toHaveBeenCalled()
    expect(scrollIntoViewMock).toHaveBeenCalled()
    expect(
      screen.getByTestId('adv-missing-model-hint-image_gen')
    ).toBeInTheDocument()

    // Turn media gen back OFF for next checks
    fireEvent.click(screen.getByTestId('adv-switch-image_gen'))
    fireEvent.click(screen.getByTestId('adv-switch-video_gen'))
    fireEvent.click(screen.getByTestId('adv-switch-audio_gen'))
    fireEvent.click(screen.getByTestId('adv-switch-web_search'))

    // 5. Cross-conversation recall strict dependency on History Recall
    // Initially history_recall is ON -> turn cross_chat_recall ON -> privacy notice appears
    fireEvent.click(screen.getByTestId('adv-switch-cross_chat_recall'))
    expect(
      screen.getByTestId('adv-cross-chat-privacy-hint')
    ).toBeInTheDocument()
    // Turning history_recall OFF auto-turns cross_chat_recall OFF!
    fireEvent.click(screen.getByTestId('adv-switch-history_recall'))
    expect(screen.getByTestId('adv-cross-chat-dep-hint')).toBeInTheDocument()
    // Clicking cross_chat_recall while history_recall OFF triggers warning toast
    fireEvent.click(screen.getByTestId('adv-switch-cross_chat_recall'))
    expect(toastWarningSpy).toHaveBeenCalled()

    // 5b. A16-2 regression: carry_history=OFF with history_recall=OFF and smart_context_opt=ON
    // MUST display carryHistoryAllOffHint (AI will not remember prior conversation content)!
    fireEvent.click(screen.getByTestId('adv-switch-carry_history'))
    expect(screen.getByTestId('adv-carry-history-off-hint').textContent).toBe(
      i18n.t('workspace.advancedSettings.carryHistoryAllOffHint')
    )
    // Turning history_recall ON switches inline hint to on-demand tool recall message
    fireEvent.click(screen.getByTestId('adv-switch-history_recall'))
    expect(screen.getByTestId('adv-carry-history-off-hint').textContent).toBe(
      i18n.t('workspace.advancedSettings.carryHistoryOffWithRecallHint')
    )
    // Restore carry_history ON
    fireEvent.click(screen.getByTestId('adv-switch-carry_history'))

    // 6. Smart Context Opt OFF pops 3-paragraph Risk Confirmation Modal
    fireEvent.click(screen.getByTestId('adv-switch-smart_context_opt'))
    const smartRisk = await screen.findByTestId('smart-context-risk-paragraphs')
    expect(smartRisk.querySelectorAll('p').length).toBe(3)
    // Confirm turning OFF
    fireEvent.click(
      screen.getByRole('button', {
        name: i18n.t('workspace.advancedSettings.confirmTurnOffBtn'),
      })
    )
    await waitFor(() => {
      expect(
        screen.getByTestId('adv-switch-smart_context_opt')
      ).toHaveAttribute('aria-checked', 'false')
    })

    // 7. Deep Research High-Consumption Confirmation + 4-row non-destructive Takeover & Restore!
    fireEvent.click(screen.getByTestId('adv-switch-deep_research'))
    await screen.findByText(
      i18n.t('workspace.advancedSettings.deepResearchConfirmTitle')
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: i18n.t('workspace.advancedSettings.deepResearchConfirmOk'),
      })
    )

    await waitFor(() => {
      const takenOverRows = document.querySelectorAll('[data-takeover="true"]')
      expect(takenOverRows.length).toBe(4) // web_search, max_search_count, web_fetch, max_tool_loops
      expect(screen.getByTestId('adv-val-max_search_count').textContent).toBe(
        '20'
      )
      expect(screen.getByTestId('adv-val-max_tool_loops').textContent).toBe(
        '60'
      )
    })

    // Toggle Deep Research back OFF -> exact underlying saved values restored!
    fireEvent.click(screen.getByTestId('adv-switch-deep_research'))
    await waitFor(() => {
      expect(screen.getByTestId('adv-val-max_tool_loops').textContent).toBe(
        '14'
      )
      expect(screen.getByTestId('adv-switch-web_search')).toHaveAttribute(
        'aria-checked',
        'false'
      )
    })

    // 8. Unsaved-changes close confirmation modal (single full-width Save footer, close via header Close button)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await screen.findByText(
      i18n.t('workspace.advancedSettings.unsavedCloseTitle')
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: i18n.t('workspace.advancedSettings.discardChangesBtn'),
      })
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('supports 400ms->60ms long-press stepper, multi-model Deep Research disablement, and load-failure Save lock + Reload recovery', async () => {
    const getSpy = vi
      .spyOn(agentApi, 'getAdvancedSettings')
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce(
        makeSettingsResponse({
          max_submit_tokens: 200_000,
          task_token_budget: 1_000_000,
        })
      )

    render(
      <QueryClientProvider client={createQueryClient()}>
        <AdvancedSettingsDialog open onOpenChange={() => {}} multiModelMode />
      </QueryClientProvider>
    )

    // Load-failure Save lock!
    await screen.findByTestId('adv-load-fail-lock')
    expect(screen.getByTestId('adv-save-btn')).toBeDisabled()

    // Reload recovers and unlocks Save
    fireEvent.click(screen.getByTestId('adv-reload-btn'))
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledTimes(2)
      expect(screen.getByTestId('adv-save-btn')).not.toBeDisabled()
    })

    // Multi-model disables Deep Research with explicit notice
    const drSwitch = screen.getByTestId('adv-switch-deep_research')
    expect(
      drSwitch.hasAttribute('disabled') ||
        drSwitch.getAttribute('aria-disabled') === 'true' ||
        drSwitch.hasAttribute('data-disabled')
    ).toBe(true)
    expect(
      screen.getByTestId('adv-deep-research-multimodel-hint')
    ).toBeInTheDocument()

    // 400ms delay -> 60ms repeat long-press stepper on max_submit_tokens
    vi.useFakeTimers()
    const incBtn = screen.getByTestId('adv-inc-max_submit_tokens')
    act(() => {
      fireEvent.pointerDown(incBtn)
    })
    expect(
      screen.getByTestId('adv-val-max_submit_tokens').textContent
    ).toContain('210,000')
    act(() => {
      vi.advanceTimersByTime(400 + 60 * 3)
      fireEvent.pointerUp(incBtn)
    })
    expect(
      screen.getByTestId('adv-val-max_submit_tokens').textContent
    ).toContain('240,000')
  })

  it('renders failover_retries stepper with follow-default (-1), off (0), custom (1..5), ? HelpPopover, and persists selection', async () => {
    vi.spyOn(agentApi, 'getAdvancedSettings').mockResolvedValue(
      makeSettingsResponse({ failover_retries: -1 })
    )
    const saveSpy = vi
      .spyOn(agentApi, 'saveAdvancedSettings')
      .mockImplementation(async (s) => makeSettingsResponse(s))

    render(
      <QueryClientProvider client={createQueryClient()}>
        <AdvancedSettingsDialog open onOpenChange={() => {}} />
      </QueryClientProvider>
    )

    const val = await screen.findByTestId('adv-val-failover_retries')
    expect(val.textContent).toBe(
      i18n.t('workspace.advancedSettings.failoverFollowDefault', { count: 2 })
    )
    expect(screen.getByTestId('adv-dec-failover_retries')).toBeDisabled()

    // Open ? HelpPopover on failover_retries row
    const row = document.querySelector('[data-adv-row="failover_retries"]')
    const helpBtn = row?.querySelector('button.adv-help-trigger')
    expect(helpBtn).not.toBeNull()
    if (helpBtn) {
      fireEvent.click(helpBtn)
    }
    expect(
      screen.getByText(
        i18n.t('workspace.advancedSettings.items.failover_retries.help')
      )
    ).toBeInTheDocument()
    closeAllHelpPopovers()

    // Step -1 -> 0 (Disabled) -> 1 -> 2 -> 3
    const incBtn = screen.getByTestId('adv-inc-failover_retries')
    fireEvent.click(incBtn)
    expect(val.textContent).toBe(
      i18n.t('workspace.advancedSettings.failoverDisabled')
    )
    fireEvent.click(incBtn)
    fireEvent.click(incBtn)
    fireEvent.click(incBtn)
    expect(val.textContent).toBe(
      i18n.t('workspace.advancedSettings.failoverCustomCount', { count: 3 })
    )

    fireEvent.click(screen.getByTestId('adv-save-btn'))
    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({ failover_retries: 3 })
      )
    })
  })
})

describe('MemoryDialog — OFF banner, guided interview confirmation & incremental rollback (A18)', () => {
  it('shows OFF banner, confirms guided interview, renders protected badge, and runs incremental tidy rollback', async () => {
    vi.spyOn(agentApi, 'listUserMemories').mockResolvedValue({
      items: [
        {
          id: 'mem_1',
          user_id: 1,
          category: 'work',
          content: 'Senior Go engineer',
          source: 'manual',
          user_edited: false,
          created_at: 1700000000,
          updated_at: 1700000000,
        },
      ],
      total: 1,
      long_term_memory_enabled: false,
      auto_recall_enabled: true,
      memory_bg_tidy_enabled: false,
    })
    vi.spyOn(agentApi, 'listMemoryTidyLogs').mockResolvedValue([
      {
        id: 'tidy_1',
        user_id: 1,
        trigger: 'manual',
        status: 'succeeded',
        before_count: 10,
        after_count: 8,
        summary: 'Merged 2 duplicates',
        created_at: 1700000100,
      },
    ])
    const interviewSpy = vi
      .spyOn(agentApi, 'startMemoryInterview')
      .mockResolvedValue({
        conversation: {
          id: 'conv_interview_1',
          user_id: 1,
          title: 'Memory Interview',
          model_name: 'gpt-4o',
          pinned: false,
          system_prompt: '',
          speed_tier: '',
          routing_strategy: 'balanced',
          channel_id: 0,
          meta: {},
          last_message_at: 1700000200,
          created_at: 1700000200,
          updated_at: 1700000200,
        },
        messages: [],
        skipped_dimensions: ['identity'],
        remaining_dimensions: ['work', 'preferences'],
      })
    const rollbackSpy = vi
      .spyOn(agentApi, 'rollbackMemoryTidy')
      .mockResolvedValue({
        log: {
          id: 'tidy_1',
          user_id: 1,
          trigger: 'manual',
          status: 'rolled_back',
          before_count: 10,
          after_count: 8,
          summary: 'Merged 2 duplicates',
          created_at: 1700000100,
        },
        restored_count: 2,
      })

    const openedConvs: string[] = []
    window.addEventListener(agentApi.EVENT_OPEN_CONVERSATION, (ev) => {
      openedConvs.push(
        (ev as CustomEvent<{ conversationId: string }>).detail.conversationId
      )
    })

    render(
      <MemoryDialog open onOpenChange={() => {}} activeModelName='gpt-4o' />
    )

    // Top OFF warning banner & protected badge
    await screen.findByTestId('memory-disabled-banner')
    expect(screen.getByTestId('memory-protected-mem_1')).toBeInTheDocument()

    // Guided Interview confirmation modal -> creates & opens interview conversation
    fireEvent.click(screen.getByTestId('memory-interview-btn'))
    await screen.findByTestId('memory-interview-confirm-desc')
    fireEvent.click(
      screen.getByRole('button', {
        name: i18n.t('workspace.memory.interviewStartConfirmBtn'),
      })
    )
    await waitFor(() => {
      expect(interviewSpy).toHaveBeenCalledWith('gpt-4o')
      expect(openedConvs).toContain('conv_interview_1')
    })

    // Switch to Tidy tab & trigger incremental rollback confirmation
    fireEvent.click(screen.getByTestId('memory-tab-tidy'))
    const rbBtn = await screen.findByTestId('memory-rollback-btn-tidy_1')
    fireEvent.click(rbBtn)
    fireEvent.click(
      await screen.findByRole('button', {
        name: i18n.t('workspace.memory.rollbackConfirmOk'),
      })
    )
    await waitFor(() => {
      expect(rollbackSpy).toHaveBeenCalledWith('tidy_1')
    })
  })
})

describe('SkillsDialog — free vs $ paid dependency split, AI Polish Undo, fflate .zip import & check_only (A19)', () => {
  it('handles free 1-click enable vs $ paid redirect, AI Polish 1-click Undo, check_only hiding, and fflate zip extraction + zip-slip guard', async () => {
    const emptyActive: ActiveSkillsSummary = {
      resident: null,
      on_demand: [],
      on_demand_count: 0,
      max_on_demand: 30,
      resident_limit: 30000,
      on_demand_max_len: 50000,
    }
    const freeSkill: WorkspaceSkillItem = {
      id: 'skl_free',
      author_user_id: 2,
      author_name: 'CommunityPro',
      source: 'community',
      category: 'research',
      name: 'Research Pro',
      avatar: '🔎',
      description: 'Needs free web_search',
      content: '',
      content_hidden: true,
      required_tools: ['web_search'],
      is_public: true,
      check_only: true,
      is_owner: false,
      install_count: 42,
      score: 100,
      active_mode: '',
      created_at: 1700000000,
      updated_at: 1700000000,
    }
    const paidSkill: WorkspaceSkillItem = {
      id: 'skl_paid',
      author_user_id: 0,
      author_name: 'Official',
      source: 'official',
      category: 'design',
      name: 'Poster Designer',
      avatar: '🎨',
      description: 'Needs paid image_gen',
      content: 'Design posters.',
      content_hidden: false,
      required_tools: ['image_gen'],
      is_public: true,
      check_only: false,
      is_owner: false,
      install_count: 99,
      score: 200,
      active_mode: '',
      created_at: 1700000000,
      updated_at: 1700000000,
    }

    vi.spyOn(agentApi, 'listWorkspaceSkills').mockResolvedValue({
      items: [freeSkill, paidSkill],
      active: emptyActive,
    })
    const activateSpy = vi
      .spyOn(agentApi, 'activateWorkspaceSkill')
      .mockImplementation(async (skillId, input) => {
        if (skillId === 'skl_free' && !input.auto_enable_free_tools) {
          return {
            activated: false,
            mode: input.mode,
            requires_free_tools: true,
            requires_paid_settings: false,
            missing_free_tools: ['web_search'],
            missing_paid_tools: [],
          }
        }
        if (skillId === 'skl_free' && input.auto_enable_free_tools) {
          return {
            activated: true,
            mode: input.mode,
            requires_free_tools: false,
            requires_paid_settings: false,
            missing_free_tools: [],
            missing_paid_tools: [],
            active: { ...emptyActive, on_demand_count: 1 },
          }
        }
        return {
          activated: false,
          mode: input.mode,
          requires_free_tools: false,
          requires_paid_settings: true,
          missing_free_tools: [],
          missing_paid_tools: ['image_gen'],
        }
      })

    vi.spyOn(agentApi, 'polishSkillPrompt').mockResolvedValue({
      original_content: 'Raw unpolished instructions',
      polished_content: 'Polished professional instructions',
      model_name: 'gpt-4o',
      prompt_tokens: 20,
      completion_tokens: 15,
      total_tokens: 35,
      quota_cost: 10,
    })

    const openedAdvRows: Array<string | undefined> = []
    window.addEventListener(agentApi.EVENT_OPEN_ADVANCED_SETTINGS, (ev) => {
      openedAdvRows.push(
        (ev as CustomEvent<agentApi.OpenAdvancedSettingsDetail>).detail
          .scrollToRow
      )
    })

    render(
      <SkillsDialog open onOpenChange={() => {}} activeModelName='gpt-4o' />
    )

    // check_only badge & content hidden notice
    await screen.findByTestId('skill-check-only-skl_free')
    expect(
      screen.getByTestId('skill-content-hidden-skl_free')
    ).toBeInTheDocument()

    // 1. Free tool missing -> 1-click Enable & Activate
    fireEvent.click(screen.getByTestId('skill-ondemand-btn-skl_free'))
    await screen.findByTestId('skill-free-dep-dialog')
    fireEvent.click(
      screen.getByRole('button', {
        name: i18n.t('workspace.skills.oneClickEnableFreeBtn'),
      })
    )
    await waitFor(() => {
      expect(activateSpy).toHaveBeenCalledWith('skl_free', {
        mode: 'on_demand',
        auto_enable_free_tools: true,
      })
    })

    // 2. Paid ($) tool missing -> warns & redirects to Advanced Settings (NEVER auto-enables!)
    fireEvent.click(screen.getByTestId('skill-ondemand-btn-skl_paid'))
    await screen.findByTestId('skill-paid-dep-dialog')
    fireEvent.click(
      screen.getByRole('button', {
        name: i18n.t('workspace.skills.goToAdvancedSettingsBtn'),
      })
    )
    expect(openedAdvRows).toContain('image_gen')

    // 3. Click skill title -> opens in-place Detail view inside .jngc-panel, Back returns to list
    fireEvent.click(screen.getByTestId('skill-detail-btn-skl_paid'))
    await screen.findByTestId('skill-detail-view')
    expect(screen.getByText('Design posters.')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('skill-detail-back-btn'))
    await screen.findByTestId('skill-card-skl_paid')

    // 4. Create Skill -> opens in-place .jngc-form inside .jngc-panel (no stacked modal),
    // mode switcher updates 50k <-> 30k limit, public switch reveals check_only switch,
    // AI Polish + 1-click Undo restores exact pre-polish text, and avatar upload stores asset URL!
    const avatarUploadSpy = vi
      .spyOn(workspaceApi, 'uploadWorkspaceCatalogAsset')
      .mockResolvedValue({
        id: 'up_avatar_1',
        url: '/api/mowan/workspace/uploads/up_avatar_1',
        preview_url: '/api/mowan/workspace/uploads/up_avatar_1?sig=test',
        mime_type: 'image/png',
        size_bytes: 128,
      })

    fireEvent.click(screen.getByTestId('skills-create-btn'))
    await screen.findByTestId('skill-editor-form')
    expect(screen.getByTestId('skill-editor-char-count')).toHaveTextContent(
      '50,000'
    )
    fireEvent.click(screen.getByTestId('skill-mode-resident'))
    expect(screen.getByTestId('skill-editor-char-count')).toHaveTextContent(
      '30,000'
    )
    fireEvent.click(screen.getByTestId('skill-mode-on-demand'))

    expect(
      screen.queryByTestId('skill-editor-check-only')
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByTestId('skill-editor-public'))
    expect(screen.getByTestId('skill-editor-check-only')).toBeInTheDocument()

    const avatarInput = screen.getByTestId('skill-editor-avatar-input')
    fireEvent.change(avatarInput, {
      target: {
        files: [new File(['png'], 'avatar.png', { type: 'image/png' })],
      },
    })
    await waitFor(() => {
      expect(avatarUploadSpy).toHaveBeenCalledTimes(1)
    })

    const contentArea = await screen.findByTestId('skill-editor-content')
    fireEvent.change(contentArea, {
      target: { value: 'Raw unpolished instructions' },
    })
    fireEvent.click(screen.getByTestId('skill-polish-btn'))
    await waitFor(() => {
      expect(contentArea).toHaveValue('Polished professional instructions')
    })
    const undoBtn = screen.getByTestId('skill-polish-undo-btn')
    fireEvent.click(undoBtn)
    expect(contentArea).toHaveValue('Raw unpolished instructions')

    fireEvent.click(screen.getByTestId('skill-editor-back-btn'))
    await screen.findByTestId('skill-card-skl_free')

    // 5. Real fflate .zip extraction + zip-slip rejection
    const validZipBytes = zipSync({
      'folder/skill.md': strToU8('---\nname: Zip Skill\n---\nHello from zip'),
    })
    const zipFile = new File([validZipBytes], 'bundle.zip', {
      type: 'application/zip',
    })
    const extracted = await extractSkillTextFromFile(zipFile)
    expect(extracted.filename).toBe('folder/skill.md')
    expect(extracted.rawText).toContain('Hello from zip')

    const maliciousZipBytes = zipSync({
      '../../etc/passwd.md': strToU8('bad'),
    })
    const badZipFile = new File([maliciousZipBytes], 'evil.zip', {
      type: 'application/zip',
    })
    await expect(extractSkillTextFromFile(badZipFile)).rejects.toThrow(
      /Unsafe zip entry path/i
    )

    // Zip-bomb pre-decompression filter rejects oversized entry > 2 MB before inflating!
    const hugeCompressed = zipSync(
      { 'bomb.md': strToU8('A'.repeat(2_100_000)) },
      { level: 9 }
    )
    expect(hugeCompressed.byteLength).toBeLessThan(100_000)
    const bombFile = new File([hugeCompressed], 'bomb.zip', {
      type: 'application/zip',
    })
    await expect(extractSkillTextFromFile(bombFile)).rejects.toThrow(
      /exceeds 2 MB limit/i
    )
  })

  it('SkillsDialog renders HD icons, recommend_resident badge, community author_avatar, polish model switcher, and copy/export .md', async () => {
    const officialProtectedSkill: WorkspaceSkillItem = {
      id: 'skl_off_1',
      author_user_id: 0,
      author_name: '魔丸官方',
      source: 'official',
      category: 'life',
      name: 'Official Companion',
      avatar: '/images/mowan/workspace/skills/companion.png',
      description: 'Warm daily companion.',
      content: '',
      content_hidden: true,
      required_tools: [],
      is_public: true,
      check_only: true,
      recommend_resident: true,
      is_owner: false,
      install_count: 100,
      score: 98,
      active_mode: '',
      created_at: 1700000000,
      updated_at: 1700000000,
    }
    const readableCommunitySkill: WorkspaceSkillItem = {
      id: 'skl_comm_1',
      author_user_id: 88,
      author_name: 'Lin',
      author_avatar: '/api/mowan/workspace/uploads/lin_av',
      source: 'community',
      category: 'writing',
      name: 'Open Essay Craft',
      avatar: '📝',
      description: 'Structured essays',
      content: '# Essay Rules\nWrite crisp paragraphs.',
      content_hidden: false,
      required_tools: ['web_search'],
      is_public: true,
      check_only: false,
      recommend_resident: false,
      is_owner: false,
      install_count: 25,
      score: 90,
      active_mode: '',
      created_at: 1700000000,
      updated_at: 1700000000,
    }
    vi.spyOn(agentApi, 'listWorkspaceSkills').mockResolvedValue({
      items: [officialProtectedSkill, readableCommunitySkill],
      active: {
        resident: null,
        on_demand: [],
        on_demand_count: 0,
        max_on_demand: 30,
        resident_limit: 30000,
        on_demand_max_len: 50000,
      },
    })
    const polishSpy = vi
      .spyOn(agentApi, 'polishSkillPrompt')
      .mockResolvedValue({
        original_content: 'Draft skill prompt',
        polished_content: 'Polished by Claude',
        model_name: 'claude-3-7-sonnet',
        prompt_tokens: 20,
        completion_tokens: 15,
        total_tokens: 35,
        quota_cost: 12,
      })

    const writeTextSpy = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextSpy },
    })
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:skill-md')
    const revokeObjectUrlSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {})

    const chatModels: WorkspaceModelItem[] = [
      {
        model_name: 'gpt-4o',
        display_name: 'GPT-4o',
        category: 'chat',
        vendor: 'OpenAI',
        icon_url: '',
        summary: '',
        guide_markdown: '',
        is_new: false,
        sort_order: 1,
        success_rate: null,
        samples_24h: 0,
        latency_ms: null,
        response_samples_1h: 0,
        selectable_channel_count: 1,
        quote: { comparison: 'unavailable', currency: 'USD', prices: [] },
        attachment_limits: {
          max_count: 10,
          max_image_count: 5,
          max_doc_count: 5,
          max_single_mb: 10,
          max_total_mb: 20,
          supported_types: ['image/png'],
        },
      },
      {
        model_name: 'claude-3-7-sonnet',
        display_name: 'Claude 3.7 Sonnet',
        category: 'chat',
        vendor: 'Anthropic',
        icon_url: '',
        summary: '',
        guide_markdown: '',
        is_new: false,
        sort_order: 2,
        success_rate: null,
        samples_24h: 0,
        latency_ms: null,
        response_samples_1h: 0,
        selectable_channel_count: 1,
        quote: { comparison: 'unavailable', currency: 'USD', prices: [] },
        attachment_limits: {
          max_count: 10,
          max_image_count: 5,
          max_doc_count: 5,
          max_single_mb: 10,
          max_total_mb: 20,
          supported_types: ['image/png'],
        },
      },
    ]

    render(
      <SkillsDialog
        open
        onOpenChange={() => {}}
        activeModelName='gpt-4o'
        chatModels={chatModels}
      />
    )

    const officialCard = await screen.findByTestId('skill-card-skl_off_1')
    expect(
      screen.getByTestId('skill-recommend-resident-skl_off_1')
    ).toBeInTheDocument()
    expect(officialCard.querySelector('img')?.getAttribute('src')).toBe(
      '/images/mowan/workspace/skills/companion.png'
    )
    expect(
      screen.queryByTestId('skill-community-author-skl_off_1')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByTestId('skill-install-btn-skl_off_1')
    ).not.toBeInTheDocument()

    const commAuthor = screen.getByTestId('skill-community-author-skl_comm_1')
    expect(commAuthor.querySelector('img')?.getAttribute('src')).toBe(
      '/api/mowan/workspace/uploads/lin_av'
    )

    fireEvent.click(screen.getByTestId('skill-detail-btn-skl_off_1'))
    await screen.findByTestId('skill-detail-view')
    expect(
      screen.queryByTestId('skill-detail-copy-btn')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByTestId('skill-detail-export-md-btn')
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByTestId('skill-detail-back-btn'))

    fireEvent.click(screen.getByTestId('skill-detail-btn-skl_comm_1'))
    await screen.findByTestId('skill-detail-view')
    fireEvent.click(screen.getByTestId('skill-detail-copy-btn'))
    expect(writeTextSpy).toHaveBeenCalledWith(
      '# Essay Rules\nWrite crisp paragraphs.'
    )
    fireEvent.click(screen.getByTestId('skill-detail-export-md-btn'))
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:skill-md')
    fireEvent.click(screen.getByTestId('skill-detail-back-btn'))

    fireEvent.click(screen.getByTestId('skills-create-btn'))
    await screen.findByTestId('skill-editor-form')
    const modelSelect = screen.getByTestId('skill-polish-model-select')
    fireEvent.change(modelSelect, { target: { value: 'claude-3-7-sonnet' } })
    fireEvent.change(screen.getByTestId('skill-editor-content'), {
      target: { value: 'Draft skill prompt' },
    })
    fireEvent.click(screen.getByTestId('skill-polish-btn'))
    await waitFor(() => {
      expect(polishSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          model_name: 'claude-3-7-sonnet',
          content: 'Draft skill prompt',
        })
      )
    })
  })
})

describe('Rich Artifact Renderers — Markmap, 12-Type VChart, Stoppable HTML Sandbox & Document Card (A19)', () => {
  it('renders MarkmapCard via dynamic markmap-lib/view import and builds valid VChart specs for all 12 chart types including candlestick K-line', async () => {
    // 1. All 12 chart types normalized & built cleanly
    expect(SUPPORTED_VCHART_TYPES).toHaveLength(12)
    for (const ct of SUPPORTED_VCHART_TYPES) {
      const spec = buildVChartSpec(
        ct,
        {
          values:
            ct === 'candlestick'
              ? [
                  {
                    date: '2026-01-01',
                    open: 100,
                    close: 112,
                    high: 120,
                    low: 95,
                  },
                ]
              : [
                  {
                    category: 'A',
                    x: 'A',
                    y: 10,
                    value: 10,
                    name: 'A',
                    source: 'A',
                    target: 'B',
                  },
                ],
        },
        `Chart ${ct}`
      )
      expect(spec).toBeTruthy()
      expect(spec.tooltip).toBeTruthy()
      if (ct === 'horizontal_bar') {
        expect(spec.direction).toBe('horizontal')
      }
      if (ct === 'candlestick') {
        expect(spec.type).toBe('common')
        expect(Array.isArray(spec.series)).toBe(true)
      }
    }

    // 2. Render VChartCard with candlestick + PNG export
    const toDataUrlMock = vi.fn(() => 'data:image/png;base64,AAAA')
    HTMLCanvasElement.prototype.toDataURL = toDataUrlMock

    render(
      <div>
        <MarkmapCard title='Gateway Map' markdown={'# Gateway\n## Eino'} />
        <VChartCard
          title='Stock K-Line'
          chartType='candlestick'
          spec={{
            values: [
              { date: '2026-01-01', open: 10, close: 15, high: 18, low: 9 },
            ],
          }}
        />
      </div>
    )

    await waitFor(() => {
      const markmapSvg = screen.getByTestId('markmap-svg')
      expect(markmapSvg).toHaveClass('ws-markmap-svg')
      expect(markmapSvg.innerHTML).toContain('markmap-rendered-node')
      expect(screen.getByTestId('mock-vchart-canvas')).toBeInTheDocument()
    })
    expect(screen.getByTestId('vchart-artifact-card')).toHaveAttribute(
      'data-chart-type',
      'candlestick'
    )
    fireEvent.click(screen.getByTestId('vchart-export-png-btn'))
    expect(toDataUrlMock).toHaveBeenCalledWith('image/png')
  })

  it('strictly isolates WebSandboxCard without allow-same-origin and immediately destroys <iframe> on Stop Preview, and supports DocumentArtifactCard save-to-assets', async () => {
    const uploadSpy = vi
      .spyOn(assetsApi, 'uploadWorkspaceAsset')
      .mockResolvedValue({
        id: 'ast_doc_saved',
        user_id: 1,
        kind: 'document',
        semantic_tag: '',
        name: 'report.docx',
        description: '',
        mime_type:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        file_ext: '.docx',
        size_bytes: 12,
        url: '/api/mowan/workspace/assets/ast_doc_saved/content',
        meta: {},
        pinned: false,
        locked: false,
        permanent: false,
        expires_at: null,
        created_at: 1700000000,
        updated_at: 1700000000,
      })

    render(
      <div>
        <WebSandboxCard
          title='Interactive Calculator'
          html='<html><body><h1>Calc</h1><script>window.__ran=true</script></body></html>'
        />
        <DocumentArtifactCard
          title='Quarterly Report'
          file={{
            filename: 'report.docx',
            format: 'docx',
            mime_type:
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            size_bytes: 12,
            data_base64: btoa('fake-docx-bin'),
          }}
        />
      </div>
    )

    // 1. WebSandboxCard: NO iframe before user clicks Run Preview
    expect(screen.queryByTestId('web-sandbox-iframe')).not.toBeInTheDocument()
    expect(
      screen.getByTestId('web-sandbox-stopped-placeholder')
    ).toBeInTheDocument()
    expect(screen.getByTestId('web-sandbox-size')).toHaveTextContent(/\d+ B/)
    // Regression guard: internal i18n code like 'zhCN' must never crash Intl.NumberFormat
    expect(assetsApi.formatAssetBytes(19073, 'zhCN')).toBe('18.6 KB')

    // Clicking fullscreen while idle opens isolated fullscreen overlay without starting inline card
    fireEvent.click(screen.getByTestId('web-sandbox-fullscreen-btn'))
    const fullscreenIframe = screen.getByTestId('web-sandbox-fullscreen-iframe')
    expect(fullscreenIframe.getAttribute('sandbox')).toBe('allow-scripts')
    expect(fullscreenIframe.getAttribute('sandbox')).not.toContain(
      'allow-same-origin'
    )
    fireEvent.click(screen.getByTestId('web-sandbox-fullscreen-reload-btn'))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(
      screen.queryByTestId('web-sandbox-fullscreen-overlay')
    ).not.toBeInTheDocument()
    expect(screen.queryByTestId('web-sandbox-iframe')).not.toBeInTheDocument()

    // Click Run Preview -> iframe mounts with EXACT sandbox="allow-scripts" (NEVER allow-same-origin!)
    fireEvent.click(screen.getByTestId('web-sandbox-run-btn'))
    const iframe = screen.getByTestId('web-sandbox-iframe')
    expect(iframe.tagName).toBe('IFRAME')
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts')
    expect(iframe.getAttribute('sandbox')).not.toContain('allow-same-origin')

    // Click Stop Preview -> IMMEDIATELY unmounts & destroys <iframe> DOM node!
    fireEvent.click(screen.getByTestId('web-sandbox-stop-btn'))
    expect(screen.queryByTestId('web-sandbox-iframe')).not.toBeInTheDocument()
    expect(
      screen.getByTestId('web-sandbox-stopped-placeholder')
    ).toBeInTheDocument()

    // Clicking anywhere on the preview placeholder body also starts preview cleanly
    fireEvent.click(screen.getByTestId('web-sandbox-stopped-placeholder'))
    expect(screen.getByTestId('web-sandbox-iframe')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('web-sandbox-stop-btn'))
    expect(screen.queryByTestId('web-sandbox-iframe')).not.toBeInTheDocument()

    // 2. DocumentArtifactCard: Save to Assets uploads binary cleanly
    fireEvent.click(screen.getByTestId('doc-artifact-save-asset-btn'))
    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1)
    })
  })

  it('does not loop GET /agent/skills when parent passes an inline onActiveSkillsChanged callback', async () => {
    const emptyActive: ActiveSkillsSummary = {
      resident: null,
      on_demand: [],
      on_demand_count: 0,
      max_on_demand: 30,
      resident_limit: 30000,
      on_demand_max_len: 50000,
    }
    const listSpy = vi
      .spyOn(agentApi, 'listWorkspaceSkills')
      .mockResolvedValue({ items: [], active: emptyActive })

    function StatefulHost() {
      const [, setSummary] = useState<ActiveSkillsSummary | null>(null)
      return (
        <SkillsDialog
          open
          onOpenChange={() => {}}
          onActiveSkillsChanged={(s) => setSummary(s)}
        />
      )
    }

    render(<StatefulHost />)
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledTimes(1)
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60))
    })
    expect(listSpy).toHaveBeenCalledTimes(1)
  })

  it('keeps HelpPopover pinned open on click after hover and renders above dialog z-index', () => {
    render(
      <HelpPopover ariaLabel='Help Test' title='Help Title'>
        <p>Detailed help explanation</p>
      </HelpPopover>
    )
    const trigger = screen.getByRole('button', { name: 'Help Test' })

    // Hover opens transiently
    fireEvent.mouseEnter(trigger)
    const popover = document.querySelector<HTMLElement>(
      '[data-slot="workspace-help-popover"]'
    )
    expect(popover).not.toBeNull()
    expect(Number(popover?.style.zIndex)).toBeGreaterThanOrEqual(400)

    // Clicking right after hover must PIN open instead of immediately closing!
    fireEvent.click(trigger)
    expect(
      document.querySelector('[data-slot="workspace-help-popover"]')
    ).not.toBeNull()

    // Second click unpins and closes
    fireEvent.click(trigger)
    expect(
      document.querySelector('[data-slot="workspace-help-popover"]')
    ).toBeNull()
  })

  it('populates ModelMultiSelectDialog immediately from cached bootstrap models while /models is still pending', () => {
    vi.spyOn(workspaceApi, 'getWorkspaceModels').mockImplementation(
      () => new Promise(() => {})
    )
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    qc.setQueryData(['workspace', 'bootstrap'], {
      models: [
        {
          model_name: 'gpt-image-2.5-flare',
          display_name: 'gpt-image-2.5-flare',
          category: 'image',
          vendor: 'OpenAI',
          icon_url: '',
          summary: '',
          guide_markdown: '',
          is_new: false,
          sort_order: 1,
          success_rate: 100,
          samples_24h: 10,
          latency_ms: 1000,
          response_samples_1h: 2,
          selectable_channel_count: 1,
          quote: { comparison: 'unavailable', currency: 'CNY', prices: [] },
          attachment_limits: {
            max_count: 4,
            max_image_count: 4,
            max_doc_count: 0,
            max_single_mb: 20,
            max_total_mb: 20,
            supported_types: ['image'],
          },
        } satisfies WorkspaceModelItem,
      ],
    })

    render(
      <QueryClientProvider client={qc}>
        <ModelMultiSelectDialog
          open
          onOpenChange={() => {}}
          category='image'
          selected={[]}
          onConfirm={() => {}}
        />
      </QueryClientProvider>
    )

    expect(
      screen.getByTestId('adv-model-option-gpt-image-2.5-flare')
    ).toBeInTheDocument()
  })

  it('sanitizes tool error pills and omits default legend on single-series bar charts', () => {
    const singleBar = buildVChartSpec(
      'bar',
      { values: [{ category: 'Q1', value: 120 }] },
      'Quarterly Revenue'
    )
    expect(singleBar.legends).toBeUndefined()

    const groupedBar = buildVChartSpec(
      'bar',
      {
        seriesField: 'region',
        values: [{ category: 'Q1', value: 120, region: 'East' }],
      },
      'Regional Revenue'
    )
    expect(groupedBar.legends).toBeTruthy()

    // ECharts-style `{ x, series: [{ name, data }] }` emitted by LLMs must normalize into valid VChart data without invalid `series`
    const echartsSingle = buildVChartSpec(
      'bar',
      {
        x: ['Q1', 'Q2', 'Q3', 'Q4'],
        series: [{ name: '研发投入', data: [120, 150, 180, 210] }],
      },
      '2025年各季度研发投入（万元）'
    )
    expect(echartsSingle.series).toBeUndefined()
    expect(echartsSingle.x).toBeUndefined()
    expect(echartsSingle.legends).toBeUndefined()
    expect(echartsSingle.data).toEqual([
      {
        id: 'data',
        values: [
          { category: 'Q1', value: 120 },
          { category: 'Q2', value: 150 },
          { category: 'Q3', value: 180 },
          { category: 'Q4', value: 210 },
        ],
      },
    ])

    const echartsMulti = buildVChartSpec(
      'line',
      {
        x: ['Q1', 'Q2'],
        series: [
          { name: '2024', data: [100, 130] },
          { name: '2025', data: [120, 150] },
        ],
      },
      'YoY Comparison'
    )
    expect(echartsMulti.series).toBeUndefined()
    expect(echartsMulti.seriesField).toBe('series')
    expect(echartsMulti.legends).toBeTruthy()
    expect(echartsMulti.data).toEqual([
      {
        id: 'data',
        values: [
          { x: 'Q1', y: 100, series: '2024' },
          { x: 'Q2', y: 130, series: '2024' },
          { x: 'Q1', y: 120, series: '2025' },
          { x: 'Q2', y: 150, series: '2025' },
        ],
      },
    ])

    render(
      <ChatToolCalls
        toolEvents={[
          {
            id: 'tc_spec',
            name: 'generate_document',
            summary: 'spec_loaded',
            display_args: 'PPTX',
          },
          {
            id: 'tc_skill',
            name: 'load_skill',
            display_args: '办公文档排版助手',
          },
          {
            id: 'tc_pptx',
            name: 'generate_document',
            display_args: 'Demo演示_三页样张.pptx',
            item_count: 3,
          },
          {
            id: 'tc_err',
            name: 'web_search',
            error:
              'web_search is currently unavailable: no enabled channel provides deepseek-search in accessible groups; answer directly using available context',
          },
        ]}
      />
    )
    expect(
      screen.getByTestId('tool-event-generate_document-spec')
    ).toBeInTheDocument()
    expect(screen.getByTestId('tool-event-load_skill').textContent).toContain(
      '办公文档排版助手'
    )
    expect(
      screen.getByTestId('tool-event-generate_document').textContent
    ).toContain('Demo演示_三页样张.pptx')
    const pill = screen.getByTestId('tool-event-web_search')
    expect(pill.textContent).not.toContain('answer directly')
    expect(pill.textContent).toContain('deepseek-search')
  })

  it('renders dark PPTX DocumentArtifactCard with format tone and slide count metadata', () => {
    render(
      <DocumentArtifactCard
        title='Demo演示_三页样张.pptx'
        file={{
          filename: 'Demo演示_三页样张.pptx',
          format: 'pptx',
          mime_type:
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          size_bytes: 23490,
          slide_count: 3,
          asset_id: 'ast_pptx_demo',
          url: '/api/mowan/workspace/assets/ast_pptx_demo/content',
        }}
      />
    )
    const card = screen.getByTestId('document-artifact-card')
    expect(card).toHaveAttribute('data-doc-format', 'pptx')
    expect(card.textContent).toContain('Demo演示_三页样张.pptx')
    expect(card.textContent).toContain('22.9 KB')
    expect(screen.getByTestId('doc-artifact-save-asset-btn')).toBeDisabled()
    expect(screen.getByTestId('doc-artifact-download-btn')).toBeEnabled()
  })
})
