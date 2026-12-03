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
  FREE_SKILL_TOOL_KEYS,
  PAID_SKILL_TOOL_KEYS,
  SKILL_CATEGORIES as CANONICAL_SKILL_CATEGORIES,
} from '@/features/mowan/workspace/agent/types'
import type {
  HelpArticleCategory,
  PromptExpertKind,
  SiteMessageCategory,
  TicketStatus,
  WorkspaceModelCategory,
} from '@/features/mowan/workspace/types'

export type AdminTab =
  | 'models'
  | 'experts'
  | 'skills'
  | 'voiceFees'
  | 'relayDefaults'
  | 'help'
  | 'messages'
  | 'tickets'
  | 'support'

export const MODEL_CATEGORIES: ReadonlyArray<WorkspaceModelCategory> = [
  'chat',
  'image',
  'video',
  'audio',
]

export const MODEL_CATEGORY_LABEL_KEYS: Record<WorkspaceModelCategory, string> =
  {
    chat: 'workspace.admin.categoryChat',
    image: 'workspace.admin.categoryImage',
    video: 'workspace.admin.categoryVideo',
    audio: 'workspace.admin.categoryAudio',
  }

export const HELP_CATEGORIES: ReadonlyArray<HelpArticleCategory> = [
  'llm',
  'agent',
  'openapi',
  'account',
]

export const HELP_CATEGORY_LABEL_KEYS: Record<HelpArticleCategory, string> = {
  llm: 'workspace.admin.helpCatLlm',
  agent: 'workspace.admin.helpCatAgent',
  openapi: 'workspace.admin.helpCatOpenapi',
  account: 'workspace.manual.tabAccount',
}

export const MESSAGE_CATEGORIES: ReadonlyArray<SiteMessageCategory> = [
  'fund',
  'package',
  'account',
  'feedback',
  'task',
]

export const MESSAGE_CATEGORY_LABEL_KEYS: Record<SiteMessageCategory, string> =
  {
    fund: 'workspace.messages.tabFund',
    package: 'workspace.messages.tabPackage',
    account: 'workspace.messages.tabAccount',
    feedback: 'workspace.messages.tabFeedback',
    task: 'workspace.messages.tabTask',
  }

export const TICKET_STATUSES: ReadonlyArray<TicketStatus> = [
  'pending',
  'processing',
  'resolved',
  'closed',
]

export const TICKET_STATUS_LABEL_KEYS: Record<TicketStatus, string> = {
  pending: 'workspace.tickets.statusPending',
  processing: 'workspace.tickets.statusProcessing',
  resolved: 'workspace.tickets.statusResolved',
  closed: 'workspace.tickets.statusClosed',
}

export const SKILL_CATEGORIES = CANONICAL_SKILL_CATEGORIES

export const ALL_SKILL_TOOL_KEYS = [
  ...FREE_SKILL_TOOL_KEYS,
  ...PAID_SKILL_TOOL_KEYS,
] as const

export const PAID_SKILL_TOOL_SET: ReadonlySet<string> = new Set<string>(
  PAID_SKILL_TOOL_KEYS
)

export const SKILL_AVATAR_PRESETS = [
  '✨',
  '📝',
  '💻',
  '📊',
  '🎨',
  '🎬',
  '🎵',
  '🔍',
  '📚',
  '💼',
  '📣',
  '🌐',
  '🤖',
  '🧠',
  '⚡',
  '🛠️',
] as const

export const SKILL_SCORE_PRESETS = [60, 75, 85, 90, 95, 100] as const

export const SKILL_AUTHOR_PRESETS = ['魔丸官方', 'Mowan Official'] as const

export interface ExpertSlotOption {
  value: string
  labelKey: string
  kinds: ReadonlyArray<PromptExpertKind>
}

