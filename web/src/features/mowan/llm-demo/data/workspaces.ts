import type { DemoLanguage, MessageKey } from '../i18n/messages'
import publicInspirations from './public-inspirations.json'
import sourceAgents from './source-agents.json'

const LOCALES = {
  en: 'en-US',
  zhCN: 'zh-CN',
  zhTW: 'zh-TW',
  fr: 'fr-FR',
  ru: 'ru-RU',
  ja: 'ja-JP',
  vi: 'vi-VN',
} as const

// Public catalog, not an assertion about the reference account's visibility.
export const AGENTS = sourceAgents
  .filter((agent) => !agent.conditionalHidden)
  .sort((a, b) => Number(b.sortWeight ?? 0) - Number(a.sortWeight ?? 0))
export function agentText(
  agent: (typeof AGENTS)[number],
  language: DemoLanguage
) {
  const value = agent.translations[LOCALES[language]]
  return {
    name: value?.name || agent.name,
    description: value?.description || agent.description,
  }
}
export const GALLERY_CATEGORIES = Array.from(
  { length: 14 },
  (_, index) => `gallery.category${index}` as MessageKey
)
export const AGENT_STAGES = [
  'agents.research',
  'agents.outline',
  'agents.copy',
  'agents.generate',
] as const
export const AGENT_STAGE_BRIEFS = [
  'agents.researchBrief',
  'agents.outlineBrief',
  'agents.copyBrief',
  'agents.generateBrief',
] as const

export function agentStages(id: string): readonly MessageKey[] {
  if (id === 'baogaoyandu') {
    return [
      'agents.parse',
      'agents.plan',
      'agents.extract',
      'agents.verify',
      'agents.compose',
    ]
  }
  if (id === 'shipincehuas2') {
    return [
      'agents.requirements',
      'agents.framework',
      'agents.chapters',
      'agents.export',
    ]
  }
  if (id === 'gushis2') {
    return [
      'agents.stock',
      'agents.framework',
      'agents.sections',
      'agents.export',
    ]
  }
  return AGENT_STAGES
}

export interface InspirationSample {
  id: string
  title: string
  prompt: string
  tags: string[]
  category: number
  type: 'image' | 'video' | 'canvas'
  cover: string
  mediaUrl?: string
  modelId: string
  params: Record<string, string>
  paid: boolean
  imageRatio?: number
  localPrompt?: boolean
}
export const INSPIRATIONS: InspirationSample[] = [
  ...publicInspirations.map((item): InspirationSample => ({
    ...item,
    type: 'image',
    modelId: 'image-001',
    params: { resolution: '2K' },
    paid: false,
  })),
  {
    id: 'source-seated',
    title: '对坐',
    prompt: '对坐',
    tags: ['光影美学', '情侣', '氛围感'],
    category: 0,
    type: 'image',
    cover: '/llm-demo/source/gallery-image.webp',
    modelId: 'image-001',
    params: { ratio: '3:4', resolution: '2K' },
    paid: false,
  },
  {
    id: 'source-product',
    title: '洁面湿巾设计',
    prompt:
      '你是一名专业设计师，设计这款洁面湿巾，请将第一张参考图美女换一个好看的，再将美女手中产品换成洁面湿巾，也就是第二张参考图产品，光线柔和，产品清晰，颜色艳丽，2K高清大图',
    tags: ['产品展示', '人像摄影', '商业摄影'],
    category: 6,
    type: 'image',
    cover: '/llm-demo/source/gallery-productPhotography.webp',
    modelId: 'image-001',
    params: { ratio: '3:4', resolution: '2K' },
    paid: false,
  },
  {
    id: 'source-orange',
    title: '鲜果簇拥的橙色幽默创意视觉',
    prompt: '鲜果簇拥的橙色幽默创意视觉',
    tags: ['创意肖像', '商业广告', '多巴胺风'],
    category: 13,
    type: 'image',
    cover: '/llm-demo/source/gallery-commercialCreative.webp',
    modelId: 'image-001',
    params: { ratio: '3:4' },
    paid: true,
  },
  {
    id: 'source-portrait',
    title: '灰调叙事：古建门前的英伦绅士',
    prompt: '灰调叙事：古建门前的英伦绅士',
    tags: ['人物肖像', '复古美学', '时尚人像'],
    category: 0,
    type: 'image',
    cover: '/llm-demo/source/gallery-portrait.webp',
    modelId: 'image-001',
    params: { ratio: '3:4' },
    paid: false,
  },
  {
    id: 'local-video',
    title: 'Video · Local sample',
    prompt: 'A calm landscape, soft cinematic light, slow camera movement.',
    tags: ['Local sample'],
    category: 9,
    type: 'video',
    cover: '/llm-demo/fixtures/result-landscape.png',
    mediaUrl: '/llm-demo/fixtures/video-landscape.mp4',
    modelId: 'video-001',
    params: { ratio: '16:9' },
    paid: false,
  },
  {
    id: 'local-canvas',
    title: 'Canvas · Local sample',
    prompt: 'A product visual with clear composition and soft light.',
    tags: ['Local sample'],
    category: 7,
    type: 'canvas',
    cover: '/llm-demo/fixtures/result-portrait.jpg',
    modelId: 'image-001',
    params: { ratio: '3:4' },
    paid: false,
  },
]
