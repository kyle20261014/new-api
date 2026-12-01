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
import {
  AlertCircle,
  ArrowLeft,
  Brain,
  ChevronDown,
  Download,
  FileText,
  History,
  Info,
  Layers,
  Paperclip,
  Plus,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Response } from '@/components/ai-elements/response'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import { dispatchOpenAdvancedSettings } from '../agent/api'
import { MessageArtifactRenderer } from '../artifacts/ArtifactRenderer'
import { stripRenderedArtifactFences } from '../artifacts/parser'
import {
  assetToAttachmentRef,
  formatAssetBytes,
  inferAssetKindFromFile,
  uploadWorkspaceAsset,
} from '../assets/api'
import { ReferenceAssetPickerDialog } from '../assets/ReferenceAssetPickerDialog'
import type { MessageAttachmentRef } from '../assets/types'
import { ModelAvatar } from '../components/shared'
import { SmartRoutingPicker } from '../components/SmartRoutingControls'
import type { WorkspaceModelItem } from '../types'
import { stopWorkspaceCompareRun, streamCompareColumn } from './api'
import {
  type WorkspaceAttachmentLimits,
  validateAttachmentAddition,
} from './attachment-validation'
import { ChatToolCalls, type ToolEventMeta } from './ChatToolCalls'
import { CompareModelConfigModal } from './CompareModelConfigModal'
import { triggerTextDownload } from './export-utils'
import type { ChatMessageArtifactSettings } from './extensions'
import type {
  CompareColumnState,
  CompareHistoryMessage,
  WorkspaceMessageItem,
} from './types'

import './compare-workspace.css'

const PAGE_SCOPE = { 'data-v-9cf5a2d2': '' } as const
const SELECTOR_SCOPE = { 'data-v-e1d7eebe': '' } as const
const WELCOME_SCOPE = { 'data-v-cf3026ac': '' } as const
const ROUND_SCOPE = { 'data-v-0a63ca35': '' } as const
const CARD_SCOPE = { 'data-v-033d8a5c': '' } as const
const SUMMARY_SCOPE = { 'data-v-23fca381': '' } as const
const CONV_SCOPE = { 'data-v-d796e2db': '' } as const
const ATTACH_BTN_SCOPE = { 'data-v-8a5529cf': '' } as const
const FILE_LIST_SCOPE = { 'data-v-ac2b0c73': '' } as const

const MAX_COMPARE_MODELS = 4
const MAX_COMPARE_ATTACHMENTS = 10
const AUTO_SCROLL_BOTTOM_THRESHOLD_PX = 48
const LONG_CONTENT_FOLD_THRESHOLD = 460
const COMPARE_SESSION_STORAGE_KEY = 'mowan:workspace:compare-session:v1'
const MAX_PERSISTED_COMPARE_ROUNDS = 20

export interface CompareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  chatModels: WorkspaceModelItem[]
  defaultModelName: string
  privacyMode: boolean
  sessionEpoch?: number
  artifactSettings?: ChatMessageArtifactSettings
}

interface CompareSummaryState {
  modelName: string
  displayName: string
  runId: string | null
  status: 'waiting' | 'streaming' | 'complete' | 'interrupted' | 'error'
  reasoning: string
  content: string
  error: string
  promptTokens: number
  completionTokens: number
  reasoningTokens: number
  cacheReadTokens?: number
  cacheCreationTokens?: number
  totalTokens: number
  quotaCost: number
  latencyMs: number
  channelName: string
  artifacts?: unknown[]
  toolEvents?: unknown[]
  budgetWrapup?: boolean
}

interface CompareRound {
  id: string
  prompt: string
  attachments: MessageAttachmentRef[]
  columns: CompareColumnState[]
  summaryModel: string
  summary: CompareSummaryState | null
}

interface PersistedCompareSession {
  selectedModels: string[]
  summaryModel: string
  rounds: CompareRound[]
  savedAt: number
}

function formatCompareLatency(
  latencyMs: number,
  locale: string | undefined
): string {
  if (!latencyMs || latencyMs <= 0) return ''
  if (latencyMs < 1000) {
    return `${formatNumber(Math.round(latencyMs), locale)} ms`
  }
  const seconds = Math.round((latencyMs / 1000) * 10) / 10
  return `${formatNumber(seconds, locale)} s`
}

function buildSyntheticCompareMessage(
  id: string,
  modelName: string,
  content: string,
  artifacts?: unknown[],
  budgetWrapup?: boolean
): WorkspaceMessageItem {
  return {
    id,
    conversation_id: 'compare',
    user_id: 0,
    turn_index: 1,
    role: 'assistant',
    status: 'complete',
    origin_message_id: id,
    content,
    reasoning_content: '',
    attachments: [],
    meta: {
      ...(artifacts && artifacts.length > 0 ? { artifacts } : {}),
      ...(budgetWrapup ? { budget_wrapup: true } : {}),
    },
    prompt_tokens: 0,
    completion_tokens: 0,
    reasoning_tokens: 0,
    total_tokens: 0,
    quota_cost: 0,
    channel_id: 0,
    channel_name: '',
    model_name: modelName,
    latency_ms: 0,
    created_at: 0,
    updated_at: 0,
  }
}

function buildColumnHistoryMessages(
  priorRounds: CompareRound[],
  modelName: string
): CompareHistoryMessage[] {
  const history: CompareHistoryMessage[] = []
  for (const prev of priorRounds) {
    const userText = prev.prompt.trim()
    if (!userText) continue
    history.push({ role: 'user', content: userText })
    const matchedCol = prev.columns.find((c) => c.modelName === modelName)
    const assistantText = matchedCol?.content.trim()
    if (assistantText) {
      history.push({ role: 'assistant', content: assistantText })
    }
  }
  return history
}

function buildCompareSessionMarkdown(rounds: CompareRound[]): string {
  const lines: string[] = [
    '# Multi-Model Compare Session',
    '',
    `- Exported: ${new Date().toISOString()}`,
    `- Rounds: ${rounds.length}`,
    '',
    '---',
    '',
  ]
  for (let i = 0; i < rounds.length; i += 1) {
    const round = rounds[i]
    lines.push(`## Round ${i + 1}`, '', '### Prompt', '', round.prompt, '')
    for (const col of round.columns) {
      const meta: string[] = []
      if (col.totalTokens > 0) meta.push(`${col.totalTokens} tokens`)
      if (col.reasoningTokens > 0) {
        meta.push(`reasoning ${col.reasoningTokens} tokens`)
      }
      if (col.latencyMs > 0) meta.push(`${col.latencyMs} ms`)
      if (col.channelName) meta.push(col.channelName)
      const metaSuffix = meta.length > 0 ? ` (${meta.join(' · ')})` : ''
      lines.push(`### ${col.displayName}${metaSuffix}`, '')
      if (col.reasoning.trim()) {
        lines.push(
          '<details>',
          '<summary>Reasoning</summary>',
          '',
          col.reasoning.trim(),
          '',
          '</details>',
          ''
        )
      }
      lines.push(col.content || col.error || `_${col.status}_`, '')
    }
    if (round.summary && (round.summary.content || round.summary.error)) {
      lines.push(`### Summary (${round.summary.displayName})`, '')
      if (round.summary.reasoning.trim()) {
        lines.push(
          '<details>',
          '<summary>Reasoning</summary>',
          '',
          round.summary.reasoning.trim(),
          '',
          '</details>',
          ''
        )
      }
      lines.push(round.summary.content || round.summary.error, '')
    }
    lines.push('---', '')
  }
  return lines.join('\n')
}

function loadSavedCompareSession(): PersistedCompareSession | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(COMPARE_SESSION_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PersistedCompareSession>
    if (!Array.isArray(parsed.rounds) || parsed.rounds.length === 0) {
      return null
    }
    return {
      selectedModels: Array.isArray(parsed.selectedModels)
        ? parsed.selectedModels
        : [],
      summaryModel:
        typeof parsed.summaryModel === 'string' ? parsed.summaryModel : '',
      rounds: parsed.rounds,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    }
  } catch {
    return null
  }
}

function saveCompareSession(session: PersistedCompareSession): void {
  if (typeof window === 'undefined') return
  try {
    const sanitizedRounds = session.rounds
      .slice(-MAX_PERSISTED_COMPARE_ROUNDS)
      .map((round) => ({
        ...round,
        columns: round.columns.map((col) => ({
          ...col,
          status: col.status === 'streaming' ? 'interrupted' : col.status,
        })),
        summary: round.summary
          ? {
              ...round.summary,
              status:
                round.summary.status === 'streaming' ||
                round.summary.status === 'waiting'
                  ? 'interrupted'
                  : round.summary.status,
            }
          : null,
      }))
    window.localStorage.setItem(
      COMPARE_SESSION_STORAGE_KEY,
      JSON.stringify({
        ...session,
        rounds: sanitizedRounds,
      })
    )
  } catch {
    // ignore storage quota errors
  }
}

function clearSavedCompareSession(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(COMPARE_SESSION_STORAGE_KEY)
  } catch {
    // ignore
  }
}