export const EXPERT_SLOT_OPTIONS: ReadonlyArray<ExpertSlotOption> = [
  {
    value: 'referenceImage',
    labelKey: 'workspace.videoStudio.slots.referenceImage',
    kinds: ['image', 'video'],
  },
  {
    value: 'firstFrame',
    labelKey: 'workspace.videoStudio.slots.firstFrame',
    kinds: ['video'],
  },
  {
    value: 'lastFrame',
    labelKey: 'workspace.videoStudio.slots.lastFrame',
    kinds: ['video'],
  },
  {
    value: 'referenceVideo',
    labelKey: 'workspace.videoStudio.slots.referenceVideo',
    kinds: ['video'],
  },
  {
    value: 'referenceAudio',
    labelKey: 'workspace.videoStudio.slots.referenceAudio',
    kinds: ['video'],
  },
  {
    value: 'personImage',
    labelKey: 'workspace.videoStudio.slots.personImage',
    kinds: ['image', 'video'],
  },
  {
    value: 'lipReference',
    labelKey: 'workspace.admin.slotLipReference',
    kinds: ['video'],
  },
  {
    value: 'referenceDoc',
    labelKey: 'workspace.videoStudio.slots.scriptDoc',
    kinds: ['image', 'video'],
  },
]

export const EXPERT_SLOT_LABEL_KEYS: Record<string, string> =
  Object.fromEntries(
    EXPERT_SLOT_OPTIONS.map((item) => [item.value, item.labelKey])
  )

export const EXPERT_CATEGORY_PRESETS: Record<
  PromptExpertKind,
  ReadonlyArray<string>
> = {
  image: ['通用', '行业', '任务型'],
  video: ['通用', '行业', '任务型'],
}

export const EXPERT_MIN_REF_PRESETS = [0, 1, 2, 3, 4, 6, 8] as const

export const SORT_ORDER_PRESETS = [0, 10, 20, 30, 50, 100] as const

export const MODEL_VENDOR_PRESETS = [
  'OpenAI',
  'Anthropic',
  'Google',
  'DeepSeek',
  'Moonshot',
  'MiniMax',
  'ByteDance',
  'Alibaba',
  'Zhipu',
  'Tencent',
  'Kuaishou',
  'StepFun',
  'Vidu',
  'Suno',
  'Midjourney',
  'Black Forest Labs',
  'xAI',
  'Meta',
  'Mistral',
  'Perplexity',
  'Cohere',
  'Xiaomi',
] as const

export const MODEL_BUILTIN_ICON_PRESETS: ReadonlyArray<{
  label: string
  url: string
}> = [
  { label: 'DeepSeek', url: '/images/mowan/workspace/icons/deepseek.svg' },
  { label: 'Kimi', url: '/images/mowan/workspace/icons/kimi.svg' },
  { label: 'MiniMax', url: '/images/mowan/workspace/icons/minimax.svg' },
  { label: 'Jimeng', url: '/images/mowan/workspace/icons/jimeng.svg' },
  { label: 'Doubao', url: '/images/mowan/workspace/icons/doubao.svg' },
  { label: 'Hunyuan', url: '/images/mowan/workspace/icons/hunyuan.svg' },
  { label: 'GLM', url: '/images/mowan/workspace/icons/glm.svg' },
  { label: 'Kling', url: '/images/mowan/workspace/icons/kling.svg' },
  { label: 'Qwen', url: '/images/mowan/workspace/icons/qwen.svg' },
  { label: 'Suno', url: '/images/mowan/workspace/icons/suno.svg' },
  { label: 'Vidu', url: '/images/mowan/workspace/icons/vidu-icon.svg' },
  { label: 'Midjourney', url: '/images/mowan/workspace/icons/Mj.svg' },
  { label: 'StepFun', url: '/images/mowan/workspace/icons/step.svg' },
  { label: 'Banana', url: '/images/mowan/workspace/icons/banana.svg' },
  { label: 'MiMo', url: '/images/mowan/workspace/icons/mimo_bai.svg' },
  { label: 'TT', url: '/images/mowan/workspace/icons/tt.svg' },
]

