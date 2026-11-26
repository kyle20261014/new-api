import { FIXTURES } from '../data/artifacts'
import { AUDIO_MODEL_CONFIGS } from '../data/audio-models'
import { MODELS } from '../data/catalog'
import { CHANNELS } from '../data/channels'
import { SKILLS } from '../data/skills'
import { VIDEO_MODEL_CONFIGS } from '../data/video-models'
import { translate } from '../i18n/messages'
import { useDemoStore } from '../store'
import type {
  ArtifactRef,
  AttachmentRef,
  ChatMessage,
  ChatThread,
  CrossThreadSnippet,
  DemoFlags,
  InterfaceLanguage,
  MemoryItem,
  MessageMeta,
  ReasoningStep,
  RecallSnippet,
  SettingsState,
} from '../types'
import { createDemoChartPayload } from './chart-data'
import {
  documentSummaryKey,
  readDocumentSummary,
  saveDocumentSummary,
} from './document-summary-cache'
import { newId } from './format'

export interface ChatSnapshot {
  settings: SettingsState
  memories: MemoryItem[]
  selectedSkillIds: string[]
  residentSkillId: string | null
  speed: 'standard' | 'turbo'
  channel: string
  channelLatency?: number
  otherThreadSamples: string[]
  skills: Array<{
    id: string
    name: string
    trigger: string
    tools: string[]
    content: string
  }>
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
}

interface RunHandle {
  timer: number
  epoch: number
  messageId: string
  threadId: string
}

const runs = new Map<string, RunHandle>()

function recallHistoryFor(thread: ChatThread | undefined): RecallSnippet[] {
  if (!thread) return []
  const records: RecallSnippet[] = []
  for (const message of thread.messages) {
    if (message.role === 'user') {
      records.push({
        source: 'history',
        sourceId: message.id,
        label: `${thread.title} / ${records.length + 1}`,
        text: `user: ${message.content}`,
      })
    }
    const record = records.at(-1)
    if (record && message.role !== 'user' && message.content) {
      record.text += `\nassistant: ${message.content}`
    }
    if (record && message.attachments?.length) {
      record.text += message.attachments
        .map(
          (attachment) =>
            `\n[${attachment.kind}: ${attachment.name} (${attachment.assetId ?? attachment.id})]`
        )
        .join('')
    }
  }
  // A trailing user message can be the request already appended by a caller.
  if (thread.messages.at(-1)?.role === 'user') records.pop()
  return records
}

export function takeSnapshot(
  speed: 'standard' | 'turbo' = 'standard'
): ChatSnapshot {
  const state = useDemoStore.getState()
  const allChannels = [...CHANNELS, ...state.customChannels]
  const participating = allChannels.filter((channel) =>
    (state.enabledChannelIds ?? CHANNELS.map((item) => item.id)).includes(
      channel.id
    )
  )
  const explicit = state.channelId
    ? participating.find((channel) => channel.id === state.channelId)
    : undefined
  const ranked = [...participating]
  if (state.channelStrategy === 'price') {
    ranked.sort(
      (left, right) =>
        (left.inputPrice ?? Number.MAX_SAFE_INTEGER) -
        (right.inputPrice ?? Number.MAX_SAFE_INTEGER)
    )
  }
  if (state.channelStrategy === 'speed') {
    ranked.sort(
      (left, right) =>
        (left.latency ?? Number.MAX_SAFE_INTEGER) -
        (right.latency ?? Number.MAX_SAFE_INTEGER)
    )
  }
  if (state.channelStrategy === 'success') {
    ranked.sort((left, right) => right.success - left.success)
  }
  const channel = explicit ?? ranked[0]
  return {
    settings: { ...state.settings },
    memories: state.memories.map((memory) => ({ ...memory })),
    selectedSkillIds: [...state.selectedSkillIds],
    residentSkillId: state.residentSkillId,
    speed,
    channel: channel?.name ?? state.channelStrategy,
    channelLatency: channel?.latency ?? undefined,
    historyThreadId: state.activeThreadId ?? undefined,
    recallHistory: recallHistoryFor(
      state.threads.find((thread) => thread.id === state.activeThreadId)
    ),
    crossThreadSamples: state.threads
      .filter((thread) => thread.id !== state.activeThreadId)
      .flatMap((thread) =>
        thread.messages
          .filter((message) => message.role === 'user')
          .map((message): CrossThreadSnippet => ({
            threadId: thread.id,
            threadTitle: thread.title,
            messageId: message.id,
            label: message.id,
            text: message.content.slice(0, 600),
          }))
      )
      .slice(-6),
    otherThreadSamples: state.threads
      .filter((thread) => thread.id !== state.activeThreadId)
      .flatMap((thread) =>
        thread.messages
          .filter((message) => message.role === 'user')
          .map((message) => message.content.slice(0, 32))
      )
      .slice(-3),
    skills: [...SKILLS, ...state.customSkills].map((skill) => ({
      id: skill.id,
      name: skill.name,
      trigger: skill.trigger,
      tools: [...skill.tools],
      content: skill.content,
    })),
    documents: state.assets.flatMap((asset) =>
      typeof asset.text === 'string'
        ? [{ id: asset.id, name: asset.name, text: asset.text }]
        : []
    ),
    language: state.language ?? 'zhCN',
  }
}

export function restoreChatSnapshot(
  saved: NonNullable<MessageMeta['snapshot']>
): ChatSnapshot {
  return {
    settings: { ...saved.settings },
    memories: saved.memories.map((memory) => ({ ...memory })),
    selectedSkillIds: [...saved.selectedSkillIds],
    residentSkillId: saved.residentSkillId,
    speed: saved.speed,
    channel: saved.channel ?? 'auto',
    channelLatency: saved.channelLatency,
    otherThreadSamples: [...(saved.otherThreadSamples ?? [])],
    skills: (saved.skills ?? []).map((skill) => ({
      ...skill,
      content: skill.content ?? '',
      tools: [...skill.tools],
    })),
    history: {
      turns: saved.history?.turns ?? 0,
      samples: [...(saved.history?.samples ?? [])],
    },
    historyThreadId: saved.historyThreadId,
    recallHistory: (saved.recallHistory ?? []).map((record) => ({ ...record })),
    crossThreadSamples: (saved.crossThreadSamples ?? []).map((record) => ({
      ...record,
    })),
    documents: (saved.documents ?? []).map((document) => ({ ...document })),
    mediaProcessing: saved.mediaProcessing
      ? {
          ...saved.mediaProcessing,
          params: { ...saved.mediaProcessing.params },
        }
      : undefined,
    request: saved.request
      ? {
          ...saved.request,
          attachments: saved.request.attachments.map((attachment) => ({
            ...attachment,
          })),
        }
      : undefined,
    language: saved.language,
  }
}