function generateRoundId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `cmp_round_${crypto.randomUUID()}`
  }
  return `cmp_round_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function createInitialColumn(
  index: number,
  model: WorkspaceModelItem
): CompareColumnState {
  return {
    columnIndex: index,
    modelName: model.model_name,
    displayName: model.display_name,
    runId: null,
    status: 'streaming',
    reasoning: '',
    content: '',
    error: '',
    promptTokens: 0,
    completionTokens: 0,
    reasoningTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    relayProtocol: '',
    totalTokens: 0,
    quotaCost: 0,
    latencyMs: 0,
    channelName: '',
    artifacts: [],
    toolEvents: [],
    budgetWrapup: false,
  }
}

function ChatDuoLogoGlyph() {
  return (
    <svg
      width='44'
      height='44'
      viewBox='0 0 1024 1024'
      fill='none'
      aria-hidden='true'
      {...WELCOME_SCOPE}
    >
      <path
        d='M957.626182 374.551273a69.538909 69.538909 0 0 0-10.705455-10.705455 80.337455 80.337455 0 0 0-15.965091-10.193454 72.238545 72.238545 0 0 0-17.966545-5.911273 75.636364 75.636364 0 0 0-41.099636 3.304727 73.960727 73.960727 0 0 0-19.921455 10.938182 70.656 70.656 0 0 0-2.932364 2.327273L510.277818 161.792a81.780364 81.780364 0 0 0-20.573091-43.380364 76.8 76.8 0 0 0-61.114182-25.181091 76.101818 76.101818 0 0 0-66.839272 49.05891 74.565818 74.565818 0 0 0-4.049455 16.942545L174.08 265.588364a73.681455 73.681455 0 0 0-22.621091-13.684364 72.331636 72.331636 0 0 0-18.757818-4.561455 77.125818 77.125818 0 0 0-28.718546 2.327273 72.983273 72.983273 0 0 0-5.399272 1.629091A75.264 75.264 0 0 0 48.546909 306.594909a74.938182 74.938182 0 0 0 66.094546 90.670546l43.938909 189.952a82.664727 82.664727 0 0 0-14.661819 11.962181 84.712727 84.712727 0 0 0-8.843636 11.170909 77.125818 77.125818 0 0 0-12.381091 47.755637 75.310545 75.310545 0 0 0 51.2 64.512 75.869091 75.869091 0 0 0 39.237818 2.513454 85.736727 85.736727 0 0 0 18.990546-6.050909 88.064 88.064 0 0 0 16.942545-10.333091l183.621818 106.402909c0 5.073455-2.606545 10.100364-2.606545 15.173819a78.522182 78.522182 0 0 0 9.541818 36.119272 77.963636 77.963636 0 0 0 53.061818 38.818909 67.165091 67.165091 0 0 0 11.217455 1.349819 72.750545 72.750545 0 0 0 18.757818-1.396364 71.214545 71.214545 0 0 0 14.429091-4.282182 78.336 78.336 0 0 0 32.488727-24.994909 78.289455 78.289455 0 0 0 15.546182-41.844364 85.038545 85.038545 0 0 0-0.232727-12.89309 78.522182 78.522182 0 0 0-7.400727-26.298182l287.045818-301.381818a70.562909 70.562909 0 0 0 10.007272 3.258181 93.556364 93.556364 0 0 0 13.032728 2.327273 71.214545 71.214545 0 0 0 10.472727 0.372364 101.608727 101.608727 0 0 0 10.519273-0.977455 100.770909 100.770909 0 0 0 10.24-2.327273 75.496727 75.496727 0 0 0 12.334545-4.654545 101.143273 101.143273 0 0 0 9.216-5.12 85.643636 85.643636 0 0 0 18.432-16.104727 79.592727 79.592727 0 0 0 8.564364-12.846546 78.475636 78.475636 0 0 0 5.678545-14.289454 69.259636 69.259636 0 0 0 2.653091-15.220364 66.606545 66.606545 0 0 0-0.139636-11.543273 75.496727 75.496727 0 0 0-7.261091-25.879272 72.378182 72.378182 0 0 0-10.658909-16.058182v0.093091z m-134.516364 91.182545l-281.832727 293.748364a61.672727 61.672727 0 0 0-20.666182-5.026909l-41.378909-189.952a100.212364 100.212364 0 0 0 56.878545-83.595637l287.045819-15.173818zM461.079273 772.189091l-183.575273-106.402909c0-5.073455 2.56-10.100364 2.56-15.173818a72.471273 72.471273 0 0 0-5.166545-22.807273l95.650909-75.962182a91.042909 91.042909 0 0 0 28.020363 15.266909 91.694545 91.694545 0 0 0 31.464728 4.980364l41.425454 189.952-10.379636 10.146909zM210.199273 577.163636l-43.938909-189.905454 168.029091 70.888727c0 5.026909-2.56 10.100364-2.56 15.173818a103.936 103.936 0 0 0 7.77309 40.494546l-95.697454 73.495272a73.122909 73.122909 0 0 0-33.605818-10.146909z m-10.333091-268.427636L370.501818 212.48c2.606545 2.513455 2.606545 5.073455 5.213091 7.586909a98.816 98.816 0 0 0 33.605818 22.807273v134.237091a90.624 90.624 0 0 0-32.162909 13.777454 88.808727 88.808727 0 0 0-22.062545 21.643637L199.912727 346.763636a185.716364 185.716364 0 0 0 0-37.981091h-0.046545z m297.378909-96.256l325.818182 195.025455v7.540363L528.290909 432.872727a118.597818 118.597818 0 0 0-6.981818-12.241454 94.859636 94.859636 0 0 0-8.471273-11.217455 113.152 113.152 0 0 0-12.101818-11.776 101.003636 101.003636 0 0 0-21.271273-13.637818 100.677818 100.677818 0 0 0-18.432-6.842182V242.874182a106.123636 106.123636 0 0 0 23.272728-12.660364 45.056 45.056 0 0 0 12.89309-17.733818z'
        fill='#ffffff'
      />
    </svg>
  )
}

function SendArrowGlyph() {
  return (
    <svg
      width='16'
      height='16'
      viewBox='0 0 24 24'
      fill='none'
      aria-hidden='true'
      className='send-icon'
      {...PAGE_SCOPE}
    >
      <path
        d='M12.002 3c.424 0 .806.177 1.079.46l5.98 5.98.103.114a1.5 1.5 0 0 1-2.225 2.006l-3.437-3.436V19.5l-.008.153a1.5 1.5 0 0 1-2.985 0l-.007-.153V8.122l-3.44 3.438a1.5 1.5 0 0 1-2.225-2.006l.103-.115 6-5.999.025-.025.059-.052.044-.037c.029-.023.06-.044.09-.065l.014-.01a1.43 1.43 0 0 1 .101-.062l.03-.017c.209-.11.447-.172.699-.172Z'
        fill='currentColor'
      />
    </svg>
  )
}

function CompareWelcomeHero(props: { onSelectExample: (text: string) => void }) {
  const { t } = useTranslation()

  const features = [
    {
      key: 'multiplePerspectives',
      title: t('workspace.compare.featPerspectiveTitle'),
      desc: t('workspace.compare.featPerspectiveDesc'),
      bg: 'linear-gradient(135deg, rgba(255,215,0,0.15), rgba(255,140,0,0.1))',
    },
    {
      key: 'intelligentIntegration',
      title: t('workspace.compare.featIntegrationTitle'),
      desc: t('workspace.compare.featIntegrationDesc'),
      bg: 'linear-gradient(135deg, rgba(168,85,247,0.15), rgba(139,92,246,0.1))',
    },
    {
      key: 'parallelAcceleration',
      title: t('workspace.compare.featParallelTitle'),
      desc: t('workspace.compare.featParallelDesc'),
      bg: 'linear-gradient(135deg, rgba(0,217,255,0.15), rgba(59,130,246,0.1))',
    },
    {
      key: 'qualityAssurance',
      title: t('workspace.compare.featQualityTitle'),
      desc: t('workspace.compare.featQualityDesc'),
      bg: 'linear-gradient(135deg, rgba(255,107,157,0.15), rgba(236,72,153,0.1))',
    },
  ] as const

  const quickExamples = [
    {
      key: 'analysis',
      icon: '🧠',
      label: t('workspace.compare.quickAnalysisLabel'),
      prompt: t('workspace.compare.quickAnalysisPrompt'),
    },
    {
      key: 'code',
      icon: '💻',
      label: t('workspace.compare.quickCodeLabel'),
      prompt: t('workspace.compare.quickCodePrompt'),
    },
    {
      key: 'writing',
      icon: '📝',
      label: t('workspace.compare.quickWritingLabel'),
      prompt: t('workspace.compare.quickWritingPrompt'),
    },
    {
      key: 'compare',
      icon: '🔍',
      label: t('workspace.compare.quickCompareLabel'),
      prompt: t('workspace.compare.quickComparePrompt'),
    },
  ] as const

  return (
    <div className='xin-dui-hua' {...WELCOME_SCOPE}>
      <div className='bg-layer' {...WELCOME_SCOPE}>
        <div className='bg-orb orb-1' {...WELCOME_SCOPE} />
        <div className='bg-orb orb-2' {...WELCOME_SCOPE} />
        <div className='bg-grid' {...WELCOME_SCOPE} />
      </div>

      <div className='main-content' {...WELCOME_SCOPE}>
        <div className='header-zone' {...WELCOME_SCOPE}>
          <div className='logo-wrap' {...WELCOME_SCOPE}>
            <div className='logo-pulse' {...WELCOME_SCOPE} />
            <div className='logo-icon' {...WELCOME_SCOPE}>
              <ChatDuoLogoGlyph />
            </div>
          </div>

          <div className='title-group' {...WELCOME_SCOPE}>
            <h1 className='main-title' {...WELCOME_SCOPE}>
              {t('workspace.compare.heroTitlePrefix')}{' '}
              <span className='highlight' {...WELCOME_SCOPE}>
                {t('workspace.compare.heroTitleHighlight')}
              </span>
            </h1>
            <p className='sub-title' {...WELCOME_SCOPE}>
              {t('workspace.compare.heroSubtitle')}
            </p>
          </div>
        </div>

        <div className='features-zone' {...WELCOME_SCOPE}>
          {features.map((feat, idx) => (
            <div className='feature-item' key={feat.key} {...WELCOME_SCOPE}>
              <div
                className='feat-icon'
                style={{ background: feat.bg }}
                {...WELCOME_SCOPE}
              >
                <svg
                  width='26'
                  height='26'
                  viewBox='0 0 24 24'
                  fill='none'
                  aria-hidden='true'
                  {...WELCOME_SCOPE}
                >
                  {idx === 0 ? (
                    <>
                      <circle cx='6' cy='6' r='3' fill='#FFD700' />
                      <circle cx='18' cy='6' r='3' fill='#00D9FF' />
                      <circle cx='6' cy='18' r='3' fill='#FF6B9D' />
                      <circle cx='18' cy='18' r='3' fill='#A855F7' />
                    </>
                  ) : null}
                  {idx === 1 ? (
                    <>
                      <path
                        d='M12 3L21 8V16L12 21L3 16V8L12 3Z'
                        stroke='#A855F7'
                        strokeWidth='1.5'
                      />
                      <circle cx='12' cy='12' r='4' fill='#A855F7' />
                    </>
                  ) : null}
                  {idx === 2 ? (
                    <>
                      <path
                        d='M12 2V6M12 18V22M6 12H2M22 12H18'
                        stroke='#00D9FF'
                        strokeWidth='2'
                        strokeLinecap='round'
                      />
                      <circle cx='12' cy='12' r='4' fill='#00D9FF' />
                    </>
                  ) : null}
                  {idx === 3 ? (
                    <>
                      <path
                        d='M9 12L11 14L15 10'
                        stroke='#FF6B9D'
                        strokeWidth='2'
                        strokeLinecap='round'
                        strokeLinejoin='round'
                      />
                      <circle
                        cx='12'
                        cy='12'
                        r='9'
                        stroke='#FF6B9D'
                        strokeWidth='1.5'
                      />
                    </>
                  ) : null}
                </svg>
              </div>
              <div className='feat-info' {...WELCOME_SCOPE}>
                <div className='feat-name' {...WELCOME_SCOPE}>
                  {feat.title}
                </div>
                <div className='feat-desc' {...WELCOME_SCOPE}>
                  {feat.desc}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className='quick-zone' {...WELCOME_SCOPE}>
          <div className='quick-label' {...WELCOME_SCOPE}>
            <span className='spark' {...WELCOME_SCOPE}>
              ✦
            </span>
            <span>{t('workspace.compare.quickStartLabel')}</span>
          </div>
          <div className='quick-list' {...WELCOME_SCOPE}>
            {quickExamples.map((ex) => (
              <button
                key={ex.key}
                type='button'
                className='quick-btn'
                {...WELCOME_SCOPE}
                onClick={() => props.onSelectExample(ex.prompt)}
              >
                <span className='q-icon' {...WELCOME_SCOPE}>
                  {ex.icon}
                </span>
                <span className='q-text' {...WELCOME_SCOPE}>
                  {ex.label}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function resolveCardStatusMeta(
  status: CompareColumnState['status'] | CompareSummaryState['status'],
  t: (key: string) => string
): { cardClass: string; badgeClass: string; label: string } {
  if (status === 'streaming') {
    return {
      cardClass: 'status-streaming',
      badgeClass: 'badge-streaming',
      label: t('workspace.compare.statusStreaming'),
    }
  }
  if (status === 'complete') {
    return {
      cardClass: 'status-completed',
      badgeClass: 'badge-success',
      label: t('workspace.compare.statusCompleted'),
    }
  }
  if (status === 'error') {
    return {
      cardClass: 'status-error',
      badgeClass: 'badge-error',
      label: t('workspace.compare.statusFailed'),
    }
  }
  if (status === 'interrupted') {
    return {
      cardClass: 'status-interrupted',
      badgeClass: 'badge-interrupted',
      label: t('workspace.chat.statusInterrupted'),
    }
  }
  return {
    cardClass: 'status-pending',
    badgeClass: 'badge-pending',
    label: t('workspace.compare.statusWaiting'),
  }
}

/**
 * Full-stage prototype-aligned Multi-Model Collaboration Workspace (`Chat_Duo`, A8):
 * - Welcome hero with 4 feature cards and quick-start prompts
 * - Floating model selector trigger + structured modal & searchable sub-picker (2–4 answer models + optional summary model)
 * - Concurrent per-column SSE streaming with independent stop/retry/copy, thinking collapse, tokens/cost hover reveal, and automatic summary synthesis
 */
export function CompareDialog(props: CompareDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  const defaultSelectedModels = useMemo(() => {
    const initial: string[] = []
    if (
      props.defaultModelName &&
      props.chatModels.some((m) => m.model_name === props.defaultModelName)
    ) {
      initial.push(props.defaultModelName)
    }
    for (const m of props.chatModels) {
      if (initial.length >= 2) break
      if (!initial.includes(m.model_name)) {
        initial.push(m.model_name)
      }
    }
    return initial
  }, [props.chatModels, props.defaultModelName])

  const [customSelectedModels, setCustomSelectedModels] = useState<
    string[] | null
  >(null)
  const selectedModels = customSelectedModels ?? defaultSelectedModels
  const [summaryModel, setSummaryModel] = useState('')
  const [configOpen, setConfigOpen] = useState(false)

  const [prompt, setPrompt] = useState('')
  const [attachments, setAttachments] = useState<MessageAttachmentRef[]>([])
  const [uploadingFile, setUploadingFile] = useState(false)
  const [refPickerOpen, setRefPickerOpen] = useState(false)

  const [rounds, setRounds] = useState<CompareRound[]>([])
  const [savedSession, setSavedSession] =
    useState<PersistedCompareSession | null>(() => loadSavedCompareSession())
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false)
  const [expandedReasoning, setExpandedReasoning] = useState<
    Record<string, boolean>
  >({})
  const [collapsedCards, setCollapsedCards] = useState<Record<string, boolean>>(
    {}
  )
  const [openUsageCard, setOpenUsageCard] = useState<Record<string, boolean>>(
    {}
  )

  const roundsRef = useRef<CompareRound[]>(rounds)
  roundsRef.current = rounds
  const controllersRef = useRef<Map<string, AbortController>>(new Map())
  const summaryTriggeredRef = useRef<Set<string>>(new Set())
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const isPinnedToBottomRef = useRef(true)
  const lastScrollTopRef = useRef(0)
  const autoScrollingRef = useRef(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const lastEpochRef = useRef(props.sessionEpoch)

  const modelByName = useMemo(
    () => new Map(props.chatModels.map((m) => [m.model_name, m])),
    [props.chatModels]
  )

  const abortAllRuns = useCallback(() => {
    for (const ctrl of controllersRef.current.values()) {
      ctrl.abort()
    }
    controllersRef.current.clear()
  }, [])

  useEffect(() => {
    return () => {
      abortAllRuns()
    }
  }, [abortAllRuns])

  // Reset compare workspace when user clicks "+ New Chat" while in compare mode
  useEffect(() => {
    if (
      props.sessionEpoch === undefined ||
      props.sessionEpoch === lastEpochRef.current
    ) {
      return
    }
    lastEpochRef.current = props.sessionEpoch
    if (props.open) {
      abortAllRuns()
      summaryTriggeredRef.current.clear()
      setRounds([])
      setPrompt('')
      setAttachments([])
    }
  }, [abortAllRuns, props.open, props.sessionEpoch])

  const isAnyStreaming = useMemo(
    () =>
      rounds.some(
        (round) =>
          round.columns.some((col) => col.status === 'streaming') ||
          round.summary?.status === 'streaming'
      ),
    [rounds]
  )

  // Persist finished compare sessions locally so users can resume across reloads (W-27)
  useEffect(() => {
    if (rounds.length === 0 || isAnyStreaming) return
    const payload: PersistedCompareSession = {
      selectedModels,
      summaryModel,
      rounds,
      savedAt: Date.now(),
    }
    saveCompareSession(payload)
    setSavedSession(payload)
  }, [isAnyStreaming, rounds, selectedModels, summaryModel])

  const effectiveCompareLimits = useMemo<WorkspaceAttachmentLimits>(() => {
    const activeModels = selectedModels
      .map((name) => modelByName.get(name))
      .filter((m): m is WorkspaceModelItem => Boolean(m))
    if (activeModels.length === 0) {
      return {
        max_count: MAX_COMPARE_ATTACHMENTS,
        max_image_count: MAX_COMPARE_ATTACHMENTS,
        max_doc_count: MAX_COMPARE_ATTACHMENTS,
        max_single_mb: 100,
        max_total_mb: 300,
        supported_types: ['image', 'document', 'audio', 'video'],
      }
    }
    const maxCount = Math.min(
      MAX_COMPARE_ATTACHMENTS,
      ...activeModels.map((m) => m.attachment_limits?.max_count || MAX_COMPARE_ATTACHMENTS)
    )
    const maxSingleMb = Math.min(
      100,
      ...activeModels.map((m) => m.attachment_limits?.max_single_mb || 100)
    )
    const maxTotalMb = Math.min(
      300,
      ...activeModels.map((m) => m.attachment_limits?.max_total_mb || 300)
    )
    return {
      max_count: Math.max(1, maxCount),
      max_image_count: Math.min(
        MAX_COMPARE_ATTACHMENTS,
        ...activeModels.map(
          (m) => m.attachment_limits?.max_image_count || MAX_COMPARE_ATTACHMENTS
        )
      ),
      max_doc_count: Math.min(
        MAX_COMPARE_ATTACHMENTS,
        ...activeModels.map(
          (m) => m.attachment_limits?.max_doc_count || MAX_COMPARE_ATTACHMENTS
        )
      ),
      max_single_mb: Math.max(1, maxSingleMb),
      max_total_mb: Math.max(1, maxTotalMb),
      supported_types: ['image', 'document', 'audio', 'video'],
    }
  }, [modelByName, selectedModels])

  const scrollToBottom = useCallback(() => {
    const el = scrollContainerRef.current
    if (!el) return
    autoScrollingRef.current = true
    el.scrollTop = el.scrollHeight
    lastScrollTopRef.current = el.scrollTop
    if (
      typeof window !== 'undefined' &&
      typeof window.requestAnimationFrame === 'function'
    ) {
      window.requestAnimationFrame(() => {
        autoScrollingRef.current = false
        if (scrollContainerRef.current) {
          lastScrollTopRef.current = scrollContainerRef.current.scrollTop
        }
      })
    } else {
      autoScrollingRef.current = false
    }
  }, [])

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current
    if (!el || autoScrollingRef.current) return
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    if (distance <= AUTO_SCROLL_BOTTOM_THRESHOLD_PX) {
      isPinnedToBottomRef.current = true
    } else if (el.scrollTop < lastScrollTopRef.current - 2) {
      isPinnedToBottomRef.current = false
    }
    lastScrollTopRef.current = el.scrollTop
  }, [])

  const handleWheel = useCallback((event: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollContainerRef.current
    if (!el) return
    if (event.deltaY < 0 && el.scrollHeight > el.clientHeight + 2) {
      isPinnedToBottomRef.current = false
    }
  }, [])

  const latestRound = rounds.at(-1)
  const autoScrollSignal = latestRound
    ? `${latestRound.id}:${latestRound.columns
        .map((c) => `${c.status}:${c.content.length}:${c.reasoning.length}`)
        .join('|')}:${latestRound.summary?.status ?? ''}:${latestRound.summary?.content.length ?? 0}:${latestRound.summary?.reasoning.length ?? 0}`
    : ''

  useLayoutEffect(() => {
    if (rounds.length === 0 || !isPinnedToBottomRef.current) return
    scrollToBottom()
    if (
      typeof window !== 'undefined' &&
      typeof window.requestAnimationFrame === 'function'
    ) {
      const raf = window.requestAnimationFrame(() => {
        if (isPinnedToBottomRef.current) {
          scrollToBottom()
        }
      })
      return () => window.cancelAnimationFrame(raf)
    }
    return undefined
  }, [rounds.length, autoScrollSignal, scrollToBottom])

  useEffect(() => {
    const listEl = listRef.current
    if (!listEl || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (isPinnedToBottomRef.current) {
        scrollToBottom()
      }
    })
    observer.observe(listEl)
    return () => observer.disconnect()
  }, [rounds.length, scrollToBottom])

  const runColumn = useCallback(
    (
      roundId: string,
      colIndex: number,
      modelName: string,
      promptText: string,
      attachmentIds: string[],
      historyMessages?: CompareHistoryMessage[]
    ) => {
      const ctrlKey = `${roundId}:${colIndex}`
      const prevCtrl = controllersRef.current.get(ctrlKey)
      if (prevCtrl) prevCtrl.abort()
      const ctrl = new AbortController()
      controllersRef.current.set(ctrlKey, ctrl)

      const resolvedHistory =
        historyMessages ??
        (() => {
          const allRounds = roundsRef.current
          const targetIdx = allRounds.findIndex((r) => r.id === roundId)
          const prior = targetIdx >= 0 ? allRounds.slice(0, targetIdx) : allRounds
          return buildColumnHistoryMessages(prior, modelName)
        })()

      setRounds((prev) =>
        prev.map((round) =>
          round.id !== roundId
            ? round
            : {
                ...round,
                columns: round.columns.map((col) =>
                  col.columnIndex === colIndex
                    ? {
                        ...col,
                        runId: null,
                        status: 'streaming',
                        reasoning: '',
                        content: '',
                        error: '',
                        promptTokens: 0,
                        completionTokens: 0,
                        reasoningTokens: 0,
                        cacheReadTokens: 0,
                        cacheCreationTokens: 0,
                        relayProtocol: '',
                        totalTokens: 0,
                        quotaCost: 0,
                        latencyMs: 0,
                        channelName: '',
                        artifacts: [],
                        toolEvents: [],
                        budgetWrapup: false,
                      }
                    : col
                ),
              }
        )
      )

      void streamCompareColumn(
        {
          model_name: modelName,
          column_index: colIndex,
          prompt: promptText,
          ...(resolvedHistory.length > 0 ? { messages: resolvedHistory } : {}),
          use_advanced_settings: true,
          attachment_ids: attachmentIds.length > 0 ? attachmentIds : undefined,
        },
        (ev) => {
          const d = ev.data
          setRounds((prev) =>
            prev.map((round) => {
              if (round.id !== roundId) return round
              return {
                ...round,
                columns: round.columns.map((col) => {
                  if (col.columnIndex !== colIndex) return col
                  if (ev.event === 'column_started') {
                    return {
                      ...col,
                      runId:
                        typeof d.run_id === 'string' ? d.run_id : col.runId,
                    }
                  }
                  if (ev.event === 'reasoning_delta') {
                    return {
                      ...col,
                      reasoning:
                        col.reasoning +
                        (typeof d.delta === 'string' ? d.delta : ''),
                    }
                  }
                  if (ev.event === 'content_delta') {
                    return {
                      ...col,
                      content:
                        col.content +
                        (typeof d.delta === 'string' ? d.delta : ''),
                    }
                  }
                  if (ev.event === 'artifact' && d.artifact) {
                    return {
                      ...col,
                      artifacts: [...(col.artifacts ?? []), d.artifact],
                    }
                  }
                  if (ev.event === 'tool_result') {
                    return {
                      ...col,
                      toolEvents: [
                        ...(col.toolEvents ?? []),
                        {
                          id: d.tool_id,
                          name: d.name,
                          summary: d.summary,
                          display_args: d.display_args,
                          item_count: d.item_count,
                          sources: d.sources,
                          error: d.error,
                        },
                      ],
                    }
                  }
                  if (ev.event === 'budget_wrapup') {
                    return { ...col, budgetWrapup: true }
                  }
                  if (ev.event === 'usage') {
                    return {
                      ...col,
                      promptTokens: Number(
                        d.prompt_tokens ?? col.promptTokens
                      ),
                      completionTokens: Number(
                        d.completion_tokens ?? col.completionTokens
                      ),
                      reasoningTokens: Number(
                        d.reasoning_tokens ?? col.reasoningTokens
                      ),
                      cacheReadTokens: Number(
                        d.cache_read_tokens ?? col.cacheReadTokens ?? 0
                      ),
                      cacheCreationTokens: Number(
                        d.cache_creation_tokens ?? col.cacheCreationTokens ?? 0
                      ),
                      relayProtocol:
                        typeof d.relay_protocol === 'string'
                          ? d.relay_protocol
                          : col.relayProtocol,
                      totalTokens: Number(d.total_tokens ?? col.totalTokens),
                      quotaCost: Number(d.quota_cost ?? col.quotaCost),
                      latencyMs: Number(d.latency_ms ?? col.latencyMs),
                      channelName:
                        typeof d.channel_name === 'string'
                          ? d.channel_name
                          : col.channelName,
                    }
                  }
                  if (ev.event === 'done') {
                    return {
                      ...col,
                      status: 'complete',
                      promptTokens: Number(
                        d.prompt_tokens ?? col.promptTokens
                      ),
                      completionTokens: Number(
                        d.completion_tokens ?? col.completionTokens
                      ),
                      reasoningTokens: Number(
                        d.reasoning_tokens ?? col.reasoningTokens
                      ),
                      totalTokens: Number(d.total_tokens ?? col.totalTokens),
                      quotaCost: Number(d.quota_cost ?? col.quotaCost),
                      latencyMs: Number(d.latency_ms ?? col.latencyMs),
                      channelName:
                        typeof d.channel_name === 'string' && d.channel_name
                          ? d.channel_name
                          : col.channelName,
                      artifacts: Array.isArray(d.artifacts)
                        ? d.artifacts
                        : col.artifacts,
                      toolEvents: Array.isArray(d.tool_events)
                        ? d.tool_events
                        : col.toolEvents,
                    }
                  }
                  if (ev.event === 'interrupted') {
                    return {
                      ...col,
                      status: 'interrupted',
                      reasoningTokens: Number(
                        d.reasoning_tokens ?? col.reasoningTokens
                      ),
                      latencyMs: Number(d.latency_ms ?? col.latencyMs),
                      channelName:
                        typeof d.channel_name === 'string' && d.channel_name
                          ? d.channel_name
                          : col.channelName,
                    }
                  }
                  if (ev.event === 'error') {
                    return {
                      ...col,
                      status: 'error',
                      latencyMs: Number(d.latency_ms ?? col.latencyMs),
                      error:
                        typeof d.error === 'string'
                          ? d.error
                          : 'Request failed',
                    }
                  }
                  return col
                }),
              }
            })
          )
        },
        ctrl.signal
      )
        .catch((err: unknown) => {
          if (ctrl.signal.aborted) {
            setRounds((prev) =>
              prev.map((round) =>
                round.id !== roundId
                  ? round
                  : {
                      ...round,
                      columns: round.columns.map((col) =>
                        col.columnIndex === colIndex &&
                        col.status === 'streaming'
                          ? { ...col, status: 'interrupted' }
                          : col
                      ),
                    }
              )
            )
            return
          }
          const message = err instanceof Error ? err.message : String(err)
          setRounds((prev) =>
            prev.map((round) =>
              round.id !== roundId
                ? round
                : {
                    ...round,
                    columns: round.columns.map((col) =>
                      col.columnIndex === colIndex
                        ? { ...col, status: 'error', error: message }
                        : col
                    ),
                  }
            )
          )
        })
        .finally(() => {
          if (controllersRef.current.get(ctrlKey) === ctrl) {
            controllersRef.current.delete(ctrlKey)
          }
        })
    },
    []
  )

  const runSummarySynthesis = useCallback(
    (round: CompareRound) => {
      if (!round.summaryModel) return
      const successfulCols = round.columns.filter((c) => c.content.trim())
      if (successfulCols.length === 0) {
        setRounds((prev) =>
          prev.map((r) =>
            r.id !== round.id || !r.summary
              ? r
              : {
                  ...r,
                  summary: {
                    ...r.summary,
                    status: 'error',
                    error: t('workspace.compare.summaryFailed'),
                  },
                }
          )
        )
        return
      }

      const ctrlKey = `${round.id}:summary`
      const prevCtrl = controllersRef.current.get(ctrlKey)
      if (prevCtrl) prevCtrl.abort()
      const ctrl = new AbortController()
      controllersRef.current.set(ctrlKey, ctrl)

      const summaryModelObj = modelByName.get(round.summaryModel)
      const displayName = summaryModelObj?.display_name ?? round.summaryModel

      setRounds((prev) =>
        prev.map((r) =>
          r.id !== round.id
            ? r
            : {
                ...r,
                summary: {
                  modelName: round.summaryModel,
                  displayName,
                  runId: null,
                  status: 'streaming',
                  reasoning: '',
                  content: '',
                  error: '',
                  promptTokens: 0,
                  completionTokens: 0,
                  reasoningTokens: 0,
                  cacheReadTokens: 0,
                  cacheCreationTokens: 0,
                  totalTokens: 0,
                  quotaCost: 0,
                  latencyMs: 0,
                  channelName: '',
                  artifacts: [],
                  toolEvents: [],
                  budgetWrapup: false,
                },
              }
        )
      )

      const synthesisSystemPrompt = t('workspace.compare.summarySystemPrompt')
      const answersBlock = successfulCols
        .map(
          (col, idx) =>
            `### ${idx + 1}. ${col.displayName}\n${col.content.trim()}`
        )
        .join('\n\n')
      const synthesisUserPrompt = `${t('workspace.compare.summaryPromptQuestionHeader')}\n${round.prompt}\n\n${t('workspace.compare.summaryPromptAnswersHeader')}\n${answersBlock}`

      void streamCompareColumn(
        {
          model_name: round.summaryModel,
          column_index: -1,
          prompt: synthesisUserPrompt,
          system_prompt: synthesisSystemPrompt,
          use_advanced_settings: true,
        },
        (ev) => {
          const d = ev.data
          setRounds((prev) =>
            prev.map((r) => {
              if (r.id !== round.id || !r.summary) return r
              const s = r.summary
              if (ev.event === 'column_started') {
                return {
                  ...r,
                  summary: {
                    ...s,
                    runId: typeof d.run_id === 'string' ? d.run_id : s.runId,
                  },
                }
              }
              if (ev.event === 'reasoning_delta') {
                return {
                  ...r,
                  summary: {
                    ...s,
                    reasoning:
                      s.reasoning +
                      (typeof d.delta === 'string' ? d.delta : ''),
                  },
                }
              }
              if (ev.event === 'content_delta') {
                return {
                  ...r,
                  summary: {
                    ...s,
                    content:
                      s.content + (typeof d.delta === 'string' ? d.delta : ''),
                  },
                }
              }
              if (ev.event === 'artifact' && d.artifact) {
                return {
                  ...r,
                  summary: {
                    ...s,
                    artifacts: [...(s.artifacts ?? []), d.artifact],
                  },
                }
              }
              if (ev.event === 'tool_result') {
                return {
                  ...r,
                  summary: {
                    ...s,
                    toolEvents: [
                      ...(s.toolEvents ?? []),
                      {
                        id: d.tool_id,
                        name: d.name,
                        summary: d.summary,
                        display_args: d.display_args,
                        item_count: d.item_count,
                        sources: d.sources,
                        error: d.error,
                      },
                    ],
                  },
                }
              }
              if (ev.event === 'budget_wrapup') {
                return {
                  ...r,
                  summary: { ...s, budgetWrapup: true },
                }
              }
              if (ev.event === 'usage') {
                return {
                  ...r,
                  summary: {
                    ...s,
                    promptTokens: Number(d.prompt_tokens ?? s.promptTokens),
                    completionTokens: Number(
                      d.completion_tokens ?? s.completionTokens
                    ),
                    reasoningTokens: Number(
                      d.reasoning_tokens ?? s.reasoningTokens
                    ),
                    cacheReadTokens: Number(
                      d.cache_read_tokens ?? s.cacheReadTokens ?? 0
                    ),
                    cacheCreationTokens: Number(
                      d.cache_creation_tokens ?? s.cacheCreationTokens ?? 0
                    ),
                    totalTokens: Number(d.total_tokens ?? s.totalTokens),
                    quotaCost: Number(d.quota_cost ?? s.quotaCost),
                    latencyMs: Number(d.latency_ms ?? s.latencyMs),
                    channelName:
                      typeof d.channel_name === 'string'
                        ? d.channel_name
                        : s.channelName,
                  },
                }
              }
              if (ev.event === 'done') {
                return {
                  ...r,
                  summary: {
                    ...s,
                    status: 'complete',
                    promptTokens: Number(d.prompt_tokens ?? s.promptTokens),
                    completionTokens: Number(
                      d.completion_tokens ?? s.completionTokens
                    ),
                    reasoningTokens: Number(
                      d.reasoning_tokens ?? s.reasoningTokens
                    ),
                    totalTokens: Number(d.total_tokens ?? s.totalTokens),
                    quotaCost: Number(d.quota_cost ?? s.quotaCost),
                    latencyMs: Number(d.latency_ms ?? s.latencyMs),
                    channelName:
                      typeof d.channel_name === 'string' && d.channel_name
                        ? d.channel_name
                        : s.channelName,
                    artifacts: Array.isArray(d.artifacts)
                      ? d.artifacts
                      : s.artifacts,
                    toolEvents: Array.isArray(d.tool_events)
                      ? d.tool_events
                      : s.toolEvents,
                  },
                }
              }
              if (ev.event === 'interrupted') {
                return {
                  ...r,
                  summary: {
                    ...s,
                    status: 'interrupted',
                    reasoningTokens: Number(
                      d.reasoning_tokens ?? s.reasoningTokens
                    ),
                    latencyMs: Number(d.latency_ms ?? s.latencyMs),
                  },
                }
              }
              if (ev.event === 'error') {
                return {
                  ...r,
                  summary: {
                    ...s,
                    status: 'error',
                    latencyMs: Number(d.latency_ms ?? s.latencyMs),
                    error:
                      typeof d.error === 'string'
                        ? d.error
                        : t('workspace.compare.summaryFailed'),
                  },
                }
              }
              return r
            })
          )
        },
        ctrl.signal
      )
        .catch((err: unknown) => {
          if (ctrl.signal.aborted) {
            setRounds((prev) =>
              prev.map((r) =>
                r.id !== round.id || !r.summary
                  ? r
                  : {
                      ...r,
                      summary:
                        r.summary.status === 'streaming'
                          ? { ...r.summary, status: 'interrupted' }
                          : r.summary,
                    }
              )
            )
            return
          }
          const message = err instanceof Error ? err.message : String(err)
          setRounds((prev) =>
            prev.map((r) =>
              r.id !== round.id || !r.summary
                ? r
                : {
                    ...r,
                    summary: { ...r.summary, status: 'error', error: message },
                  }
            )
          )
        })
        .finally(() => {
          if (controllersRef.current.get(ctrlKey) === ctrl) {
            controllersRef.current.delete(ctrlKey)
          }
        })
    },
    [modelByName, t]
  )

  // Auto-trigger optional summary model once all answer columns in a round finish
  useEffect(() => {
    for (const round of rounds) {
      if (
        !round.summaryModel ||
        !round.summary ||
        round.summary.status !== 'waiting'
      ) {
        continue
      }
      if (summaryTriggeredRef.current.has(round.id)) continue
      const allDone =
        round.columns.length > 0 &&
        round.columns.every(
          (col) => col.status !== 'streaming' && col.status !== 'idle'
        )
      if (allDone) {
        summaryTriggeredRef.current.add(round.id)
        runSummarySynthesis(round)
      }
    }
  }, [rounds, runSummarySynthesis])

  const handleStopColumn = (roundId: string, col: CompareColumnState) => {
    const ctrlKey = `${roundId}:${col.columnIndex}`
    const ctrl = controllersRef.current.get(ctrlKey)
    if (ctrl) {
      ctrl.abort()
      controllersRef.current.delete(ctrlKey)
    }
    if (col.runId) {
      void stopWorkspaceCompareRun(col.runId).catch(() => {
        // best effort
      })
    }
    setRounds((prev) =>
      prev.map((r) =>
        r.id !== roundId
          ? r
          : {
              ...r,
              columns: r.columns.map((item) =>
                item.columnIndex === col.columnIndex
                  ? { ...item, status: 'interrupted' }
                  : item
              ),
            }
      )
    )
  }

  const handleStopSummary = (roundId: string, summary: CompareSummaryState) => {
    const ctrlKey = `${roundId}:summary`
    const ctrl = controllersRef.current.get(ctrlKey)
    if (ctrl) {
      ctrl.abort()
      controllersRef.current.delete(ctrlKey)
    }
    if (summary.runId) {
      void stopWorkspaceCompareRun(summary.runId).catch(() => {
        // best effort
      })
    }
    setRounds((prev) =>
      prev.map((r) =>
        r.id !== roundId || !r.summary
          ? r
          : { ...r, summary: { ...r.summary, status: 'interrupted' } }
      )
    )
  }

  const handleStopAll = useCallback(() => {
    const activeRunIds: string[] = []
    for (const round of roundsRef.current) {
      for (const col of round.columns) {
        if (col.status === 'streaming' && col.runId) {
          activeRunIds.push(col.runId)
        }
      }
      if (round.summary?.status === 'streaming' && round.summary.runId) {
        activeRunIds.push(round.summary.runId)
      }
    }
    abortAllRuns()
    for (const runId of activeRunIds) {
      void stopWorkspaceCompareRun(runId).catch(() => {
        // best effort
      })
    }
    setRounds((prev) =>
      prev.map((round) => ({
        ...round,
        columns: round.columns.map((col) =>
          col.status === 'streaming' ? { ...col, status: 'interrupted' } : col
        ),
        summary: round.summary
          ? {
              ...round.summary,
              status:
                round.summary.status === 'streaming' ||
                round.summary.status === 'waiting'
                  ? 'interrupted'
                  : round.summary.status,
            }
          : null,
      }))
    )
  }, [abortAllRuns])

  const handleRequestClose = () => {
    if (isAnyStreaming) {
      setLeaveConfirmOpen(true)
      return
    }
    props.onOpenChange(false)
  }

  const handleDeleteRound = (roundId: string) => {
    for (const [key, ctrl] of controllersRef.current.entries()) {
      if (key.startsWith(`${roundId}:`)) {
        ctrl.abort()
        controllersRef.current.delete(key)
      }
    }
    summaryTriggeredRef.current.delete(roundId)
    setRounds((prev) => {
      const next = prev.filter((r) => r.id !== roundId)
      if (next.length === 0) {
        clearSavedCompareSession()
        setSavedSession(null)
      }
      return next
    })
  }

  const handleNewCompare = () => {
    handleStopAll()
    summaryTriggeredRef.current.clear()
    clearSavedCompareSession()
    setSavedSession(null)
    setRounds([])
    setPrompt('')
    setAttachments([])
  }

  const handleExportCompareMarkdown = () => {
    if (rounds.length === 0) return
    const md = buildCompareSessionMarkdown(rounds)
    const stamp = new Date().toISOString().slice(0, 19).replaceAll(/[:T]/g, '-')
    triggerTextDownload(
      `compare-session-${stamp}.md`,
      'text/markdown;charset=utf-8',
      md
    )
    toast.success(t('workspace.history.exportedToast'))
  }

  const handleRestoreSavedSession = () => {
    if (!savedSession || savedSession.rounds.length === 0) return
    const validSelected = savedSession.selectedModels.filter((id) =>
      modelByName.has(id)
    )
    if (validSelected.length >= 2) {
      setCustomSelectedModels(validSelected)
    }
    if (
      savedSession.summaryModel &&
      modelByName.has(savedSession.summaryModel)
    ) {
      setSummaryModel(savedSession.summaryModel)
    }
    setRounds(savedSession.rounds)
  }

  const handleUploadFiles = async (files: File[]) => {
    if (files.length === 0) return
    const runningAttachments = [...attachments]
    const acceptedFiles: File[] = []
    let firstError: string | null = null

    for (const file of files) {
      const kind = inferAssetKindFromFile(file)
      const err = validateAttachmentAddition(
        { kind, size_bytes: file.size },
        runningAttachments,
        effectiveCompareLimits,
        t,
        locale
      )
      if (err) {
        if (!firstError) firstError = err
        continue
      }
      acceptedFiles.push(file)
      runningAttachments.push({
        asset_id: `pending_cmp_${acceptedFiles.length}`,
        kind,
        name: file.name,
        mime_type: file.type,
        size_bytes: file.size,
        url: '',
      })
    }

    if (firstError) {
      toast.error(firstError)
    }
    if (acceptedFiles.length === 0) return

    setUploadingFile(true)
    try {
      for (const file of acceptedFiles) {
        const uploaded = await uploadWorkspaceAsset(file)
        const ref = assetToAttachmentRef(uploaded)
        setAttachments((prev) =>
          prev.some((a) => a.asset_id === ref.asset_id) ? prev : [...prev, ref]
        )
      }
    } catch (err) {
      handleServerError(err)
    } finally {
      setUploadingFile(false)
    }
  }

  const handleStartCompare = () => {
    const trimmed = prompt.trim()
    if (!trimmed) {
      toast.warning(t('workspace.compare.emptyPromptWarning'))
      return
    }
    if (isAnyStreaming) {
      toast.info(t('workspace.compare.waitForComplete'))
      return
    }
    if (
      selectedModels.length < 2 ||
      selectedModels.length > MAX_COMPARE_MODELS
    ) {
      toast.warning(t('workspace.compare.selectRangeWarning'))
      setConfigOpen(true)
      return
    }

    const nextCols = selectedModels
      .map((name, idx) => {
        const m = modelByName.get(name)
        return m ? createInitialColumn(idx, m) : null
      })
      .filter((c): c is CompareColumnState => c !== null)

    if (nextCols.length < 2) {
      toast.warning(t('workspace.compare.selectRangeWarning'))
      setConfigOpen(true)
      return
    }

    const roundId = generateRoundId()
    const currentAttachments = [...attachments]
    const attachmentIds = currentAttachments.map((a) => a.asset_id)
    const activeSummaryObj = summaryModel
      ? modelByName.get(summaryModel)
      : undefined

    const newRound: CompareRound = {
      id: roundId,
      prompt: trimmed,
      attachments: currentAttachments,
      columns: nextCols,
      summaryModel,
      summary: summaryModel
        ? {
            modelName: summaryModel,
            displayName: activeSummaryObj?.display_name ?? summaryModel,
            runId: null,
            status: 'waiting',
            reasoning: '',
            content: '',
            error: '',
            promptTokens: 0,
            completionTokens: 0,
            reasoningTokens: 0,
            cacheReadTokens: 0,
            cacheCreationTokens: 0,
            totalTokens: 0,
            quotaCost: 0,
            latencyMs: 0,
            channelName: '',
            artifacts: [],
            toolEvents: [],
            budgetWrapup: false,
          }
        : null,
    }

    const priorRoundsSnapshot = roundsRef.current
    isPinnedToBottomRef.current = true
    setRounds((prev) => [...prev, newRound])
    setPrompt('')
    setAttachments([])

    for (const col of nextCols) {
      const history = buildColumnHistoryMessages(
        priorRoundsSnapshot,
        col.modelName
      )
      runColumn(
        roundId,
        col.columnIndex,
        col.modelName,
        trimmed,
        attachmentIds,
        history
      )
    }
  }

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault()
      handleStartCompare()
    }
  }

  const summaryModelObj = summaryModel
    ? modelByName.get(summaryModel)
    : undefined

  if (!props.open) return null

  return (
    <div
      data-testid='compare-workspace-stage'
      className='chat-duo-wrapper multi-model-family'
      {...PAGE_SCOPE}
    >
      <div className='main-content' {...PAGE_SCOPE}>
        {/* Clean Floating Top Bar */}
        <div className='ws-compare-topbar'>
          <div className='ws-compare-topbar-left'>
            <button
              type='button'
              data-testid='compare-back-btn'
              className='ws-compare-pill-btn'
              onClick={handleRequestClose}
            >
              <ArrowLeft size={14} aria-hidden='true' />
              <span>{t('workspace.compare.backToChat')}</span>
            </button>
            {isAnyStreaming ? (
              <button
                type='button'
                data-testid='compare-stop-all-btn'
                className='ws-compare-pill-btn border-destructive/50 text-destructive'
                onClick={handleStopAll}
              >
                <Square size={12} fill='currentColor' aria-hidden='true' />
                <span>{t('workspace.compare.stopAllBtn')}</span>
              </button>
            ) : null}
            {rounds.length > 0 ? (
              <>
                <button
                  type='button'
                  data-testid='compare-export-md-btn'
                  className='ws-compare-pill-btn'
                  disabled={isAnyStreaming}
                  onClick={handleExportCompareMarkdown}
                >
                  <Download size={13} aria-hidden='true' />
                  <span>{t('workspace.compare.exportMarkdownBtn')}</span>
                </button>
                <button
                  type='button'
                  data-testid='compare-new-session-btn'
                  className='ws-compare-pill-btn is-gold'
                  onClick={handleNewCompare}
                >
                  <Plus size={14} aria-hidden='true' />
                  <span>{t('workspace.compare.newSessionBtn')}</span>
                </button>
              </>
            ) : null}
            {rounds.length === 0 &&
            savedSession &&
            savedSession.rounds.length > 0 ? (
              <button
                type='button'
                data-testid='compare-restore-session-btn'
                className='ws-compare-pill-btn'
                onClick={handleRestoreSavedSession}
              >
                <History size={13} aria-hidden='true' />
                <span>
                  {t('workspace.compare.restoreSessionBtn', {
                    count: formatNumber(savedSession.rounds.length, locale),
                  })}
                </span>
              </button>
            ) : null}
          </div>

          <div
            data-testid='compare-deep-research-notice'
            className='ws-compare-notice-pill'
          >
            <Info size={13} className='shrink-0' aria-hidden='true' />
            <span className='ws-compare-notice-text'>
              {t('workspace.compare.deepResearchDisabledNotice')}
            </span>
            <button
              type='button'
              className='ws-compare-notice-btn'
              onClick={() =>
                dispatchOpenAdvancedSettings({ multiModel: true })
              }
            >
              <Settings2 size={11} aria-hidden='true' />
              <span>{t('workspace.advancedSettings.pillLabel')}</span>
            </button>
          </div>
        </div>

        {/* Center Chat / Welcome Area */}
        <div className='chat-area' {...PAGE_SCOPE}>
          {props.chatModels.length < 2 ? (
            <div
              data-testid='compare-insufficient-models-empty'
              className='flex h-full flex-col items-center justify-center p-8 text-center'
            >
              <AlertCircle
                size={36}
                className='text-muted-foreground mb-3'
                aria-hidden='true'
              />
              <h2 className='text-foreground text-base font-semibold'>
                {t('workspace.compare.insufficientModelsTitle')}
              </h2>
              <p className='text-muted-foreground mt-1.5 max-w-md text-xs'>
                {t('workspace.compare.insufficientModelsDesc')}
              </p>
              <button
                type='button'
                className='ws-compare-pill-btn mt-4'
                onClick={() => props.onOpenChange(false)}
              >
                <ArrowLeft size={13} aria-hidden='true' />
                <span>{t('workspace.compare.backToChat')}</span>
              </button>
            </div>
          ) : null}

          {props.chatModels.length >= 2 && rounds.length === 0 ? (
            <CompareWelcomeHero
              onSelectExample={(text) => {
                setPrompt(text)
                textareaRef.current?.focus()
              }}
            />
          ) : null}

          {props.chatModels.length >= 2 && rounds.length > 0 ? (
            <div
              ref={scrollContainerRef}
              data-testid='compare-scroll-container'
              className='duihua-qu-container'
              onScroll={handleScroll}
              onWheel={handleWheel}
              {...CONV_SCOPE}
            >
              <div
                ref={listRef}
                className='conversation-list'
                {...CONV_SCOPE}
              >
                {rounds.map((round, roundIndex) => {
                  const isLatestRound = roundIndex === rounds.length - 1
                  const roundAttachmentIds = round.attachments.map(
                    (a) => a.asset_id
                  )
                  return (
                    <section
                      key={round.id}
                      className='duihua-item'
                      {...ROUND_SCOPE}
                    >
                      {/* User Prompt Bubble */}
                      <div className='ws-compare-user-row'>
                        <button
                          type='button'
                          className='ka-action-btn mt-1'
                          {...CARD_SCOPE}
                          aria-label={t('workspace.compare.deleteRoundAria')}
                          title={t('workspace.compare.deleteRoundAria')}
                          onClick={() => handleDeleteRound(round.id)}
                        >
                          <Trash2 size={13} aria-hidden='true' />
                        </button>
                        <div className='ws-compare-user-bubble'>
                          {round.attachments.length > 0 ? (
                            <div className='mb-1.5 flex flex-wrap gap-1.5'>
                              {round.attachments.map((att) => (
                                <span
                                  key={att.asset_id}
                                  className='border-border/60 bg-muted/60 text-foreground inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]'
                                >
                                  <Paperclip size={10} aria-hidden='true' />
                                  <span className='max-w-[140px] truncate'>
                                    {att.name}
                                  </span>
                                </span>
                              ))}
                            </div>
                          ) : null}
                          {round.prompt}
                        </div>
                      </div>

                      {/* Side-by-Side Model Answer Cards */}
                      <div
                        data-testid={
                          isLatestRound ? 'compare-columns-grid' : undefined
                        }
                        data-cols={round.columns.length}
                        className='models-answer-row'
                        {...ROUND_SCOPE}
                        style={{
                          gridTemplateColumns: `repeat(${round.columns.length}, minmax(0, 1fr))`,
                        }}
                      >
                        {round.columns.map((col) => {
                          const cardKey = `${round.id}:${col.columnIndex}`
                          const modelItem = modelByName.get(col.modelName)
                          const statusMeta = resolveCardStatusMeta(
                            col.status,
                            t
                          )
                          const isReasoningOpen = Boolean(
                            expandedReasoning[cardKey]
                          )
                          const isCollapsed = Boolean(collapsedCards[cardKey])
                          const isUsageOpen = Boolean(openUsageCard[cardKey])
                          const canFold =
                            col.status !== 'streaming' &&
                            col.content.length > LONG_CONTENT_FOLD_THRESHOLD
                          const quotaStr = props.privacyMode
                            ? '🔒••••'
                            : formatQuotaWithCurrency(col.quotaCost, { locale })
                          const latencyStr = formatCompareLatency(
                            col.latencyMs,
                            locale
                          )
                          const colToolEvents = Array.isArray(col.toolEvents)
                            ? (col.toolEvents as ToolEventMeta[])
                            : []
                          const colDisplayContent = col.content
                            ? stripRenderedArtifactFences(
                                col.content,
                                props.artifactSettings
                              ).cleanedContent
                            : ''
                          const syntheticColMsg = buildSyntheticCompareMessage(
                            `cmp_col_${round.id}_${col.columnIndex}`,
                            col.modelName,
                            col.content,
                            col.artifacts,
                            col.budgetWrapup
                          )

                          return (
                            <article
                              key={`${col.columnIndex}-${col.modelName}`}
                              data-testid={`compare-col-${col.modelName}`}
                              aria-label={col.displayName}
                              className={`moxing-huida-ka transition-colors duration-200 ${statusMeta.cardClass}`}
                              {...CARD_SCOPE}
                            >
                              <header className='ka-header' {...CARD_SCOPE}>
                                <div className='model-info' {...CARD_SCOPE}>
                                  <div className='model-avatar' {...CARD_SCOPE}>
                                    <ModelAvatar
                                      iconUrl={modelItem?.icon_url}
                                      displayName={col.displayName}
                                      modelName={col.modelName}
                                      vendor={modelItem?.vendor}
                                      size='tiny'
                                    />
                                  </div>
                                  <span
                                    className='model-name'
                                    title={col.displayName}
                                    {...CARD_SCOPE}
                                  >
                                    {col.displayName}
                                  </span>
                                  {!isAnyStreaming ? (
                                    <button
                                      type='button'
                                      className='ka-action-btn'
                                      {...CARD_SCOPE}
                                      aria-label={t(
                                        'workspace.compare.configTitle'
                                      )}
                                      title={t('workspace.compare.configTitle')}
                                      onClick={() => setConfigOpen(true)}
                                    >
                                      <SlidersHorizontal
                                        size={11}
                                        aria-hidden='true'
                                      />
                                    </button>
                                  ) : null}
                                  {modelItem &&
                                  modelItem.selectable_channel_count > 1 ? (
                                    <SmartRoutingPicker model={modelItem} />
                                  ) : null}
                                </div>

                                <div className='header-right' {...CARD_SCOPE}>
                                  {col.totalTokens > 0 ||
                                  col.quotaCost > 0 ||
                                  col.latencyMs > 0 ? (
                                    <button
                                      type='button'
                                      data-testid={`compare-col-usage-toggle-${col.modelName}`}
                                      aria-expanded={isUsageOpen}
                                      className={`meta-usage ${isUsageOpen ? 'is-open' : ''}`}
                                      title={latencyStr || undefined}
                                      onClick={() =>
                                        setOpenUsageCard((prev) => ({
                                          ...prev,
                                          [cardKey]: !prev[cardKey],
                                        }))
                                      }
                                      {...CARD_SCOPE}
                                    >
                                      {col.totalTokens > 0 ? (
                                        <span
                                          className='meta-tokens'
                                          {...CARD_SCOPE}
                                        >
                                          {t('workspace.compare.tokenCount', {
                                            count: formatNumber(
                                              col.totalTokens,
                                              locale
                                            ),
                                          })}
                                        </span>
                                      ) : null}
                                      {latencyStr ? (
                                        <span
                                          data-testid={`compare-col-latency-${col.modelName}`}
                                          className='meta-latency opacity-80'
                                          {...CARD_SCOPE}
                                        >
                                          {latencyStr}
                                        </span>
                                      ) : null}
                                      {col.quotaCost > 0 ? (
                                        <span
                                          className='meta-cost'
                                          {...CARD_SCOPE}
                                        >
                                          {quotaStr}
                                        </span>
                                      ) : null}
                                    </button>
                                  ) : null}

                                  <div
                                    role='status'
                                    className={`status-badge ${statusMeta.badgeClass}`}
                                    {...CARD_SCOPE}
                                  >
                                    <span {...CARD_SCOPE}>
                                      {statusMeta.label}
                                    </span>
                                  </div>

                                  {col.status === 'streaming' ? (
                                    <button
                                      type='button'
                                      className='ka-action-btn is-stop'
                                      {...CARD_SCOPE}
                                      aria-label={t(
                                        'workspace.compare.stopColAria',
                                        { model: col.displayName }
                                      )}
                                      title={t(
                                        'workspace.compare.stopColAria',
                                        { model: col.displayName }
                                      )}
                                      onClick={() =>
                                        handleStopColumn(round.id, col)
                                      }
                                    >
                                      <Square
                                        size={11}
                                        fill='currentColor'
                                        aria-hidden='true'
                                      />
                                    </button>
                                  ) : (
                                    <button
                                      type='button'
                                      className='ka-action-btn'
                                      {...CARD_SCOPE}
                                      aria-label={t(
                                        'workspace.compare.retryColAria',
                                        { model: col.displayName }
                                      )}
                                      title={t(
                                        'workspace.compare.retryColAria',
                                        { model: col.displayName }
                                      )}
                                      onClick={() =>
                                        runColumn(
                                          round.id,
                                          col.columnIndex,
                                          col.modelName,
                                          round.prompt,
                                          roundAttachmentIds
                                        )
                                      }
                                    >
                                      <RotateCcw
                                        size={12}
                                        aria-hidden='true'
                                      />
                                    </button>
                                  )}

                                  {col.content ? (
                                    <CopyButton
                                      value={col.content}
                                      size='icon'
                                      variant='ghost'
                                      className='size-[26px]'
                                      iconClassName='size-3'
                                      aria-label={t(
                                        'workspace.chat.actionCopy'
                                      )}
                                    />
                                  ) : null}
                                </div>
                              </header>

                              {isUsageOpen &&
                              (col.totalTokens > 0 ||
                                col.quotaCost > 0 ||
                                col.latencyMs > 0) ? (
                                <div
                                  data-testid={`compare-col-usage-details-${col.modelName}`}
                                  className='border-border/50 bg-muted/25 flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-1.5 text-[11px]'
                                >
                                  <span>
                                    {t('workspace.chat.usagePromptTokens')}:{' '}
                                    <strong>
                                      {formatNumber(col.promptTokens, locale)}
                                    </strong>
                                  </span>
                                  <span>
                                    {t('workspace.chat.usageCompletionTokens')}:{' '}
                                    <strong>
                                      {formatNumber(
                                        col.completionTokens,
                                        locale
                                      )}
                                    </strong>
                                  </span>
                                  {col.reasoningTokens > 0 ? (
                                    <span>
                                      {t('workspace.chat.usageReasoningTokens')}
                                      :{' '}
                                      <strong>
                                        {formatNumber(
                                          col.reasoningTokens,
                                          locale
                                        )}
                                      </strong>
                                    </span>
                                  ) : null}
                                  {(col.cacheReadTokens ?? 0) > 0 ? (
                                    <span>
                                      {t('workspace.chat.usageCacheReadTokens')}
                                      :{' '}
                                      <strong>
                                        {formatNumber(
                                          col.cacheReadTokens ?? 0,
                                          locale
                                        )}
                                      </strong>
                                    </span>
                                  ) : null}
                                  {(col.cacheCreationTokens ?? 0) > 0 ? (
                                    <span>
                                      {t(
                                        'workspace.chat.usageCacheCreationTokens'
                                      )}
                                      :{' '}
                                      <strong>
                                        {formatNumber(
                                          col.cacheCreationTokens ?? 0,
                                          locale
                                        )}
                                      </strong>
                                    </span>
                                  ) : null}
                                  {latencyStr ? (
                                    <span>
                                      {t('workspace.chat.usageLatency')}:{' '}
                                      <strong>{latencyStr}</strong>
                                    </span>
                                  ) : null}
                                  {col.channelName ? (
                                    <span>
                                      {t('workspace.chat.usageChannel')}:{' '}
                                      <strong>{col.channelName}</strong>
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}

                              <div
                                className={`ka-content ${isCollapsed ? 'collapsed' : ''}`}
                                {...CARD_SCOPE}
                              >
                                {col.reasoning ? (
                                  <>
                                    <button
                                      type='button'
                                      className='think-toggle'
                                      aria-expanded={isReasoningOpen}
                                      onClick={() =>
                                        setExpandedReasoning((prev) => ({
                                          ...prev,
                                          [cardKey]: !isReasoningOpen,
                                        }))
                                      }
                                      {...CARD_SCOPE}
                                    >
                                      <Brain
                                        size={13}
                                        className='think-icon'
                                        aria-hidden='true'
                                        {...CARD_SCOPE}
                                      />
                                      <span
                                        className='think-label'
                                        {...CARD_SCOPE}
                                      >
                                        {col.status === 'streaming' &&
                                        !col.content
                                          ? t('workspace.compare.thinkingNow')
                                          : t('workspace.compare.thinkingDone')}
                                      </span>
                                      <ChevronDown
                                        size={12}
                                        className={`think-arrow ${isReasoningOpen ? 'expanded' : ''}`}
                                        aria-hidden='true'
                                        {...CARD_SCOPE}
                                      />
                                    </button>
                                    {isReasoningOpen ? (
                                      <div
                                        className='think-content transition-all duration-200'
                                        {...CARD_SCOPE}
                                      >
                                        <div
                                          className='think-inner'
                                          {...CARD_SCOPE}
                                        >
                                          {col.reasoning}
                                        </div>
                                      </div>
                                    ) : null}
                                  </>
                                ) : null}

                                {colToolEvents.length > 0 ? (
                                  <ChatToolCalls
                                    toolEvents={colToolEvents}
                                    artifacts={col.artifacts}
                                  />
                                ) : null}

                                {colDisplayContent ? (
                                  <div
                                    className='answer-content prose prose-sm dark:prose-invert max-w-none'
                                    {...CARD_SCOPE}
                                  >
                                    <Response
                                      final={col.status !== 'streaming'}
                                      animate={false}
                                    >
                                      {colDisplayContent}
                                    </Response>
                                  </div>
                                ) : null}

                                <div className='mt-2'>
                                  <MessageArtifactRenderer
                                    message={syntheticColMsg}
                                    isStreaming={col.status === 'streaming'}
                                    artifactSettings={props.artifactSettings}
                                  />
                                </div>

                                {!col.content &&
                                !col.error &&
                                col.status === 'streaming' ? (
                                  <div
                                    className='waiting-state'
                                    {...CARD_SCOPE}
                                  >
                                    <span>
                                      {t('workspace.compare.thinkingLabel')}
                                    </span>
                                    <span
                                      className='wave-dots'
                                      aria-hidden='true'
                                      {...CARD_SCOPE}
                                    >
                                      <span className='dot' {...CARD_SCOPE}>
                                        .
                                      </span>
                                      <span className='dot' {...CARD_SCOPE}>
                                        .
                                      </span>
                                      <span className='dot' {...CARD_SCOPE}>
                                        .
                                      </span>
                                    </span>
                                  </div>
                                ) : null}

                                {col.error ? (
                                  <div
                                    role='alert'
                                    className='error-state'
                                    {...CARD_SCOPE}
                                  >
                                    <AlertCircle
                                      size={15}
                                      aria-hidden='true'
                                    />
                                    <span>{col.error}</span>
                                  </div>
                                ) : null}
                              </div>

                              {canFold ? (
                                <button
                                  type='button'
                                  className='expand-btn'
                                  onClick={() =>
                                    setCollapsedCards((prev) => ({
                                      ...prev,
                                      [cardKey]: !isCollapsed,
                                    }))
                                  }
                                  {...CARD_SCOPE}
                                >
                                  <span>
                                    {isCollapsed
                                      ? t('workspace.common.expand')
                                      : t('workspace.common.collapse')}
                                  </span>
                                  <ChevronDown
                                    size={13}
                                    className={isCollapsed ? '' : 'rotated'}
                                    aria-hidden='true'
                                    {...CARD_SCOPE}
                                  />
                                </button>
                              ) : null}
                            </article>
                          )
                        })}
                      </div>

                      {/* Optional Comprehensive Summary Section */}
                      {round.summary ? (
                        <section
                          data-testid='compare-summary-section'
                          className='zongjie-qu'
                          aria-label={t('workspace.compare.summaryTitle')}
                          {...SUMMARY_SCOPE}
                        >
                          <div className='zongjie-header' {...SUMMARY_SCOPE}>
                            <div className='header-left' {...SUMMARY_SCOPE}>
                              <span className='header-icon' {...SUMMARY_SCOPE}>
                                ✨
                              </span>
                              <span className='header-title' {...SUMMARY_SCOPE}>
                                {t('workspace.compare.summaryTitle')}
                              </span>
                            </div>
                          </div>

                          {round.summary.status === 'waiting' ? (
                            <div className='waiting-state' {...SUMMARY_SCOPE}>
                              <span
                                className='waiting-spinner'
                                aria-hidden='true'
                                {...SUMMARY_SCOPE}
                              />
                              <span>
                                {t('workspace.compare.waitingForModels')}
                              </span>
                            </div>
                          ) : (
                            <div
                              className='zongjie-content'
                              {...SUMMARY_SCOPE}
                            >
                              {(() => {
                                const sum = round.summary
                                const sumKey = `${round.id}:summary`
                                const sumModelItem = modelByName.get(
                                  sum.modelName
                                )
                                const sumStatusMeta = resolveCardStatusMeta(
                                  sum.status,
                                  t
                                )
                                const isSumReasonOpen = Boolean(
                                  expandedReasoning[sumKey]
                                )
                                const isSumUsageOpen = Boolean(
                                  openUsageCard[sumKey]
                                )
                                const sumQuotaStr = props.privacyMode
                                  ? '🔒••••'
                                  : formatQuotaWithCurrency(sum.quotaCost, {
                                      locale,
                                    })
                                const sumLatencyStr = formatCompareLatency(
                                  sum.latencyMs,
                                  locale
                                )
                                const sumToolEvents = Array.isArray(
                                  sum.toolEvents
                                )
                                  ? (sum.toolEvents as ToolEventMeta[])
                                  : []
                                const sumDisplayContent = sum.content
                                  ? stripRenderedArtifactFences(
                                      sum.content,
                                      props.artifactSettings
                                    ).cleanedContent
                                  : ''
                                const syntheticSumMsg =
                                  buildSyntheticCompareMessage(
                                    `cmp_sum_${round.id}`,
                                    sum.modelName,
                                    sum.content,
                                    sum.artifacts,
                                    sum.budgetWrapup
                                  )
                                return (
                                  <article
                                    className={`moxing-huida-ka is-summary-card transition-colors duration-200 ${sumStatusMeta.cardClass}`}
                                    {...CARD_SCOPE}
                                  >
                                    <header
                                      className='ka-header'
                                      {...CARD_SCOPE}
                                    >
                                      <div
                                        className='model-info'
                                        {...CARD_SCOPE}
                                      >
                                        <div
                                          className='model-avatar'
                                          {...CARD_SCOPE}
                                        >
                                          <ModelAvatar
                                            iconUrl={sumModelItem?.icon_url}
                                            displayName={sum.displayName}
                                            modelName={sum.modelName}
                                            vendor={sumModelItem?.vendor}
                                            size='tiny'
                                          />
                                        </div>
                                        <span
                                          className='model-name'
                                          title={sum.displayName}
                                          {...CARD_SCOPE}
                                        >
                                          {sum.displayName}
                                        </span>
                                      </div>

                                      <div
                                        className='header-right'
                                        {...CARD_SCOPE}
                                      >
                                        {sum.totalTokens > 0 ||
                                        sum.quotaCost > 0 ||
                                        sum.latencyMs > 0 ? (
                                          <button
                                            type='button'
                                            data-testid='compare-summary-usage-toggle'
                                            aria-expanded={isSumUsageOpen}
                                            className={`meta-usage ${isSumUsageOpen ? 'is-open' : ''}`}
                                            title={sumLatencyStr || undefined}
                                            onClick={() =>
                                              setOpenUsageCard((prev) => ({
                                                ...prev,
                                                [sumKey]: !prev[sumKey],
                                              }))
                                            }
                                            {...CARD_SCOPE}
                                          >
                                            {sum.totalTokens > 0 ? (
                                              <span
                                                className='meta-tokens'
                                                {...CARD_SCOPE}
                                              >
                                                {t(
                                                  'workspace.compare.tokenCount',
                                                  {
                                                    count: formatNumber(
                                                      sum.totalTokens,
                                                      locale
                                                    ),
                                                  }
                                                )}
                                              </span>
                                            ) : null}
                                            {sumLatencyStr ? (
                                              <span
                                                className='meta-latency opacity-80'
                                                {...CARD_SCOPE}
                                              >
                                                {sumLatencyStr}
                                              </span>
                                            ) : null}
                                            {sum.quotaCost > 0 ? (
                                              <span
                                                className='meta-cost'
                                                {...CARD_SCOPE}
                                              >
                                                {sumQuotaStr}
                                              </span>
                                            ) : null}
                                          </button>
                                        ) : null}

                                        <div
                                          role='status'
                                          className={`status-badge ${sumStatusMeta.badgeClass}`}
                                          {...CARD_SCOPE}
                                        >
                                          <span>{sumStatusMeta.label}</span>
                                        </div>

                                        {sum.status === 'streaming' ? (
                                          <button
                                            type='button'
                                            className='ka-action-btn is-stop'
                                            {...CARD_SCOPE}
                                            aria-label={t(
                                              'workspace.compare.stopColAria',
                                              { model: sum.displayName }
                                            )}
                                            onClick={() =>
                                              handleStopSummary(round.id, sum)
                                            }
                                          >
                                            <Square
                                              size={11}
                                              fill='currentColor'
                                              aria-hidden='true'
                                            />
                                          </button>
                                        ) : null}

                                        {sum.content ? (
                                          <CopyButton
                                            value={sum.content}
                                            size='icon'
                                            variant='ghost'
                                            className='size-[26px]'
                                            iconClassName='size-3'
                                            aria-label={t(
                                              'workspace.chat.actionCopy'
                                            )}
                                          />
                                        ) : null}
                                      </div>
                                    </header>

                                    {isSumUsageOpen &&
                                    (sum.totalTokens > 0 ||
                                      sum.quotaCost > 0 ||
                                      sum.latencyMs > 0) ? (
                                      <div
                                        data-testid='compare-summary-usage-details'
                                        className='border-border/50 bg-muted/25 flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-1.5 text-[11px]'
                                      >
                                        <span>
                                          {t('workspace.chat.usagePromptTokens')}
                                          :{' '}
                                          <strong>
                                            {formatNumber(
                                              sum.promptTokens,
                                              locale
                                            )}
                                          </strong>
                                        </span>
                                        <span>
                                          {t(
                                            'workspace.chat.usageCompletionTokens'
                                          )}
                                          :{' '}
                                          <strong>
                                            {formatNumber(
                                              sum.completionTokens,
                                              locale
                                            )}
                                          </strong>
                                        </span>
                                        {sum.reasoningTokens > 0 ? (
                                          <span>
                                            {t(
                                              'workspace.chat.usageReasoningTokens'
                                            )}
                                            :{' '}
                                            <strong>
                                              {formatNumber(
                                                sum.reasoningTokens,
                                                locale
                                              )}
                                            </strong>
                                          </span>
                                        ) : null}
                                        {(sum.cacheReadTokens ?? 0) > 0 ? (
                                          <span>
                                            {t(
                                              'workspace.chat.usageCacheReadTokens'
                                            )}
                                            :{' '}
                                            <strong>
                                              {formatNumber(
                                                sum.cacheReadTokens ?? 0,
                                                locale
                                              )}
                                            </strong>
                                          </span>
                                        ) : null}
                                        {(sum.cacheCreationTokens ?? 0) > 0 ? (
                                          <span>
                                            {t(
                                              'workspace.chat.usageCacheCreationTokens'
                                            )}
                                            :{' '}
                                            <strong>
                                              {formatNumber(
                                                sum.cacheCreationTokens ?? 0,
                                                locale
                                              )}
                                            </strong>
                                          </span>
                                        ) : null}
                                        {sumLatencyStr ? (
                                          <span>
                                            {t('workspace.chat.usageLatency')}:{' '}
                                            <strong>{sumLatencyStr}</strong>
                                          </span>
                                        ) : null}
                                        {sum.channelName ? (
                                          <span>
                                            {t('workspace.chat.usageChannel')}:{' '}
                                            <strong>{sum.channelName}</strong>
                                          </span>
                                        ) : null}
                                      </div>
                                    ) : null}

                                    <div
                                      className='ka-content'
                                      {...CARD_SCOPE}
                                    >
                                      {sum.reasoning ? (
                                        <>
                                          <button
                                            type='button'
                                            className='think-toggle'
                                            aria-expanded={isSumReasonOpen}
                                            onClick={() =>
                                              setExpandedReasoning((prev) => ({
                                                ...prev,
                                                [sumKey]: !isSumReasonOpen,
                                              }))
                                            }
                                            {...CARD_SCOPE}
                                          >
                                            <Brain
                                              size={13}
                                              className='think-icon'
                                              aria-hidden='true'
                                              {...CARD_SCOPE}
                                            />
                                            <span
                                              className='think-label'
                                              {...CARD_SCOPE}
                                            >
                                              {sum.status === 'streaming' &&
                                              !sum.content
                                                ? t(
                                                    'workspace.compare.thinkingNow'
                                                  )
                                                : t(
                                                    'workspace.compare.thinkingDone'
                                                  )}
                                            </span>
                                            <ChevronDown
                                              size={12}
                                              className={`think-arrow ${isSumReasonOpen ? 'expanded' : ''}`}
                                              aria-hidden='true'
                                              {...CARD_SCOPE}
                                            />
                                          </button>
                                          {isSumReasonOpen ? (
                                            <div
                                              className='think-content transition-all duration-200'
                                              {...CARD_SCOPE}
                                            >
                                              <div
                                                className='think-inner'
                                                {...CARD_SCOPE}
                                              >
                                                {sum.reasoning}
                                              </div>
                                            </div>
                                          ) : null}
                                        </>
                                      ) : null}

                                      {sumToolEvents.length > 0 ? (
                                        <ChatToolCalls
                                          toolEvents={sumToolEvents}
                                          artifacts={sum.artifacts}
                                        />
                                      ) : null}

                                      {sumDisplayContent ? (
                                        <div
                                          className='answer-content prose prose-sm dark:prose-invert max-w-none'
                                          {...CARD_SCOPE}
                                        >
                                          <Response
                                            final={sum.status !== 'streaming'}
                                            animate={false}
                                          >
                                            {sumDisplayContent}
                                          </Response>
                                        </div>
                                      ) : null}

                                      <div className='mt-2'>
                                        <MessageArtifactRenderer
                                          message={syntheticSumMsg}
                                          isStreaming={
                                            sum.status === 'streaming'
                                          }
                                          artifactSettings={
                                            props.artifactSettings
                                          }
                                        />
                                      </div>

                                      {!sum.content &&
                                      !sum.error &&
                                      sum.status === 'streaming' ? (
                                        <div
                                          className='waiting-state'
                                          {...CARD_SCOPE}
                                        >
                                          <span>
                                            {t(
                                              'workspace.compare.thinkingLabel'
                                            )}
                                          </span>
                                          <span
                                            className='wave-dots'
                                            aria-hidden='true'
                                            {...CARD_SCOPE}
                                          >
                                            <span
                                              className='dot'
                                              {...CARD_SCOPE}
                                            >
                                              .
                                            </span>
                                            <span
                                              className='dot'
                                              {...CARD_SCOPE}
                                            >
                                              .
                                            </span>
                                            <span
                                              className='dot'
                                              {...CARD_SCOPE}
                                            >
                                              .
                                            </span>
                                          </span>
                                        </div>
                                      ) : null}

                                      {sum.error ? (
                                        <div
                                          role='alert'
                                          className='error-state'
                                          {...CARD_SCOPE}
                                        >
                                          <AlertCircle
                                            size={15}
                                            aria-hidden='true'
                                          />
                                          <span>{sum.error}</span>
                                        </div>
                                      ) : null}
                                    </div>
                                  </article>
                                )
                              })()}

                              {round.summary.status !== 'streaming' ? (
                                <div
                                  className='retry-summary-area'
                                  {...SUMMARY_SCOPE}
                                >
                                  <button
                                    type='button'
                                    className='retry-summary-btn'
                                    {...SUMMARY_SCOPE}
                                    onClick={() => runSummarySynthesis(round)}
                                  >
                                    <RotateCcw size={13} aria-hidden='true' />
                                    <span>
                                      {t('workspace.compare.retrySummaryBtn')}
                                    </span>
                                  </button>
                                  <span
                                    className='retry-summary-hint'
                                    {...SUMMARY_SCOPE}
                                  >
                                    {t('workspace.compare.retrySummaryHint')}
                                  </span>
                                </div>
                              ) : null}
                            </div>
                          )}
                        </section>
                      ) : null}
                    </section>
                  )
                })}
              </div>
            </div>
          ) : null}
        </div>

        {/* Bottom Floating Composer + Right-Side Model Selector Trigger */}
        <div className='ws-compare-dock-row'>
          <form
            className='ws-compare-composer-form'
            onSubmit={(event) => {
              event.preventDefault()
              handleStartCompare()
            }}
          >
            <div
              className={`bottom-container ${isAnyStreaming ? 'is-generating-answer' : ''}`}
              {...PAGE_SCOPE}
            >
              <div className='top-section' {...PAGE_SCOPE}>
                <div className='input-section' {...PAGE_SCOPE}>
                  <div className='input-toolbar' {...PAGE_SCOPE}>
                    <button
                      type='button'
                      className='fujian-btn'
                      {...ATTACH_BTN_SCOPE}
                      disabled={uploadingFile || isAnyStreaming}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Paperclip size={13} aria-hidden='true' />
                      <span>
                        {t('workspace.compare.attachmentsBtn')}
                        {attachments.length > 0
                          ? ` (${formatNumber(attachments.length, locale)})`
                          : ''}
                      </span>
                    </button>

                    <button
                      type='button'
                      className='asset-library-action'
                      {...PAGE_SCOPE}
                      disabled={uploadingFile || isAnyStreaming}
                      aria-label={t('workspace.chat.pickRefAssetBtn')}
                      title={t('workspace.chat.pickRefAssetBtn')}
                      onClick={() => setRefPickerOpen(true)}
                    >
                      <Layers size={14} aria-hidden='true' />
                    </button>
                  </div>

                  {attachments.length > 0 ? (
                    <div
                      className='mc-file-list__container'
                      {...FILE_LIST_SCOPE}
                    >
                      {attachments.map((att) => (
                        <div
                          key={att.asset_id}
                          className='mc-file-item'
                          {...FILE_LIST_SCOPE}
                        >
                          <span
                            className='mc-file-item__thumb'
                            {...FILE_LIST_SCOPE}
                          >
                            {att.kind === 'image' && att.url ? (
                              <img
                                className='mc-file-item__thumb-img'
                                src={att.url}
                                alt={att.name}
                                {...FILE_LIST_SCOPE}
                              />
                            ) : (
                              <FileText size={14} aria-hidden='true' />
                            )}
                          </span>
                          <div
                            className='mc-file-item__content'
                            {...FILE_LIST_SCOPE}
                          >
                            <div
                              className='mc-file-item__name'
                              title={att.name}
                              {...FILE_LIST_SCOPE}
                            >
                              {att.name}
                            </div>
                            <div
                              className='mc-file-item__meta'
                              {...FILE_LIST_SCOPE}
                            >
                              {formatAssetBytes(att.size_bytes, locale)}
                            </div>
                          </div>
                          <button
                            type='button'
                            className='mc-file-item__remove'
                            {...FILE_LIST_SCOPE}
                            aria-label={t(
                              'workspace.chat.removeAttachmentAria',
                              { name: att.name }
                            )}
                            onClick={() =>
                              setAttachments((prev) =>
                                prev.filter((a) => a.asset_id !== att.asset_id)
                              )
                            }
                          >
                            <X size={12} aria-hidden='true' />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className='shurukuang-container' {...PAGE_SCOPE}>
                    <textarea
                      ref={textareaRef}
                      data-testid='compare-prompt-input'
                      className='shurukuang-textarea'
                      {...PAGE_SCOPE}
                      value={prompt}
                      disabled={isAnyStreaming}
                      placeholder={t('workspace.compare.duoPromptPlaceholder')}
                      aria-label={t('workspace.compare.promptPlaceholder')}
                      onChange={(e) => setPrompt(e.target.value)}
                      onKeyDown={handleTextareaKeyDown}
                    />
                  </div>
                </div>
              </div>

              <div className='bottom-section' {...PAGE_SCOPE}>
                <div className='selectors-scroll-container' {...PAGE_SCOPE}>
                  <button
                    type='button'
                    className='ws-compare-pill-btn ws-compare-inline-trigger'
                    disabled={isAnyStreaming}
                    onClick={() => setConfigOpen(true)}
                  >
                    <SlidersHorizontal size={12} aria-hidden='true' />
                    <span>
                      {t('workspace.compare.selectModelsLabel', {
                        count: formatNumber(selectedModels.length, locale),
                      })}
                    </span>
                  </button>

                  <button
                    type='button'
                    className='ws-compare-pill-btn'
                    onClick={() =>
                      dispatchOpenAdvancedSettings({ multiModel: true })
                    }
                  >
                    <Settings2 size={12} aria-hidden='true' />
                    <span>{t('workspace.advancedSettings.pillLabel')}</span>
                  </button>

                  <button
                    type='button'
                    data-testid='compare-skills-btn'
                    className='ws-compare-pill-btn'
                    onClick={() => {
                      if (typeof window !== 'undefined') {
                        window.dispatchEvent(
                          new CustomEvent('mowan-workspace:open-skills')
                        )
                      }
                    }}
                  >
                    <Sparkles size={12} aria-hidden='true' />
                    <span>{t('workspace.skills.pillLabel')}</span>
                  </button>
                </div>

                <button
                  type='submit'
                  data-testid='compare-send-btn'
                  className={`send-button ${isAnyStreaming ? 'is-loading' : ''}`}
                  {...PAGE_SCOPE}
                  disabled={
                    isAnyStreaming ||
                    !prompt.trim() ||
                    selectedModels.length < 2 ||
                    selectedModels.length > MAX_COMPARE_MODELS
                  }
                  aria-label={t('workspace.compare.startBtn')}
                  title={t('workspace.compare.startBtn')}
                >
                  {isAnyStreaming ? (
                    <span className='send-spinner' {...PAGE_SCOPE} />
                  ) : (
                    <SendArrowGlyph />
                  )}
                </button>
              </div>
            </div>
          </form>

          {/* Exact Prototype Floating Model Configuration Card (`.trigger-area[data-v-e1d7eebe]`) */}
          <div className='ws-compare-side-trigger'>
            <button
              type='button'
              data-testid='compare-model-trigger'
              className='trigger-area'
              {...SELECTOR_SCOPE}
              disabled={isAnyStreaming}
              aria-label={t('workspace.compare.configTitle')}
              onClick={() => setConfigOpen(true)}
            >
              <span className='trigger-row' {...SELECTOR_SCOPE}>
                <span className='row-label' {...SELECTOR_SCOPE}>
                  <span className='label-icon' {...SELECTOR_SCOPE}>
                    🤖
                  </span>
                  <span className='label-text' {...SELECTOR_SCOPE}>
                    {t('workspace.compare.triggerAnswerLabel')}
                  </span>
                </span>
                <span className='row-content' {...SELECTOR_SCOPE}>
                  <span className='selected-models' {...SELECTOR_SCOPE}>
                    {selectedModels.map((modelName) => {
                      const m = modelByName.get(modelName)
                      return (
                        <span
                          key={modelName}
                          className='model-avatar'
                          {...SELECTOR_SCOPE}
                        >
                          <ModelAvatar
                            iconUrl={m?.icon_url}
                            displayName={m?.display_name ?? modelName}
                            modelName={modelName}
                            vendor={m?.vendor}
                            size='small'
                          />
                        </span>
                      )
                    })}
                  </span>
                  <span className='count-label' {...SELECTOR_SCOPE}>
                    {t('workspace.compare.triggerCountLabel', {
                      count: formatNumber(selectedModels.length, locale),
                    })}
                  </span>
                </span>
              </span>

              <span className='trigger-row summary-row' {...SELECTOR_SCOPE}>
                <span className='row-label' {...SELECTOR_SCOPE}>
                  <span className='label-icon' {...SELECTOR_SCOPE}>
                    ✨
                  </span>
                  <span className='label-text' {...SELECTOR_SCOPE}>
                    {t('workspace.compare.triggerSummaryLabel')}
                  </span>
                </span>
                <span className='row-content' {...SELECTOR_SCOPE}>
                  <span className='summary-name' {...SELECTOR_SCOPE}>
                    {summaryModelObj?.display_name ??
                      (summaryModel || t('workspace.compare.notSelected'))}
                  </span>
                </span>
              </span>
            </button>
          </div>
        </div>

        <input
          ref={fileInputRef}
          data-testid='compare-file-input'
          type='file'
          multiple
          hidden
          onChange={(e) => {
            const picked = e.target.files ? [...e.target.files] : []
            if (picked.length > 0) void handleUploadFiles(picked)
            e.target.value = ''
          }}
        />
      </div>

      <ConfirmDialog
        open={leaveConfirmOpen}
        onOpenChange={setLeaveConfirmOpen}
        destructive
        title={t('workspace.compare.leaveWhileStreamingTitle')}
        desc={t('workspace.compare.leaveWhileStreamingDesc')}
        handleConfirm={() => {
          setLeaveConfirmOpen(false)
          handleStopAll()
          props.onOpenChange(false)
        }}
      />

      {/* Model Configuration Modal + Searchable Sub-Picker */}
      {configOpen ? (
        <CompareModelConfigModal
          open={configOpen}
          chatModels={props.chatModels}
          selectedModels={selectedModels}
          summaryModel={summaryModel}
          disabled={isAnyStreaming}
          maxModels={MAX_COMPARE_MODELS}
          onClose={() => setConfigOpen(false)}
          onConfirm={(nextModels, nextSummary) => {
            setCustomSelectedModels(nextModels)
            setSummaryModel(nextSummary)
            setConfigOpen(false)
          }}
        />
      ) : null}

      {/* Reference Asset Library Picker */}
      <ReferenceAssetPickerDialog
        open={refPickerOpen}
        onOpenChange={setRefPickerOpen}
        allowedKinds={['image', 'document', 'audio', 'video']}
        maxSelect={MAX_COMPARE_ATTACHMENTS}
        initialSelectedIds={attachments.map((a) => a.asset_id)}
        onConfirm={(picked) => {
          setAttachments(
            picked.slice(0, MAX_COMPARE_ATTACHMENTS).map(assetToAttachmentRef)
          )
        }}
      />
    </div>
  )
}
