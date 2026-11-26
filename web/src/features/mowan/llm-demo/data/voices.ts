export type VoiceGender = 'female' | 'male'

export interface VoiceProfile {
  id: string
  name: string
  category: string
  gender: VoiceGender
  languages: string
  style: string
  url: string
  custom?: boolean
  createdAt?: number
  expiresAt?: number
  sourceUrl?: string
}

const VOICE_URL = '/llm-demo/fixtures/voice.mp3'

interface VoiceSeed {
  name: string
  category: string
  gender: VoiceGender
  style: string
  languages?: string
}

const SEEDS: VoiceSeed[] = [
  {
    name: 'Vivi 2.0',
    category: '通用场景',
    gender: 'female',
    style: '亲切自然',
  },
  {
    name: '小何 2.0',
    category: '通用场景',
    gender: 'female',
    style: '温柔知性',
  },
  { name: '云舟 2.0', category: '通用场景', gender: 'male', style: '沉稳磁性' },
  { name: '小天 2.0', category: '通用场景', gender: 'male', style: '阳光青年' },
  { name: '刘飞 2.0', category: '通用场景', gender: 'male', style: '新闻播报' },
  {
    name: '魅力苏菲 2.0',
    category: '通用场景',
    gender: 'female',
    style: '成熟魅力',
  },
  {
    name: '清新女声 2.0',
    category: '通用场景',
    gender: 'female',
    style: '清爽明亮',
  },
  {
    name: '甜美小源 2.0',
    category: '通用场景',
    gender: 'female',
    style: '甜美活力',
  },
  {
    name: '甜美桃子 2.0',
    category: '通用场景',
    gender: 'female',
    style: '软萌可爱',
  },
  {
    name: '爽快思思 2.0',
    category: '通用场景',
    gender: 'female',
    style: '干练爽快',
  },
  {
    name: '邻家女孩 2.0',
    category: '通用场景',
    gender: 'female',
    style: '自然生活',
  },
  {
    name: '少年梓辛 2.0',
    category: '通用场景',
    gender: 'male',
    style: '少年感',
  },
  {
    name: '魅力女友 2.0',
    category: '通用场景',
    gender: 'female',
    style: '亲昵耳语',
  },
  {
    name: '知性灣灣 2.0',
    category: '角色扮演',
    gender: 'female',
    style: '知性姐姐',
  },
  {
    name: '撒娇学妹 2.0',
    category: '角色扮演',
    gender: 'female',
    style: '撒娇可爱',
  },
  {
    name: '可爱女生',
    category: '角色扮演',
    gender: 'female',
    style: '元气少女',
  },
  {
    name: '调皮公主',
    category: '角色扮演',
    gender: 'female',
    style: '傲娇俏皮',
  },
  { name: '爽朗少年', category: '角色扮演', gender: 'male', style: '爽朗率真' },
  { name: '天才同桌', category: '角色扮演', gender: 'male', style: '冷静学霸' },
  {
    name: '知性灣灣',
    category: '角色扮演',
    gender: 'female',
    style: '温柔知性',
  },
  {
    name: '佩奇猪 2.0',
    category: '视频配音',
    gender: 'female',
    style: '童趣搞怪',
  },
  { name: '猴哥 2.0', category: '视频配音', gender: 'male', style: '夸张喜剧' },
  {
    name: '大壹 2.0',
    category: '视频配音',
    gender: 'male',
    style: '纪录片旁白',
  },
  {
    name: '黑猫侦探社咪仔 2.0',
    category: '视频配音',
    gender: 'female',
    style: '悬疑叙事',
  },
  {
    name: '鸡汤女 2.0',
    category: '视频配音',
    gender: 'female',
    style: '情感治愈',
  },
  {
    name: '流畅女声 2.0',
    category: '视频配音',
    gender: 'female',
    style: '广告口播',
  },
  {
    name: '儒雅逸辰 2.0',
    category: '视频配音',
    gender: 'male',
    style: '儒雅古风',
  },
  {
    name: 'Tim',
    category: '多语种',
    gender: 'male',
    style: '英语播音',
    languages: '英语',
  },
  {
    name: 'Dacey',
    category: '多语种',
    gender: 'female',
    style: '英语自然',
    languages: '英语',
  },
  {
    name: 'Stokie',
    category: '多语种',
    gender: 'male',
    style: '英语低音',
    languages: '英语',
  },
  {
    name: 'Tina老师 2.0',
    category: '教育场景',
    gender: 'female',
    style: '耐心讲解',
  },
  {
    name: '暖阳女声 2.0',
    category: '客服场景',
    gender: 'female',
    style: '温暖安抚',
  },
  {
    name: '轻盈朵朵 2.0',
    category: '客服场景',
    gender: 'female',
    style: '轻快礼貌',
  },
  {
    name: '温婉珊珊 2.0',
    category: '客服场景',
    gender: 'female',
    style: '温婉耐心',
  },
  {
    name: '热情艾娜 2.0',
    category: '客服场景',
    gender: 'female',
    style: '热情主动',
  },
  {
    name: '儿童绘本 2.0',
    category: '有声阅读',
    gender: 'female',
    style: '绘本讲故事',
  },
]

export const VOICES: VoiceProfile[] = SEEDS.map((seed, index) => ({
  ...seed,
  id: `voice-${String(index + 1).padStart(2, '0')}`,
  languages: seed.languages ?? '中文',
  url: VOICE_URL,
}))

export const VOICE_CATEGORIES = [
  ...new Set(VOICES.map((voice) => voice.category)),
]