export const VOICE_CREATION_PRESETS = [0, 0.1, 0.2, 0.5, 1] as const
export const VOICE_ACTIVATION_PRESETS = [0, 0.5, 1, 2, 5] as const
export const VOICE_EXPIRY_PRESETS = [3, 7, 14, 30, 90] as const

export const SUPPORT_HOURS_PRESETS = [
  '09:00 - 18:00 (GMT+8)',
  '09:00 - 21:00 (GMT+8)',
  '09:30 - 22:00 (GMT+8)',
  '7×24h',
] as const

export const SUPPORT_CHANNEL_NAME_PRESETS = [
  'Discord',
  'Telegram',
  'WeChat',
  'QQ',
  'Feishu',
  'DingTalk',
  'GitHub',
  'X / Twitter',
  'Email',
] as const

export const REPORT_QUICK_NOTE_KEYS = [
  {
    id: 'hidden',
    labelKey: 'workspace.admin.reportQuickNoteHiddenLabel',
    textKey: 'workspace.admin.reportQuickNoteHiddenText',
  },
  {
    id: 'warned',
    labelKey: 'workspace.admin.reportQuickNoteWarnedLabel',
    textKey: 'workspace.admin.reportQuickNoteWarnedText',
  },
  {
    id: 'dismissed',
    labelKey: 'workspace.admin.reportQuickNoteDismissedLabel',
    textKey: 'workspace.admin.reportQuickNoteDismissedText',
  },
] as const

export const TICKET_QUICK_REPLY_KEYS = [
  {
    id: 'received',
    labelKey: 'workspace.admin.ticketQuickReplyReceivedLabel',
    textKey: 'workspace.admin.ticketQuickReplyReceivedText',
  },
  {
    id: 'fixed',
    labelKey: 'workspace.admin.ticketQuickReplyFixedLabel',
    textKey: 'workspace.admin.ticketQuickReplyFixedText',
  },
  {
    id: 'adopted',
    labelKey: 'workspace.admin.ticketQuickReplyAdoptedLabel',
    textKey: 'workspace.admin.ticketQuickReplyAdoptedText',
  },
  {
    id: 'needInfo',
    labelKey: 'workspace.admin.ticketQuickReplyNeedInfoLabel',
    textKey: 'workspace.admin.ticketQuickReplyNeedInfoText',
  },
] as const

export const SKILL_CATEGORY_LABEL_KEYS: Record<string, string> = {
  writing: 'workspace.skills.categories.writing',
  coding: 'workspace.skills.categories.coding',
  analysis: 'workspace.skills.categories.analysis',
  research: 'workspace.skills.categories.research',
  design: 'workspace.skills.categories.design',
  office: 'workspace.skills.categories.office',
  education: 'workspace.skills.categories.education',
  marketing: 'workspace.skills.categories.marketing',
  translation: 'workspace.skills.categories.translation',
  life: 'workspace.skills.categories.life',
  art_video: 'workspace.skills.categories.art_video',
  roleplay: 'workspace.skills.categories.roleplay',
}

export const SKILL_REPORT_REASON_KEYS: Record<string, string> = {
  spam: 'workspace.skills.reportReasons.spam',
  harmful: 'workspace.skills.reportReasons.harmful',
  copyright: 'workspace.skills.reportReasons.copyright',
  other: 'workspace.skills.reportReasons.other',
}

export const REPORT_STATUS_LABEL_KEYS: Record<
  'pending' | 'resolved' | 'dismissed',
  string
> = {
  pending: 'workspace.admin.reportStatusPending',
  resolved: 'workspace.admin.reportStatusResolved',
  dismissed: 'workspace.admin.reportStatusDismissed',
}

export function isWorkspaceModelCategory(
  value: string | undefined
): value is WorkspaceModelCategory {
  return (
    value === 'chat' ||
    value === 'image' ||
    value === 'video' ||
    value === 'audio'
  )
}

export function isAssetImageUrl(value?: string): boolean {
  if (!value) return false
  const trimmed = value.trim()
  return (
    trimmed.startsWith('/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  )
}