export function abortAllChatRuns(): void {
  for (const handle of runs.values()) window.clearInterval(handle.timer)
  runs.clear()
}

export function stopReply(threadId: string, messageId: string): void {
  const handle = runs.get(messageId)
  if (handle) {
    window.clearInterval(handle.timer)
    runs.delete(messageId)
  }
  const state = useDemoStore.getState()
  const thread = state.threads.find((item) => item.id === threadId)
  const message = thread?.messages.find((item) => item.id === messageId)
  if (!message || message.status !== 'streaming') return
  state.updateMessage(threadId, messageId, {
    status: 'stopped',
    reasoningDone: true,
  })
  state.setToast({
    id: newId('toast'),
    title: translate('chat.replyStopped', state.language),
    description: translate('chat.partialKept', state.language),
    variant: 'default',
  })
}

function reasoningFor(
  snapshot: ChatSnapshot,
  searched: number,
  pagesRead: number,
  memoryCount: number,
  history: { turns: number; samples: string[] }
): ReasoningStep[] {
  const steps: ReasoningStep[] = [
    {
      id: 'understand',
      labelKey: 'chat.reasoning',
      detail: '理解问题、约束与期望输出，判断是否需要工具。',
      status: 'done',
    },
  ]
  if (snapshot.settings.deepResearch && searched > 0) {
    steps.push(
      {
        id: 'plan',
        labelKey: 'chat.deepResearch',
        detail: '拆解研究问题，生成检索与精读计划。',
        status: 'done',
      },
      {
        id: 'round1',
        labelKey: 'chat.searched',
        count: searched,
        detail: '第一轮检索：官方文档、基准页与社区讨论。',
        status: 'done',
      },
      {
        id: 'round2',
        labelKey: 'chat.searched',
        count: searched,
        detail: '第二轮交叉验证：对比冲突信息，保留可追溯来源。',
        status: 'done',
      }
    )
  } else if (searched > 0) {
    steps.push({
      id: 'search',
      labelKey: 'chat.searched',
      count: searched,
      detail: `检索并阅读 ${searched} 个本地模拟页面。`,
      status: 'done',
    })
  }
  if (pagesRead > 0) {
    steps.push({
      id: 'read-pages',
      labelKey: 'chat.pagesRead',
      count: pagesRead,
      detail: `阅读了 ${pagesRead} 个本地模拟页面正文（含请求中的 URL）。`,
      status: 'done',
    })
  }
  if (history.turns > 0) {
    steps.push({
      id: 'history',
      labelKey: 'chat.historyUsed',
      count: history.turns,
      detail: `携带 ${history.turns} 轮更早对话：${history.samples.join(' / ')}`,
      status: 'done',
    })
  }
  if (memoryCount > 0) {
    steps.push({
      id: 'memory',
      labelKey: 'chat.memoryUsed',
      count: memoryCount,
      detail: `按语义召回 ${memoryCount} 条长期记忆。`,
      status: 'done',
    })
  }
  steps.push({
    id: 'compose',
    labelKey: 'chat.messageDone',
    detail: '组织回答结构，保留可执行的下一步。',
    status: 'active',
  })
  return steps
}

function selectImageFixture(index = 0): { url: string; mime: string } {
  const ids = ['image-landscape', 'image-portrait', 'image-gif']
  const fixture = FIXTURES.find(
    (item) => item.id === (ids[index % ids.length] ?? 'image-landscape')
  )
  return {
    url: fixture?.url ?? '/llm-demo/fixtures/result-landscape.png',
    mime: fixture?.mime ?? 'image/png',
  }
}

function selectVideoFixture(index = 0): { url: string; mime: string } {
  const fixture = FIXTURES.find(
    (item) => item.id === (index > 0 ? 'video-portrait' : 'video-landscape')
  )
  return {
    url: fixture?.url ?? '/llm-demo/fixtures/video-landscape.mp4',
    mime: fixture?.mime ?? 'video/mp4',
  }
}

function selectAudioFixture(index = 0): { url: string; mime: string } {
  const fixture = FIXTURES.find(
    (item) => item.id === (index > 0 ? 'audio-instrumental' : 'audio-song')
  )
  return {
    url: fixture?.url ?? '/llm-demo/fixtures/song.mp3',
    mime: fixture?.mime ?? 'audio/mpeg',
  }
}

interface ReplyPlan {
  text: string
  reasoning: ReasoningStep[]
  artifacts: ArtifactRef[]
  meta: MessageMeta
  tokens: number
}

