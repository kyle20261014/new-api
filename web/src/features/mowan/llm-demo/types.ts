export type ModelCategory = 'chat' | 'image' | 'video' | 'audio'

export type InterfaceLanguage =
  | 'zhCN'
  | 'en'
  | 'fr'
  | 'ru'
  | 'ja'
  | 'vi'
  | 'zhTW'

export interface ModelInfo {
  id: string
  name: string
  category: ModelCategory
  vendor: string
  description: string
  rating: number | null
  badge: 'NEW' | null
  guide: string
  source: string
}

export type FieldKind = 'select' | 'count' | 'number' | 'switch' | 'text'

export interface FieldCondition {
  key: string
  values: string[]
}

export interface ParamField {
  key: string
  label: string
  kind: FieldKind
  options: string[]
  defaultValue: string
  hint?: string
  evidence: 'observed' | 'demo'
  min?: number
  max?: number
  step?: number
  unit?: string
  when?: FieldCondition
  disabledWhen?: FieldCondition
  optionsWhen?: Array<{ when: FieldCondition; options: string[] }>
}

export type ImageSpecial =
  | 'custom-ratio'
  | 'gif'
  | 'custom-size'
  | 'transparent'

export interface ImageModelConfig {
  fields: ParamField[]
  referenceMax: number
  special: ImageSpecial[]
  source: string
}

export interface VideoMaterialSlot {
  key: string
  label: string
  accept: 'image' | 'video' | 'audio' | 'document'
  max: number
  required: boolean
  requiredWhen?: { key: string; value: string; messageKey?: string }
  hintKey?: string
}

export interface VideoValidationRule {
  anyOf: Array<'image' | 'video' | 'audio' | 'document'>
  min: number
  messageKey: string
}

export type VideoFlow =
  | 'text'
  | 'reference'
  | 'first-last'
  | 'omni'
  | 'digital-human'
  | 'motion'
  | 'replace'
  | 'upscale'
  | 'mv'
  | 'drama'
  | 'edit'
  | 'extend'

export interface VideoModelConfig {
  flow: VideoFlow
  fields: ParamField[]
  materials: VideoMaterialSlot[]
  validation?: VideoValidationRule
  promptLimit?: number
  promptPlaceholderKey?: string
  camera: boolean
  notes: string[]
  source: string
}

export type AudioKind = 'music' | 'tts'

export interface AudioModelConfig {
  kind: AudioKind
  fields: ParamField[]
  lyrics: boolean
  voicePicker: boolean
  clone: boolean
  notes: string[]
  source: string
}

export interface FeatureTrace {
  id: string
  sourceId: string
  module: string
  function: string
  entry: string
  verification: string
  gap: string
  evidence: string[]
  acceptance: string[]
  spec: string
  index: number
}

export interface SourceIssue {
  id: string
  title: string
  statement: string
  handling: string
  source: string
}

export type MessageRole = 'user' | 'assistant'

export interface AttachmentRef {
  id: string
  name: string
  mime: string
  size: number
  kind: 'image' | 'video' | 'audio' | 'document' | 'text' | 'other'
  url: string
  assetId?: string
  slot?: string
  duration?: number
}

export interface ReasoningStep {
  id: string
  labelKey: string
  count?: number
  detail: string
  status: 'done' | 'active' | 'pending'
}

export interface ArtifactRef {
  id: string
  kind: 'image' | 'video' | 'audio' | 'document' | 'mindmap' | 'chart' | 'web'
  title: string
  url?: string
  mime?: string
  assetId?: string
  payload?: MindmapPayload | ChartPayload | WebPayload | DocumentPayload
  modelId?: string
  createdAt: number
}

export interface MindmapNode {
  id: string
  label: string
  children?: MindmapNode[]
}

export interface MindmapPayload {
  type: 'mindmap'
  root: MindmapNode
}

export type ChartType =
  | 'line'
  | 'bar'
  | 'hbar'
  | 'pie'
  | 'scatter'
  | 'radar'
  | 'funnel'
  | 'gauge'
  | 'heatmap'
  | 'treemap'
  | 'sankey'
  | 'candlestick'

export interface ChartSeries {
  name: string
  values: number[]
  color?: string
}

export interface ChartPayload {
  type: 'chart'
  chartType: ChartType
  title: string
  categories: string[]
  series: ChartSeries[]
  valueSuffix?: string
}

