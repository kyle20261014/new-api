import type { ChannelInfo } from '../types'
import { MODELS } from './catalog'

export type ChannelStrategy = 'auto' | 'price' | 'speed' | 'success'

export const CHANNEL_STRATEGIES: {
  id: ChannelStrategy
  labelKey: string
  descKey: string
}[] = [
  { id: 'auto', labelKey: 'channel.best', descKey: 'channel.autoDesc' },
  { id: 'price', labelKey: 'channel.price', descKey: 'channel.priceDesc' },
  { id: 'speed', labelKey: 'channel.speed', descKey: 'channel.speedDesc' },
  {
    id: 'success',
    labelKey: 'channel.success',
    descKey: 'channel.successDesc',
  },
]

export const CHANNELS: ChannelInfo[] = [
  {
    id: 'official',
    name: '官方渠道',
    vendor: '官方直连',
    success: 92.7,
    latency: 6.4,
    inputPrice: 11.34,
    outputPrice: 45.36,
  },
  {
    id: 'abx',
    name: 'ABX-优质官转',
    vendor: 'ABX',
    success: 95.5,
    latency: 4.5,
    inputPrice: 3.02,
    outputPrice: 12.1,
  },
  {
    id: 'br',
    name: 'BR-默认',
    vendor: 'BR',
    success: 47.8,
    latency: null,
    inputPrice: null,
    outputPrice: null,
  },
  {
    id: 'zg-alibaba',
    name: 'ZG-Alibaba-2',
    vendor: 'ZG',
    success: 93.7,
    latency: 3.8,
    inputPrice: 3.23,
    outputPrice: 12.92,
    tier: '≤25.6万 token',
  },
  {
    id: 'zg-alibaba-tier',
    name: 'ZG-Alibaba-3',
    vendor: 'ZG',
    success: 91.4,
    latency: 5.1,
    inputPrice: 6.77,
    outputPrice: 26.99,
    tier: '12.8万~25.6万 token',
  },
  {
    id: 'hailuo',
    name: '官方直连',
    vendor: 'MiniMax',
    success: 90.4,
    latency: 1.3,
    inputPrice: 3.97,
    outputPrice: 15.88,
  },
  {
    id: 'zg-hailuo',
    name: 'ZG-Hailuo-3',
    vendor: 'ZG',
    success: 94.0,
    latency: 2.1,
    inputPrice: 6.77,
    outputPrice: 26.99,
  },
  {
    id: 'tx',
    name: 'TX-xy',
    vendor: '腾讯',
    success: 96.2,
    latency: 2.8,
    inputPrice: 4.2,
    outputPrice: 16.8,
  },
  {
    id: 'volc',
    name: '火山引擎官方直连',
    vendor: '字节跳动',
    success: 100,
    latency: 18.0,
    inputPrice: 5.67,
    outputPrice: 22.68,
  },
  {
    id: 'silicon',
    name: 'SiliconFlow-高速',
    vendor: 'SiliconFlow',
    success: 89.5,
    latency: 1.9,
    inputPrice: 2.56,
    outputPrice: 10.24,
  },
  {
    id: 'deepseek',
    name: 'DeepSeek 官方',
    vendor: 'DeepSeek',
    success: 98.1,
    latency: 3.2,
    inputPrice: 2.0,
    outputPrice: 8.0,
  },
  {
    id: 'backup',
    name: '备用渠道-7',
    vendor: '备用',
    success: 72.6,
    latency: 12.4,
    inputPrice: 1.28,
    outputPrice: 5.12,
  },
]

export const NO_CHANNEL_MODELS = ['chat-005', 'chat-024', 'chat-033']

export const CHANNEL_LABEL_OVERRIDE: Record<string, string> = {
  'chat-003': 'TX-xy',
  'chat-007': 'TX-xy',
}

export const TIERED_CHANNEL_MODELS = ['chat-022', 'chat-026']

/** Fixed local fixtures; these are display samples, never live routing/pricing. */
export function getDemoChannels(modelId: string): ChannelInfo[] {
  const model = MODELS.find((item) => item.id === modelId)
  if (!model || model.category === 'chat') return CHANNELS
  const sample = (
    suffix: string,
    name: string,
    success: number,
    latency: number | null,
    inputPrice: number
  ): ChannelInfo => ({
    ...CHANNELS[0],
    id: `${modelId}:${suffix}`,
    name,
    success,
    latency,
    inputPrice,
    outputPrice: null,
  })
  if (modelId === 'image-001') {
    return [
      sample('pl-tt', 'PL-TT-vip', 84.4, 157, 0.567),
      sample('xbs', 'XBS-default', 86.2, null, 0.378),
      sample('br-discount', 'BR-default-特惠分组', 99.3, 38.3, 0.0435),
      sample('br-special', 'BR-default特价', 97.9, 38.9, 0.0945),
    ]
  }
  if (modelId === 'audio-001') {
    return [sample('ta', 'TA-default', 100, 173, 0.6993)]
  }
  if (model.category === 'video') {
    return [
      {
        ...CHANNELS[0],
        id: `${modelId}:official`,
        name: 'YS-星算线',
        success: 97.7,
        latency: 471,
        inputPrice: 7.2765,
        outputPrice: null,
      },
    ]
  }
  if (model.category === 'image') {
    return [
      {
        ...CHANNELS[0],
        id: `${modelId}:official`,
        name: '官方直连',
        inputPrice: 0.12,
        outputPrice: null,
      },
    ]
  }
  return [
    {
      ...CHANNELS[0],
      id: `${modelId}:official`,
      name: '官方直连',
      inputPrice: 0.3,
      outputPrice: null,
    },
  ]
}

export const DEFAULT_MEDIA_CHANNEL_IDS = MODELS.filter(
  (model) => model.category !== 'chat'
).flatMap((model) => getDemoChannels(model.id).map((channel) => channel.id))

export function channelUnit(modelId: string) {
  const model = MODELS.find((item) => item.id === modelId)
  // ponytail: only explicit catalog wording; add tariff fixtures for mixed-unit channels.
  const description = `${model?.name ?? ''} ${model?.description ?? ''}`
  if (/按秒|每秒|按.*时长.*计费/.test(description)) {
    return 'channel.perSecond' as const
  }
  if (
    model?.name.includes('按次') ||
    /按次计费|按条[计扣]费|一口价/.test(description)
  ) {
    return 'channel.perCall' as const
  }
  if (model?.category === 'chat' || /按\s*token.*计费/i.test(description)) {
    return 'channel.perMillion' as const
  }
  if (model?.category === 'image') return 'channel.perImage' as const
  return 'channel.perCall' as const
}