function buildArtifacts(
  prompt: string,
  snapshot: ChatSnapshot,
  admit: (tool: string, result: string) => boolean
): {
  artifacts: ArtifactRef[]
  skipped: string[]
  tools: string[]
  activeSkillIds: string[]
  skillNotes: string[]
} {
  const artifacts: ArtifactRef[] = []
  const skipped: string[] = []
  const tools: string[] = []
  const now = Date.now()
  const lower = prompt.toLowerCase()
  const activeSkills = snapshot.skills.filter((skill) => {
    if (snapshot.residentSkillId === skill.id) return true
    if (!snapshot.selectedSkillIds.includes(skill.id)) return false
    const trigger = skill.trigger.trim()
    return (
      trigger.length === 0 ||
      prompt.includes(trigger) ||
      prompt.includes(skill.name)
    )
  })
  const skillToolNames = new Set(activeSkills.flatMap((skill) => skill.tools))
  const wantsImage =
    /图片|海报|插画|封面|logo|配图/i.test(prompt) ||
    skillToolNames.has('生成图片') ||
    lower.includes('image')
  const explicitVideoGeneration =
    /生成[^。！？\n]{0,12}视频|视频[^。！？\n]{0,8}生成|再生成[^。！？\n]{0,8}视频|制作[^。！？\n]{0,8}视频(?!\s*(?:处理|编辑|拼接|截取|裁剪|转码|转换))|做[^。！？\n]{0,8}视频(?!\s*(?:处理|编辑|拼接|截取|裁剪|转码|转换))/i.test(
      prompt
    )
  const videoIsProcessingInput =
    !explicitVideoGeneration &&
    (Boolean(snapshot.mediaProcessing) ||
      /提取.*音轨|转.*音频|去声|静音|消音/i.test(prompt))
  const wantsVideo =
    !videoIsProcessingInput &&
    (/视频|短片|动画|运镜|分镜/i.test(prompt) ||
      skillToolNames.has('生成视频') ||
      lower.includes('video'))
  const wantsAudio =
    /音乐|歌曲|配音|语音|音频|播客/i.test(prompt) ||
    skillToolNames.has('生成音频') ||
    lower.includes('audio')
  const wantsDoc =
    /文档|表格|报告|ppt|word|excel|简历|纪要|txt|纯文本|文本文件/i.test(
      prompt
    ) || skillToolNames.has('生成文档')
  const wantsMindmap =
    /思维导图|脑图|大纲结构/.test(prompt) || skillToolNames.has('思维导图')
  const wantsChart =
    /图表|可视化|趋势|数据图/.test(prompt) || skillToolNames.has('图表')
  const wantsWeb =
    /网页|页面|html|落地页|原型/i.test(prompt) || skillToolNames.has('网页生成')
  const wantsMedia =
    /处理|截取|去声|提取.*音轨|格式转换|压缩|变速/.test(prompt) ||
    skillToolNames.has('音视频处理')

  const requestedCount = (max: number): number => {
    const match =
      /(\d+)\s*(?:张|个|条|段|首|份|幅)/.exec(prompt) ??
      /(?:count|number)\s*[:=]?\s*(\d+)/i.exec(prompt)
    const value = Number(match?.[1] ?? 1)
    return Math.max(1, Math.min(Number.isFinite(value) ? value : 1, max))
  }

  if (wantsImage) {
    if (
      snapshot.settings.imageGen &&
      admit('image-generation', '本地图片样例')
    ) {
      const count = requestedCount(snapshot.settings.imageGenMax)
      for (let index = 0; index < count; index += 1) {
        const fixture = selectImageFixture(index)
        artifacts.push({
          id: newId('artifact'),
          kind: 'image',
          title: `图片 ${index + 1} · 本地样例`,
          url: fixture.url,
          mime: fixture.mime,
          createdAt: now,
        })
      }
      tools.push('image-generation')
    } else if (!snapshot.settings.imageGen) {
      skipped.push('生成图片')
    }
  }
  if (wantsVideo) {
    if (
      snapshot.settings.videoGen &&
      admit('video-generation', '本地视频样例')
    ) {
      const count = requestedCount(snapshot.settings.videoGenMax)
      for (let index = 0; index < count; index += 1) {
        const fixture = selectVideoFixture(index)
        artifacts.push({
          id: newId('artifact'),
          kind: 'video',
          title: `视频 ${index + 1} · 本地样例`,
          url: fixture.url,
          mime: fixture.mime,
          createdAt: now,
        })
      }
      tools.push('video-generation')
    } else if (!snapshot.settings.videoGen) {
      skipped.push('生成视频')
    }
  }
  if (wantsAudio) {
    if (
      snapshot.settings.audioGen &&
      admit('audio-generation', '本地音频样例')
    ) {
      const count = requestedCount(snapshot.settings.audioGenMax)
      for (let index = 0; index < count; index += 1) {
        const fixture = selectAudioFixture(index)
        artifacts.push({
          id: newId('artifact'),
          kind: 'audio',
          title: `音频 ${index + 1} · 本地样例`,
          url: fixture.url,
          mime: fixture.mime,
          createdAt: now,
        })
      }
      tools.push('audio-generation')
    } else if (!snapshot.settings.audioGen) {
      skipped.push('生成音频')
    }
  }
  if (
    wantsDoc &&
    snapshot.settings.docGen &&
    admit('document-generation', '本地文档样例')
  ) {
    const fixtureId = pickDocFixture(prompt)
    const fixture = FIXTURES.find((item) => item.id === fixtureId)
    if (fixture) {
      const format = fixtureId.replace('doc-', '')
      artifacts.push({
        id: newId('artifact'),
        kind: 'document',
        title: '文档 · 本地样例',
        url: fixture.url,
        mime: fixture.mime,
        createdAt: now,
        payload: {
          type: 'document',
          title: `本地示例文档 · ${format.toUpperCase()}`,
          format: format as 'docx' | 'pptx' | 'txt' | 'xlsx',
          url: fixture.url,
          mime: fixture.mime,
          bytes: fixture.bytes,
        },
      })
    }
    tools.push('document-generation')
  } else if (wantsDoc && !snapshot.settings.docGen) {
    skipped.push('生成文档')
  }
  if (
    wantsMindmap &&
    snapshot.settings.mindmap &&
    admit('mindmap', '本地思维导图样例')
  ) {
    artifacts.push({
      id: newId('artifact'),
      kind: 'mindmap',
      title: '思维导图',
      createdAt: now,
      payload: { type: 'mindmap', root: mindmapFromPrompt(prompt) },
    })
    tools.push('mindmap')
  } else if (wantsMindmap && !snapshot.settings.mindmap) {
    skipped.push('思维导图')
  }
  if (wantsChart && snapshot.settings.chart && admit('chart', '本地图表样例')) {
    artifacts.push({
      id: newId('artifact'),
      kind: 'chart',
      title: '图表',
      createdAt: now,
      payload: createDemoChartPayload(prompt),
    })
    tools.push('chart')
  } else if (wantsChart && !snapshot.settings.chart) {
    skipped.push('图表')
  }
  if (wantsWeb && snapshot.settings.webGen && admit('web', '本地网页样例')) {
    artifacts.push({
      id: newId('artifact'),
      kind: 'web',
      title: '网页',
      createdAt: now,
      payload: { type: 'web', title: 'Web preview', html: '' },
    })
    tools.push('web')
  } else if (wantsWeb && !snapshot.settings.webGen) {
    skipped.push('网页生成')
  }
  if (
    wantsMedia &&
    snapshot.settings.mediaProcess &&
    snapshot.mediaProcessing &&
    admit('media-processing', '本地媒体处理样例')
  ) {
    const plan = snapshot.mediaProcessing
    let kind: 'image' | 'video' | 'audio' = 'video'
    if (plan.mime.startsWith('audio/')) kind = 'audio'
    if (plan.mime.startsWith('image/')) kind = 'image'
    artifacts.push({
      id: newId('artifact'),
      kind,
      title: plan.title,
      url: plan.url,
      mime: plan.mime,
      createdAt: now,
    })
    tools.push('media-processing')
  } else if (wantsMedia && !snapshot.settings.mediaProcess) {
    skipped.push('音视频处理')
  } else if (wantsMedia && !snapshot.mediaProcessing) {
    skipped.push('音视频处理参数确认')
  }
  return {
    artifacts,
    skipped,
    tools,
    activeSkillIds: activeSkills.map((skill) => skill.id),
    skillNotes: activeSkills.map(
      (skill) => `${skill.name}：${skill.content.slice(0, 80)}`
    ),
  }
}