export interface WebPayload {
  type: 'web'
  title: string
  html: string
}

export interface DocumentPayload {
  type: 'document'
  title: string
  format: 'xlsx' | 'docx' | 'pptx' | 'txt'
  url: string
  mime: string
  bytes: number
}

export interface ChatMessage {
  id: string
  /** Original message id retained across merge/transfer so lineage can be deduplicated. */
  originMessageId?: string
  role: MessageRole
  content: string
  createdAt: number
  reasoning?: ReasoningStep[]
  reasoningDone?: boolean
  artifacts?: ArtifactRef[]
  attachments?: AttachmentRef[]
  status: 'streaming' | 'done' | 'stopped' | 'error'
  tokens?: number
  modelId?: string
  error?: string
  meta?: MessageMeta
}

export interface MessageMeta {
  searched: number
  pagesRead?: number
  tools: string[]
  memoryIds: string[]
  skillIds: string[]
  usedHistory: number
  historySamples?: string[]
  channel?: string
  deepResearch: boolean
  usage: number
  simulated: boolean
  docTruncated?: boolean
  docChunks?: number
  budgetStop?: boolean
  toolLimitStop?: boolean
  snapshot?: {
    settings: SettingsState
    memories: MemoryItem[]
    selectedSkillIds: string[]
    residentSkillId: string | null
    speed: 'standard' | 'turbo'
    channel?: string
    channelLatency?: number
    skills?: Array<{
      id: string
      name: string
      trigger: string
      tools: string[]
      content?: string
    }>
    otherThreadSamples?: string[]
    history?: { turns: number; samples: string[] }
    historyThreadId?: string
    recallHistory?: RecallSnippet[]
    crossThreadSamples?: CrossThreadSnippet[]
    documents?: Array<{ id: string; name: string; text: string }>
    mediaProcessing?: {
      operationId: string
      title: string
      url: string
      mime: string
      inputName: string
      params: Record<string, string | number>
    }
    request?: {
      requestId?: string
      prompt: string
      modelId: string
      attachments: AttachmentRef[]
    }
    language?: InterfaceLanguage
    context?: {
      history: { turns: number; samples: string[] }
      recall?: {
        history: RecallSnippet[]
        candidates: RecallSnippet[]
        used: RecallSnippet[]
        tokens: number
      }
      memories: MemoryItem[]
      skills: Array<{ id: string; name: string; content: string }>
      documents: Array<{
        id: string
        name: string
        chunks: string[]
        usedChunks: number[]
      }>
      toolResults: Array<{
        tool: string
        chunks: string[]
        usedChunks: number[]
      }>
    }
  }
}

export interface RecallSnippet {
  source: 'history' | 'document' | 'memory'
  sourceId: string
  label: string
  text: string
}

export interface CrossThreadSnippet {
  threadId: string
  threadTitle: string
  messageId: string
  label: string
  text: string
}

export interface ChatThread {
  id: string
  title: string
  modelId: string
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
  pinned?: boolean
  exportedAt?: number
}

export interface AssetRecord {
  id: string
  name: string
  mime: string
  size: number
  kind: AttachmentRef['kind']
  createdAt: number
  blob?: Blob
  text?: string
  url?: string
  source: 'upload' | 'generated' | 'sample'
  width?: number
  height?: number
  assetRole?: 'character' | 'scene' | 'prop'
  description?: string
}

export type TaskStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'

export interface TaskAttempt {
  id: string
  index: number
  status: TaskStatus
  startedAt: number
  finishedAt?: number
  ledgerId?: string
  error?: string
  quotaNext?: boolean
  failNext?: boolean
}

export type ReferenceMethod = 'reference' | 'extend' | 'none' | 'unknown'

export interface MediaTask {
  id: string
  category: 'image' | 'video' | 'audio'
  modelId: string
  modelName: string
  prompt: string
  status: TaskStatus
  progress: number
  createdAt: number
  finishedAt?: number
  params: Record<string, string>
  materials: AttachmentRef[]
  artifact?: ArtifactRef
  artifacts?: ArtifactRef[]
  error?: string
  group?: string
  hidden?: boolean
  failureReason?: string
  attempts: TaskAttempt[]
  activeAttempt: number
  charged: boolean
  viewedAt?: number
  /** Frozen from the submitted reference inputs. Missing on legacy tasks. */
  referenceMethod?: ReferenceMethod
  /** Frozen from the submitted params. Missing on legacy tasks. */
  webSearch?: boolean
}