function pickDocFixture(prompt: string): string {
  if (/ppt|演示|幻灯片/i.test(prompt)) return 'doc-pptx'
  if (/word|报告|简历|纪要|公文/i.test(prompt)) return 'doc-docx'
  if (/txt|纯文本|日志/i.test(prompt)) return 'doc-txt'
  return 'doc-xlsx'
}

function mindmapFromPrompt(prompt: string) {
  const topic = prompt.slice(0, 18) || 'Working plan'
  return {
    id: 'root',
    label: topic,
    children: [
      {
        id: 'goal',
        label: '目标与边界',
        children: [
          { id: 'goal-1', label: '成功标准' },
          { id: 'goal-2', label: '非目标' },
        ],
      },
      {
        id: 'steps',
        label: '执行步骤',
        children: [
          { id: 'step-1', label: '收集信息' },
          { id: 'step-2', label: '产出初稿' },
          { id: 'step-3', label: '验证结果' },
        ],
      },
      {
        id: 'risks',
        label: '风险与依赖',
        children: [
          { id: 'risk-1', label: '素材缺口' },
          { id: 'risk-2', label: '时间成本' },
        ],
      },
    ],
  }
}

function answerFor(
  prompt: string,
  modelId: string,
  snapshot: ChatSnapshot,
  attachments: AttachmentRef[],
  searched: number,
  memoryCount: number,
  skipped: string[],
  history: { turns: number; samples: string[] }
): string {
  const model = MODELS.find((item) => item.id === modelId)
  const name = model?.name ?? 'AI'
  const intro =
    snapshot.speed === 'turbo'
      ? `我按高速档处理了这个请求，先给出可执行结论。`
      : `我先给出可执行结论，再说明依据与下一步。`
  const attachmentLine =
    attachments.length > 0
      ? `\n\n本轮附带 ${attachments.length} 个本地文件：${attachments.map((item) => item.name).join('、')}。文件不会上传；可读取的文档正文及处理结果见本地文档上下文。`
      : ''
  const searchLine =
    searched > 0
      ? `\n\n**检索摘要**：本轮检索了 ${searched} 个模拟页面，保留 3 条可追溯引用。`
      : ''
  const memoryLine =
    memoryCount > 0
      ? `\n\n**记忆命中**：参考了 ${memoryCount} 条长期记忆（${snapshot.memories
          .slice(0, memoryCount)
          .map((memory) => memory.content.slice(0, 18))
          .join('；')}），回答会优先贴合你的偏好。`
      : ''
  const historyLine =
    history.turns > 0
      ? `\n\n**延续上下文**：参考了更早的 ${history.turns} 轮对话，保持称呼与目标一致。`
      : ''
  const skippedLine =
    skipped.length > 0
      ? `\n\n**未启用能力**：${skipped.join('、')} 当前在高级设置中关闭；需要时打开开关即可，不会影响本次回答的其他部分。`
      : ''
  const isGreeting = /^(你好|hi|hello|嗨)[!！。.\s]*$/i.test(prompt.trim())
  if (isGreeting) {
    return `你好！我是 ${name}。${intro}\n\n这个原型把对话、图片、视频、音频、技能、记忆与产物都放在同一个本地工作台里。你可以直接说需求，例如：\n\n- 「写一份新品发布计划，并生成一张横向海报」\n- 「把这段描述做成 16:9 的 5 秒视频分镜」\n- 「分析这份数据，画一张趋势图」\n\n所有生成结果都是本地模拟，不会产生真实费用。${attachmentLine}${skippedLine}`
  }
  const asksForDebounce =
    /debounce|防抖/i.test(prompt) &&
    /(写|实现|生成|代码|函数|write|implement|function|code)/i.test(prompt)
  if (asksForDebounce) {
    const codeBlock = [
      '```ts',
      'export function debounce<Args extends unknown[]>(',
      '  fn: (...args: Args) => void,',
      '  wait = 300',
      ') {',
      '  let timer: ReturnType<typeof setTimeout> | undefined',
      '  return (...args: Args) => {',
      '    if (timer) clearTimeout(timer)',
      '    timer = setTimeout(() => fn(...args), wait)',
      '  }',
      '}',
      '',
      'const saveDraft = debounce((value: string) => {',
      "  console.log('saved', value)",
      '}, 300)',
      '',
      "saveDraft('draft-1')",
      "saveDraft('draft-2')",
      '```',
    ].join('\n')
    return `${intro}\n\n下面是一个可直接复制的 TypeScript 防抖实现。代码由本地规则提供，不会调用真实模型。\n\n${codeBlock}\n\n**要点**\n\n- 每次调用都会重置计时器，只有最后一次调用会在 \`wait\` 毫秒后执行。\n- 泛型 \`Args\` 保留了原函数的参数类型。\n- 取消逻辑保持简单；如需组件卸载时清理，可在返回函数上补充 \`cancel\`。${searchLine}${historyLine}${memoryLine}${attachmentLine}${skippedLine}\n\n当前是本地演示环境，以上内容由规则生成。`
  }
  const title = prompt.trim().slice(0, 42)
  const steps =
    snapshot.settings.deepResearch && searched > 0
      ? `1. **界定问题**：把「${title}」拆成目标、受众与验收标准。\n2. **交叉验证**：对关键事实做两轮检索，冲突处保留来源。\n3. **形成结论**：先给判断，再展开证据与限制。\n4. **下一步**：列出 3 个可立即执行的动作。`
      : `1. **先确认目标**：把「${title}」转成一个可验收的结果。\n2. **拆解路径**：先做最小可用版本，再补细节。\n3. **检查边界**：标出素材、时间与依赖风险。\n4. **给出下一步**：今天就能开始的第一件事。`
  return `${intro}\n\n针对「${title}」，我建议这样推进：\n\n${steps}${searchLine}${historyLine}${memoryLine}${attachmentLine}\n\n**一个可执行的起点**\n\n先写出一页 brief：目标读者、唯一行动、必须出现的信息、明确不做什么。然后把第一版限制在 30 分钟内完成，再根据反馈迭代。\n\n**注意**\n\n当前是本地演示环境，以上内容由规则生成，没有调用真实模型；涉及价格、政策或医疗等高风险信息时，请以真实来源为准。${skippedLine}`
}

export function tokenEstimate(text: string): number {
  return Math.ceil(text.length * 1.6)
}

function textChunks(text: string, threshold: number): string[] {
  const size = Math.max(1, Math.floor(threshold / 1.6))
  const chunks: string[] = []
  for (let index = 0; index < text.length; index += size) {
    chunks.push(text.slice(index, index + size))
  }
  return chunks
}

function relevanceTerms(prompt: string): string[] {
  const words = prompt.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  const stopWords = new Set([
    'the',
    'and',
    'for',
    'with',
    'this',
    'that',
    'what',
    'when',
    'where',
    'which',
    'who',
    'why',
    'how',
    'is',
    'are',
    'was',
    'were',
    'has',
    'have',
    'from',
    'into',
    'about',
    'please',
    '记住',
    '我的',
    '是什么',
  ])
  const terms = [
    ...new Set(
      words.flatMap((word) => {
        if (/\p{Script=Han}/u.test(word)) {
          return Array.from(
            { length: Math.max(0, word.length - 1) },
            (_, index) => word.slice(index, index + 2)
          )
        }
        return word.length > 2 && !stopWords.has(word) ? [word] : []
      })
    ),
  ]
  return terms.filter((term) => !stopWords.has(term))
}

function relatedSourceTexts<T extends { text: string }>(
  prompt: string,
  sources: T[]
): T[] {
  const terms = relevanceTerms(prompt)
  return sources
    .map((source) => ({
      source,
      score: terms.filter((term) => source.text.toLowerCase().includes(term))
        .length,
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((entry) => {
      const text = entry.source.text
      const positions = terms
        .map((term) => text.toLowerCase().indexOf(term))
        .filter((index) => index >= 0)
      const start = Math.max(0, Math.min(...positions) - 80)
      return { ...entry.source, text: text.slice(start, start + 1562) }
    })
}

function relatedSnippets(
  prompt: string,
  sources: RecallSnippet[]
): RecallSnippet[] {
  return relatedSourceTexts(prompt, sources)
}

function recallText(sources: RecallSnippet[]): string {
  return sources
    .map((source) => `${source.source}:${source.label}\n${source.text}`)
    .join('\n')
}

function boundRecall(sources: RecallSnippet[]): RecallSnippet[] {
  const used: RecallSnippet[] = []
  for (const [index, source] of sources.entries()) {
    const entry = { ...source, text: '' }
    const remaining = Math.floor(
      (2500 - tokenEstimate(recallText([...used, entry]))) /
        (1.6 * (sources.length - index))
    )
    if (remaining <= 0) continue
    entry.text = source.text.slice(0, remaining)
    used.push(entry)
  }
  return used
}

function planReply(
  prompt: string,
  modelId: string,
  snapshot: ChatSnapshot,
  attachments: AttachmentRef[],
  history: { turns: number; samples: string[] }
): ReplyPlan {
  const settings = snapshot.settings
  const budget = Math.max(
    0,
    Number.isFinite(settings.taskBudget) ? settings.taskBudget : 0
  )
  const loopLimit = Math.max(
    0,
    Number.isFinite(settings.maxToolLoops)
      ? Math.floor(settings.maxToolLoops)
      : 0
  )
  const samples = [...history.samples]
  const promptCost = tokenEstimate(prompt)
  const inputLimit = Math.min(budget, settings.maxSubmitTokens)
  while (
    samples.length > 0 &&
    promptCost + tokenEstimate(samples.join('\n')) > inputLimit
  ) {
    samples.shift()
  }
  const carried = { turns: samples.length, samples }
  let spent = promptCost + tokenEstimate(samples.join('\n'))
  let budgetStop = spent > inputLimit
  let toolLimitStop = false
  const tools: string[] = []
  const toolResults: NonNullable<
    NonNullable<MessageMeta['snapshot']>['context']
  >['toolResults'] = []
  const admit = (tool: string, result: string, optimize = true): boolean => {
    if (budgetStop || toolLimitStop) return false
    if (tools.length >= loopLimit) {
      toolLimitStop = true
      return false
    }
    const chunks =
      optimize && settings.contextOptimize
        ? textChunks(result, settings.toolThreshold)
        : [result]
    const usedChunks =
      settings.contextOptimize && chunks.length > 1
        ? [0]
        : chunks.map((_, index) => index)
    const cost = tokenEstimate(
      usedChunks.map((index) => chunks[index]).join('')
    )
    while (samples.length > 0 && spent + cost > inputLimit) {
      const previousCost = tokenEstimate(samples.join('\n'))
      samples.shift()
      spent -= previousCost - tokenEstimate(samples.join('\n'))
      carried.turns = samples.length
    }
    if (spent + cost > inputLimit) {
      budgetStop = true
      return false
    }
    spent += cost
    tools.push(tool)
    toolResults.push({ tool, chunks, usedChunks })
    return true
  }
  let searched = 0
  if (settings.webSearch && admit('web-search', `本地检索样例：${prompt}`)) {
    searched = Math.max(
      0,
      Math.min(settings.maxSearches, settings.deepResearch ? 12 : 3)
    )
  }
  const urls = prompt.match(/https?:\/\/\S+/g) ?? []
  const pageCandidates = Math.min(searched, 3) + urls.length
  const pagesRead =
    settings.pageRead &&
    pageCandidates > 0 &&
    admit('page-read', `本地页面摘录：${urls.join('；') || prompt}`)
      ? pageCandidates
      : 0
  const memoryCandidates = settings.longTermMemory
    ? snapshot.memories.slice(0, 3)
    : []
  const memories =
    memoryCandidates.length > 0 &&
    admit(
      'memory',
      memoryCandidates.map((memory) => memory.content).join('\n'),
      false
    )
      ? memoryCandidates
      : []
  const historySources = settings.historyRecall
    ? (snapshot.recallHistory ?? [])
    : []
  const historyCandidates = relatedSnippets(prompt, historySources)
  const recalledHistory =
    historyCandidates.length > 0 &&
    admit('history-recall', recallText(historyCandidates), false)
      ? historyCandidates
      : []
  const autoCandidates = settings.autoRecall
    ? relatedSnippets(prompt, [
        ...historySources,
        ...(snapshot.documents ?? []).flatMap((document) =>
          textChunks(document.text, settings.docThreshold).map(
            (text, index): RecallSnippet => ({
              source: 'document',
              sourceId: document.id,
              label: `${document.name} / ${index + 1}`,
              text,
            })
          )
        ),
        ...(settings.longTermMemory ? snapshot.memories : []).map(
          (memory): RecallSnippet => ({
            source: 'memory',
            sourceId: memory.id,
            label: memory.id,
            text: memory.content,
          })
        ),
      ])
    : []
  const bounded = boundRecall(autoCandidates)
  const recalledAuto =
    bounded.length > 0 && admit('auto-recall', recallText(bounded), false)
      ? bounded
      : []
  const crossCandidates = settings.crossChatRecall
    ? relatedSourceTexts(prompt, snapshot.crossThreadSamples ?? []).filter(
        (sample) => sample.threadId !== snapshot.historyThreadId
      )
    : []
  const crossSamples =
    crossCandidates.length > 0 &&
    admit(
      'cross-chat',
      crossCandidates
        .map((sample) => `${sample.threadTitle}\n${sample.text}`)
        .join('\n')
    )
      ? crossCandidates
      : []
  const skillCandidates = snapshot.skills.filter(
    (skill) =>
      snapshot.residentSkillId === skill.id ||
      (snapshot.selectedSkillIds.includes(skill.id) &&
        (!skill.trigger.trim() ||
          prompt.includes(skill.trigger.trim()) ||
          prompt.includes(skill.name)))
  )
  const skills =
    skillCandidates.length > 0 &&
    admit(
      'skills',
      skillCandidates.map((skill) => skill.content).join('\n'),
      false
    )
      ? skillCandidates
      : []
  const documents: NonNullable<
    NonNullable<MessageMeta['snapshot']>['context']
  >['documents'] = []
  const documentNotes: string[] = []
  for (const attachment of attachments) {
    if (attachment.kind !== 'document' && attachment.kind !== 'text') continue
    const source = snapshot.documents?.find(
      (document) => document.id === (attachment.assetId ?? attachment.id)
    )
    if (!source) {
      documentNotes.push(
        `${attachment.name}：尚无可读取正文，未伪造分块或摘要。`
      )
      continue
    }
    const chunks = settings.contextOptimize
      ? textChunks(source.text, settings.docThreshold)
      : [source.text]
    const matching = chunks.findIndex((chunk) =>
      prompt
        .split(/\s+/)
        .some((word) => word.length > 2 && chunk.includes(word))
    )
    const usedChunks =
      settings.contextOptimize && chunks.length > 1
        ? [Math.max(0, matching)]
        : chunks.map((_, index) => index)
    const selected = usedChunks.map((index) => chunks[index]).join('\n')
    if (
      !admit(
        chunks.length > 1 ? 'context-chunks' : 'document-read',
        selected,
        false
      )
    ) {
      break
    }
    documents.push({ id: source.id, name: source.name, chunks, usedChunks })
    documentNotes.push(
      `${source.name}：${chunks.length} 个实际正文块，使用第 ${usedChunks.map((index) => index + 1).join('、')} 块。\n${selected.slice(0, 160)}`
    )
    if (settings.docSummary && chunks.length > 1) {
      const cacheKey = documentSummaryKey({
        documentId: source.id,
        text: source.text,
        threshold: settings.docThreshold,
        optimize: settings.contextOptimize,
      })
      const cached = readDocumentSummary(cacheKey)
      if (cached) {
        documentNotes.push(`文档摘要（已保存，复用）：${cached}`)
      } else {
        const summary = chunks[0].slice(0, 160)
        if (admit('document-summary', summary)) {
          saveDocumentSummary(cacheKey, summary)
          documentNotes.push(`文档摘要（本地摘录，已保存）：${summary}`)
        }
      }
    }
  }
  const effective = { ...snapshot, memories, skills }
  const { artifacts, skipped, activeSkillIds, skillNotes } = buildArtifacts(
    prompt,
    effective,
    admit
  )
  const reasoning = reasoningFor(
    effective,
    searched,
    pagesRead,
    memories.length,
    carried
  )
  let finalText = answerFor(
    prompt,
    modelId,
    effective,
    attachments,
    searched,
    memories.length,
    skipped,
    carried
  )
  if (skillNotes.length > 0) {
    finalText += `\n\n**已启用技能**\n\n${skillNotes.map((note) => `- ${note}`).join('\n')}`
  }
  if (documentNotes.length > 0) {
    finalText += `\n\n**本地文档上下文**\n${documentNotes.join('\n')}`
  }
  if (crossSamples.length > 0) {
    finalText += `\n\n**跨对话参考**\n${crossSamples
      .map(
        (sample) =>
          `- 《${sample.threadTitle}》${sample.label}：${sample.text.slice(0, 140)}`
      )
      .join('\n')}`
  }
  if (recalledHistory.length > 0) {
    finalText += `\n\n**回溯更早对话**\n${recalledHistory
      .map((snippet) => `- ${snippet.text}`)
      .join('\n')}`
  }
  if (recalledAuto.length > 0) {
    finalText += `\n\n**自动召回**\n${recalledAuto
      .map((snippet) => `- ${snippet.label}：${snippet.text}`)
      .join('\n')}`
  }
  const outputLimit = Math.max(0, Math.floor((budget - spent) / 1.2))
  if (finalText.length > outputLimit) {
    finalText = finalText.slice(0, outputLimit)
    budgetStop = true
  }
  const usage = Math.min(budget, spent + Math.ceil(finalText.length * 1.2))
  if (budgetStop) finalText += '\n\n…（已达到单次任务预算，保留已有部分）'
  if (toolLimitStop) {
    finalText += '\n\n…（已达到工具循环上限，保留已完成步骤与产物）'
  }
  const meta: MessageMeta = {
    searched,
    pagesRead,
    tools,
    memoryIds: memories.map((memory) => memory.id),
    skillIds: activeSkillIds,
    usedHistory: carried.turns,
    historySamples: [...carried.samples],
    channel: snapshot.channel,
    deepResearch: settings.deepResearch && searched > 0,
    usage,
    simulated: true,
    docTruncated: documents.some(
      (document) => document.usedChunks.length < document.chunks.length
    ),
    docChunks: documents.reduce(
      (sum, document) => sum + document.chunks.length,
      0
    ),
    budgetStop,
    toolLimitStop,
    snapshot: {
      settings: { ...settings },
      memories: snapshot.memories.map((memory) => ({ ...memory })),
      selectedSkillIds: [...snapshot.selectedSkillIds],
      residentSkillId: snapshot.residentSkillId,
      speed: snapshot.speed,
      channel: snapshot.channel,
      skills: snapshot.skills.map((skill) => ({
        ...skill,
        tools: [...skill.tools],
      })),
      otherThreadSamples: [...snapshot.otherThreadSamples],
      crossThreadSamples: (snapshot.crossThreadSamples ?? []).map((sample) => ({
        ...sample,
      })),
      history: { turns: carried.turns, samples: [...carried.samples] },
      historyThreadId: snapshot.historyThreadId,
      recallHistory: (snapshot.recallHistory ?? []).map((record) => ({
        ...record,
      })),
      documents: (snapshot.documents ?? [])
        .filter(
          (document) =>
            settings.autoRecall ||
            attachments.some(
              (attachment) =>
                document.id === (attachment.assetId ?? attachment.id)
            )
        )
        .map((document) => ({ ...document })),
      request: {
        requestId: snapshot.request?.requestId,
        prompt,
        modelId,
        attachments: attachments.map((attachment) => ({ ...attachment })),
      },
      language: snapshot.language ?? 'zhCN',
      context: {
        history: { turns: carried.turns, samples: [...carried.samples] },
        recall: {
          history: recalledHistory,
          candidates: autoCandidates,
          used: recalledAuto,
          tokens: tokenEstimate(recallText(recalledAuto)),
        },
        memories: memories.map((memory) => ({ ...memory })),
        skills: skills.map((skill) => ({
          id: skill.id,
          name: skill.name,
          content: skill.content,
        })),
        documents,
        toolResults,
      },
    },
  }
  return { text: finalText, reasoning, artifacts, meta, tokens: usage }
}

export function historyFor(
  thread: ChatThread | undefined,
  settings: SettingsState,
  excludeLatestUser = false
): { turns: number; samples: string[] } {
  if (!thread || !settings.carryHistory) return { turns: 0, samples: [] }
  let currentIndex = thread.messages.length
  if (excludeLatestUser) {
    for (let index = thread.messages.length - 1; index >= 0; index -= 1) {
      if (thread.messages[index]?.role === 'user') {
        currentIndex = index
        break
      }
    }
  }
  const messages = thread.messages.slice(0, Math.max(0, currentIndex))
  const rounds: string[] = []
  for (const message of messages) {
    if (message.role === 'user') rounds.push(`user: ${message.content}`)
    else if (rounds.length > 0 && message.content) {
      rounds[rounds.length - 1] += `\nassistant: ${message.content}`
    }
  }
  const automatic = settings.historyRecall ? 2 : 10
  const limit =
    settings.recentTurns === 'auto' ? automatic : Number(settings.recentTurns)
  const turns = Math.max(
    0,
    Math.min(
      Number.isFinite(limit) ? Math.floor(limit) : automatic,
      rounds.length
    )
  )
  return { turns, samples: turns > 0 ? rounds.slice(-turns) : [] }
}

function nextChatFailure(flags: DemoFlags): {
  flag: 'failNextChat' | 'timeoutNextChat' | 'disconnectNextChat'
  kind: 'fail' | 'timeout' | 'disconnect'
} | null {
  if (flags.failNextChat) {
    return { flag: 'failNextChat', kind: 'fail' }
  }
  if (flags.timeoutNextChat) {
    return { flag: 'timeoutNextChat', kind: 'timeout' }
  }
  if (flags.disconnectNextChat) {
    return { flag: 'disconnectNextChat', kind: 'disconnect' }
  }
  return null
}

const CHAT_FAILURE_KEYS = {
  fail: { detail: 'chat.failDetail', title: 'chat.replyFailed' },
  timeout: { detail: 'chat.timeoutDetail', title: 'chat.replyTimedOut' },
  disconnect: {
    detail: 'chat.disconnectDetail',
    title: 'chat.replyDisconnected',
  },
} as const

const autoMemoryRequests = new Set<string>()

export function resetAutoMemoryRequestGuard(): void {
  autoMemoryRequests.clear()
}

function autoMemoryContent(prompt: string): string | null {
  const chinese =
    /(?:请|帮我)?记住(?:一下|住)?(?:我的)?[：:，,\s]*(.+)/.exec(prompt)?.[1] ??
    /记住(?:我)?[：:，,\s]*(.+)/.exec(prompt)?.[1]
  const english =
    /remember(?:\s+that)?(?:\s+my)?\s+(.+)/i.exec(prompt)?.[1] ?? null
  const raw = (chinese ?? english)?.trim().replace(/[。.!！?？]+$/u, '')
  if (!raw || raw.length < 3) return null
  return raw.slice(0, 200)
}

function autoMemoryCategory(content: string): string {
  if (/偏好|喜欢|习惯|prefer|favorite/i.test(content)) return '偏好'
  if (/工作|职业|项目|job|work/i.test(content)) return '工作'
  return '自动记忆'
}

function applyAutoMemory(
  state: ReturnType<typeof useDemoStore.getState>,
  requestId: string,
  prompt: string,
  settings: SettingsState,
  epoch: number
): void {
  if (!settings.longTermMemory) return
  if (state.epoch !== epoch) return
  const content = autoMemoryContent(prompt)
  if (!content || autoMemoryRequests.has(requestId)) return
  if (state.memories.some((memory) => memory.content === content)) return
  const now = Date.now()
  state.addMemory({
    id: newId('memory'),
    category: autoMemoryCategory(content),
    content,
    createdAt: now,
    updatedAt: now,
    source: 'auto',
  })
  autoMemoryRequests.add(requestId)
}

export function resumeInterruptedChats(): void {
  const state = useDemoStore.getState()
  for (const thread of state.threads) {
    for (const message of thread.messages) {
      if (message.status === 'streaming') {
        state.updateMessage(thread.id, message.id, {
          status: 'stopped',
          reasoningDone: true,
        })
      }
    }
  }
}

export function runAssistantReply(
  threadId: string,
  prompt: string,
  modelId: string,
  attachments: AttachmentRef[],
  snapshot: ChatSnapshot
): string {
  const state = useDemoStore.getState()
  const threadBefore = state.threads.find((item) => item.id === threadId)
  const frozen = restoreChatSnapshot(snapshot)
  if (snapshot.historyThreadId && snapshot.historyThreadId !== threadId) {
    frozen.recallHistory = []
  }
  const request = frozen.request ?? {
    prompt,
    modelId,
    attachments: attachments.map((attachment) => ({ ...attachment })),
  }
  prompt = request.prompt
  modelId = request.modelId
  attachments = request.attachments
  const requestId = request.requestId ?? `${threadId}:${prompt}`
  const requestLanguage = frozen.language ?? state.language ?? 'zhCN'
  const plan = planReply(
    prompt,
    modelId,
    frozen,
    attachments,
    snapshot.historyThreadId && snapshot.historyThreadId !== threadId
      ? { turns: 0, samples: [] }
      : (snapshot.history ?? historyFor(threadBefore, frozen.settings, true))
  )
  const messageId = newId('msg')
  const epoch = state.epoch
  const assistant: ChatMessage = {
    id: messageId,
    role: 'assistant',
    content: '',
    createdAt: Date.now(),
    status: 'streaming',
    reasoning: plan.reasoning,
    reasoningDone: false,
    attachments: [],
    modelId,
    tokens: 0,
    meta: plan.meta,
  }
  state.addMessage(threadId, assistant)
  const stepDelay = state.flags.slowNetwork
    ? 70
    : Math.max(8, Math.round(24 - (frozen.channelLatency ?? 2) * 2))
  const chunk = 4
  const startedAt = Date.now()
  const timer = window.setInterval(() => {
    const current = useDemoStore.getState()
    const thread = current.threads.find((item) => item.id === threadId)
    const message = thread?.messages.find((item) => item.id === messageId)
    if (!message || message.status !== 'streaming' || current.epoch !== epoch) {
      window.clearInterval(timer)
      runs.delete(messageId)
      return
    }
    const failure = nextChatFailure(current.flags)
    if (failure) {
      window.clearInterval(timer)
      runs.delete(messageId)
      const failureKeys = CHAT_FAILURE_KEYS[failure.kind]
      const failureText = translate(failureKeys.detail, requestLanguage)
      current.updateMessage(threadId, messageId, {
        status: 'error',
        error: failureText,
        reasoningDone: true,
      })
      current.setFlag(failure.flag, false)
      current.setToast({
        id: newId('toast'),
        title: translate(failureKeys.title, requestLanguage),
        description: failureText,
        variant: 'error',
      })
      return
    }
    const elapsed = Math.max(0, Date.now() - startedAt)
    const ticks = Math.max(1, Math.floor(elapsed / stepDelay))
    const index = Math.min(plan.text.length, ticks * chunk)
    const next = plan.text.slice(0, index)
    current.updateMessage(threadId, messageId, {
      content: next,
      tokens: Math.round(next.length * 1.2),
    })
    if (index >= plan.text.length) {
      window.clearInterval(timer)
      runs.delete(messageId)
      const latestState = useDemoStore.getState()
      const latestThread = latestState.threads.find(
        (item) => item.id === threadId
      )
      const latest = latestThread?.messages.find(
        (item) => item.id === messageId
      )
      if (
        !latest ||
        latest.status !== 'streaming' ||
        latestState.epoch !== epoch
      ) {
        return
      }
      const completed = !plan.meta.budgetStop && !plan.meta.toolLimitStop
      latestState.updateMessage(threadId, messageId, {
        status: completed ? 'done' : 'stopped',
        content: plan.text,
        artifacts: plan.artifacts,
        reasoningDone: true,
        tokens: plan.tokens,
        reasoning: plan.reasoning.map((step) => ({ ...step, status: 'done' })),
      })
      if (completed) {
        applyAutoMemory(latestState, requestId, prompt, frozen.settings, epoch)
      }
      registerArtifactTasks(plan.artifacts, prompt, frozen.channel)
      if (plan.meta.budgetStop) {
        const language = latestState.language ?? 'zhCN'
        latestState.setToast({
          id: newId('toast'),
          title: translate('task.budgetTitle', language),
          description: translate('task.budgetDesc', language),
          variant: 'error',
        })
      }
    }
  }, stepDelay)
  runs.set(messageId, { timer, epoch, messageId, threadId })
  return messageId
}

function selectTaskModel(
  kind: 'image' | 'video' | 'audio',
  prompt: string
): (typeof MODELS)[number] | undefined {
  const models = MODELS.filter((model) => model.category === kind)
  if (kind === 'video') {
    return (
      models.find((model) => VIDEO_MODEL_CONFIGS[model.id]?.flow === 'text') ??
      models[0]
    )
  }
  if (kind === 'audio') {
    let desired: 'clone' | 'music' | 'tts' = 'tts'
    if (/克隆|音色|voice|clone/i.test(prompt)) desired = 'clone'
    else if (/音乐|歌曲|歌词|music|song/i.test(prompt)) desired = 'music'
    if (desired === 'clone') {
      return (
        models.find((model) => AUDIO_MODEL_CONFIGS[model.id]?.clone) ??
        models[0]
      )
    }
    return (
      models.find((model) => AUDIO_MODEL_CONFIGS[model.id]?.kind === desired) ??
      models[0]
    )
  }
  return models[0]
}

function registerArtifactTasks(
  artifacts: ArtifactRef[],
  prompt: string,
  channel: string
): void {
  const state = useDemoStore.getState()
  for (const artifact of artifacts) {
    if (
      artifact.kind !== 'image' &&
      artifact.kind !== 'video' &&
      artifact.kind !== 'audio'
    ) {
      continue
    }
    const model = selectTaskModel(artifact.kind, prompt)
    if (!model) continue
    const now = Date.now()
    state.addTask({
      id: newId('task'),
      category: artifact.kind,
      modelId: model.id,
      modelName: model.name,
      prompt,
      status: 'succeeded',
      progress: 100,
      createdAt: now,
      finishedAt: now,
      params: { channel, source: 'chat' },
      materials: [],
      artifact,
      attempts: [
        {
          id: newId('attempt'),
          index: 0,
          status: 'succeeded',
          startedAt: now,
          finishedAt: now,
        },
      ],
      activeAttempt: 0,
      charged: false,
    })
  }
}

export interface ComparisonResult {
  modelId: string
  name: string
  text: string
  tokens: number
}

export function buildComparison(
  prompt: string,
  modelIds: string[]
): ComparisonResult[] {
  const snapshot = takeSnapshot()
  return modelIds.map((modelId) => {
    const model = MODELS.find((item) => item.id === modelId)
    const plan = planReply(prompt, modelId, snapshot, [], {
      turns: 0,
      samples: [],
    })
    return {
      modelId,
      name: model?.name ?? modelId,
      text: plan.text,
      tokens: plan.tokens,
    }
  })
}