export interface LedgerEntry {
  id: string
  taskId: string
  attemptId: string
  amount: number
  createdAt: number
  status: 'charged' | 'refunded'
  reason: string
}

export interface DemoFlags {
  failNextTask: boolean
  failNextChat: boolean
  timeoutNextChat: boolean
  disconnectNextChat: boolean
  quotaNextTask: boolean
  slowNetwork: boolean
  refunds: number
  failedRefunded: number
}

export interface MemoryItem {
  id: string
  category: string
  content: string
  createdAt: number
  updatedAt: number
  imageUrl?: string
  source: 'manual' | 'interview' | 'auto'
}

export interface MemoryTidyRecord {
  id: string
  createdAt: number
  before: number
  after: number
  removedIds: string[]
  removed: MemoryItem[]
  summary: string
  trigger?: 'manual' | 'background'
}

export interface SkillDefinition {
  id: string
  name: string
  description: string
  content: string
  trigger: string
  source: 'official' | 'community' | 'mine'
  category: string
  author?: string
  installs: number | null
  uses: number | null
  hot: number | null
  canInstall: boolean
  official: boolean
  avatar?: string
  observedToolCount?: number | null
  tools: string[]
  modeLimit: 'ondemand' | 'resident'
}

export interface SkillDraft {
  name: string
  trigger: string
  content: string
  category: string
  tools: string[]
  mode: 'ondemand' | 'resident'
  avatar?: string
}

export interface ChannelInfo {
  id: string
  name: string
  vendor: string
  success: number
  latency: number | null
  inputPrice: number | null
  outputPrice: number | null
  tier?: string
}

export interface ArtifactFixture {
  id: string
  url: string
  mime: string
  bytes: number
  sha256: string
  role: 'result' | 'input' | 'skill-import' | 'manifest'
  demo: boolean
  media?: {
    duration?: string
    streams?: {
      codec_type: string
      codec_name: string
      width?: number
      height?: number
    }[]
  }
  note?: string
  features?: string[]
}

export interface SettingsState {
  webSearch: boolean
  maxSearches: number
  pageRead: boolean
  carryHistory: boolean
  recentTurns: string
  historyRecall: boolean
  longTermMemory: boolean
  autoRecall: boolean
  crossChatRecall: boolean
  memoryTidy: boolean
  contextOptimize: boolean
  docThreshold: number
  toolThreshold: number
  docSummary: boolean
  deepResearch: boolean
  imageGen: boolean
  imageGenMax: number
  videoGen: boolean
  videoGenMax: number
  audioGen: boolean
  audioGenMax: number
  docGen: boolean
  mediaProcess: boolean
  mindmap: boolean
  chart: boolean
  webGen: boolean
  maxToolLoops: number
  maxSubmitTokens: number
  taskBudget: number
}

export type DemoPanel =
  | 'image'
  | 'video'
  | 'audio'
  | 'history'
  | 'messages'
  | 'tasks'
  | 'models'
  | 'coverage'
  | 'guide'
  | 'artifacts'
  | 'advanced'
  | 'memory'
  | 'skills'
  | 'channels'
  | 'processing'
  | 'assets'
  | 'compare'
  | 'openapi'

export type AppearancePreset = 'dark' | 'light' | 'mint' | 'sky' | 'system'

export interface LoginDeviceRecord {
  id: string
  deviceName: string
  ip: string
  location: string
  lastActiveAt: string
  isCurrent: boolean
}

export type SiteMessageCategory =
  | 'fund'
  | 'package'
  | 'account'
  | 'feedback'
  | 'task'

export interface SiteMessageRecord {
  id: string
  category: SiteMessageCategory
  tag: string
  title: string
  content: string
  createdAt: string
  read: boolean
}

export interface ComplaintRecord {
  id: string
  issueType: string
  content: string
  contact?: string
  images: string[]
  createdAt: number
}

export interface FeedbackRecord {
  id: string
  title: string
  description: string
  images: string[]
  status: string
  createdAt: number
}

export interface ToastState {
  id: string
  title: string
  description?: string
  variant: 'default' | 'success' | 'error'
}
