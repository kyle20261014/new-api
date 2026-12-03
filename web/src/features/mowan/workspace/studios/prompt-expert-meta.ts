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
import type { WorkspaceModelItem } from '../types'
import type { PromptExpertItem, StudioRefAsset } from './types'

export interface PromptExpertExample {
  input: string
  output: string
}

const OFFICIAL_EXPERT_EXAMPLES: Record<string, PromptExpertExample> = {
  exp_img_creative_master: {
    input: '一个女孩在海边',
    output:
      '二十岁左右的东亚女孩，齐肩黑发被海风轻吹起，穿白色亚麻长裙赤脚站在退潮的沙滩上，侧身回望镜头微笑；傍晚金色侧逆光勾出轮廓光，海面泛着暖粉色反光，远处积云舒展，中景 85mm 镜头、浅景深、自然胶片质感，色彩柔和通透。',
  },
  exp_img_wild_imagination: {
    input: '在云端喝咖啡',
    output:
      '一座漂浮在平流层积雨云之上的微缩玻璃咖啡亭，半透明陶瓷杯中倾泻出的拿铁化作金色云瀑流向天际；穿复古飞行员夹克的旅人坐在悬空藤椅上看日出，巨大鲸鱼状云团缓缓掠过窗外，超现实写实质感、电影广角构图、体积丁达尔光束。',
  },
  exp_img_ecommerce_poster: {
    input: '降噪蓝牙耳机主图，科技感蓝色背景，文案「沉浸静界 48dB 深度降噪」',
    output:
      '白色流线型降噪无线耳机与磨砂充电盒悬浮于深蓝渐变空间中央，柔和弧形声波光环环绕机身，细腻哑光塑料与金属转轴呈现精准高光；画面上方留白处放置干净无衬线白色主标题「沉浸静界」与浅青副标题「48dB 深度降噪」，商业棚拍三点布光，高对比电商主图构图。',
  },
  exp_img_food_photo: {
    input: '一碗热腾腾的红烧牛肉面',
    output:
      '粗陶深碗中盛放油亮浓郁的红烧牛肉面，大块带筋炖牛肉纹理分明、表面泛着琥珀色酱汁光泽，筋道手工面条浸润红汤，点缀翠绿葱花、嫩白溏心蛋与几片青菜；袅袅热气升腾，45 度俯拍视角，深色胡桃木餐桌配亚麻餐巾，柔和侧逆窗光与浅景深，杂志封面级商业美食摄影。',
  },
  exp_img_portrait_photo: {
    input: '雨夜街头的复古胶片人像',
    output:
      '雨夜霓虹街角，短发女性身着深橄榄色风衣站在半透明雨伞下，微湿发丝贴在脸颊，眼神沉静克制望向镜头；背后虚化的暖橙与青绿霓虹光斑在湿润路面拉出倒影，伦勃朗侧光勾勒自然皮肤肌理，50mm f/1.4 浅景深，柯达 500T 电影胶片颗粒与暗部青绿调色。',
  },
  exp_img_arch_interior: {
    input: '侘寂风客厅，午后阳光洒在木地板上',
    output:
      '极简侘寂风挑高客厅，微水泥肌理墙面搭配温润做旧橡木地板，低矮亚麻米白布艺沙发与原木茶几居中摆放，枯枝陶罐点缀角落；午后斜阳穿过亚麻纱帘在墙面与地面投下修长柔和光影，24mm 移轴无畸变建筑摄影视角，真实物理光照与建筑杂志级材质细节。',
  },
  exp_img_nature_landscape: {
    input: '雪山日出倒影在湖面',
    output:
      '清晨蓝调转黄金时刻的高原冰川湖，镜面般平静的湖水完整倒映出被第一缕橙金朝霞点亮的雪山峰顶；前景碎石岸线与轻薄晨雾形成纵深引导线，16mm 超广角风光摄影，高动态范围保留雪坡细腻纹理与深邃天际渐变，国家地理大片质感。',
  },
  exp_img_3d_product: {
    input: '极简玻璃瓶精华液，悬浮水花',
    output:
      '琥珀色厚底滴管玻璃精华瓶倾斜悬浮于纯净浅米灰棚拍空间，晶莹透明水花与微细气泡沿瓶身螺旋飞溅，精准玻璃折射与焦散光斑投射在柔和背景上；C4D 与 Octane 商业产品级渲染，极简奢华美妆广告质感，无多余杂物。',
  },
  exp_img_task_outfit_swap: {
    input: '将图1人物的服装替换为图2的卡其色风衣',
    output:
      '保持图1人物的面部特征、发型、身材比例、姿势及原有街景背景与光线完全不变，仅将人物身穿的服装精准替换为图2的卡其色双排扣长款风衣；自然贴合肩线与手臂弯曲处产生真实垂坠褶皱，布料纹理与原图漫射日光色温无缝融合，边缘过渡自然无接缝。',
  },
  exp_img_task_face_swap: {
    input: '保持图1姿势与场景，把人物脸替换为图2',
    output:
      '完整保留图1的场景环境、背景光影、人物服饰、发型轮廓与身体姿态不变，仅将图1人物的头脸精准替换为图2人物的五官结构与面部特征；肤色、受光方向、面部阴影与图1原有侧逆光高度一致，表情自然协调、画质清晰无拼接痕迹。',
  },
  exp_img_task_bg_swap: {
    input: '保留图1商品，背景换成海边日落木桌',
    output:
      '严格保持图1主体的外观、比例、材质与细节完整不变，将原有背景替换为海边露台的温润原木桌面与日落海景远景；桌面投射与暖金色夕阳方向一致的自然接触阴影，主体边缘光与暖色环境反光自然融合，浅景深虚化海面波光。',
  },
  exp_vid_short_director: {
    input: '一个女孩在海边回头微笑',
    output:
      '傍晚黄金时刻的海滩，中近景镜头从背后缓慢侧移推进，身穿白色亚麻长裙的年轻女孩赤脚沿浅浪行走；海风轻拂扬起她的长发与裙摆，她自然放慢脚步回眸望向镜头露出温柔微笑，金色夕阳在发丝与海面泛起细腻光晕，电影级 24fps 浅景深与柔滑跟拍节奏。',
  },
  exp_vid_wild_director: {
    input: '咖啡杯里的拿铁变成一片海洋',
    output:
      '极近微距俯拍一只温热的陶瓷咖啡杯，奶泡漩涡忽然化作翻涌的微缩碧蓝海浪，一艘精致木质帆船乘风破浪从拿铁表面驶出；镜头丝滑拉远抬升，桌面化作云雾缭绕的港湾，超现实奇幻质感、流畅物理水流与戏剧化暖金逆光。',
  },
  exp_vid_i2v_animator: {
    input: '让画面中的人物轻眨眼、微风吹动发丝',
    output:
      '严格忠于首帧原图的人物五官、服饰配色、构图与柔和光影；人物保持自然呼吸节律，轻轻眨眼并微微扬起嘴角，几缕发丝与衣领在微风中轻柔摆动，背景光斑柔和呼吸晃动；镜头以极缓慢的微幅推近营造静谧电影感，全程轮廓稳定不变形。',
  },
  exp_vid_first_last_trans: {
    input: '从白天的海边丝滑过渡到夜晚星空',
    output:
      '从首帧阳光明媚的海岸视角平稳起步，镜头保持缓慢匀速前推；随着画面推进，天色由晴蓝渐变为晚霞绯红再沉入深邃夜幕，浪花反光由暖金转为清冷月光，远方灯塔亮起暖黄光点，星河在夜空逐渐浮现并严丝合缝衔接至尾帧静态画面，过渡连贯自然。',
  },
  exp_vid_task_outfit_swap: {
    input: '保留原视频动作，将人物衣服换成图1红色连衣裙',
    output:
      '严格保持参考原视频中人物的面部神态、连续行走与转身动作、场景空间与原有运镜轨迹不变，仅将人物服装全程稳定替换为图1的缎面红色连衣裙；裙摆随步伐自然摆动并呈现真实褶皱与环境光反光，全片时序一致无闪烁变形。',
  },
}

export function resolveExpertExample(
  expert: PromptExpertItem,
  fallbackInput: string,
  fallbackOutput: string
): PromptExpertExample {
  const curated = OFFICIAL_EXPERT_EXAMPLES[expert.id]
  if (curated) return curated

  const tagsSummary =
    expert.tags && expert.tags.length > 0
      ? expert.tags.slice(0, 3).join(' / ')
      : expert.category || expert.name

  const input = expert.ref_note
    ? `${expert.name}：${expert.ref_note}`
    : `${fallbackInput}（${tagsSummary}）`

  const output = expert.description
    ? `${expert.description} ${fallbackOutput}`
    : fallbackOutput

  return { input, output }
}

const PINNED_STORAGE_PREFIX = 'mowan.workspace.pinnedPromptExperts.'

export function loadPinnedExpertIds(kind: 'image' | 'video'): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(`${PINNED_STORAGE_PREFIX}${kind}`)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (v): v is string => typeof v === 'string' && v.length > 0
    )
  } catch {
    return []
  }
}

export function savePinnedExpertIds(
  kind: 'image' | 'video',
  ids: string[]
): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      `${PINNED_STORAGE_PREFIX}${kind}`,
      JSON.stringify(ids)
    )
  } catch {
    // Ignore quota or storage restriction errors cleanly
  }
}

export type ModelCapabilityBadge = 'image' | 'video' | 'audio'

export function getChatModelCapabilityBadges(
  model: WorkspaceModelItem
): ModelCapabilityBadge[] {
  const badges: ModelCapabilityBadge[] = []
  const types = (model.attachment_limits?.supported_types ?? []).map((item) =>
    item.toLowerCase()
  )
  const hasImage =
    (model.attachment_limits?.max_image_count ?? 0) > 0 ||
    types.some((tp) => tp.includes('image'))
  const hasVideo = types.some((tp) => tp.includes('video'))
  const hasAudio = types.some((tp) => tp.includes('audio'))

  if (hasImage) badges.push('image')
  if (hasVideo) badges.push('video')
  if (hasAudio) badges.push('audio')
  return badges
}

const DEFAULT_VIDEO_DURATION_OPTIONS = [4, 5, 6, 8, 10, 12, 15] as const

export function resolveExpertDurationOptions(
  availableDurations?: number[]
): number[] {
  if (availableDurations && availableDurations.length > 0) {
    const cleaned = [
      ...new Set(
        availableDurations
          .map((d) => Math.round(d))
          .filter((d) => Number.isFinite(d) && d > 0 && d <= 60)
      ),
    ].sort((a, b) => a - b)
    if (cleaned.length > 0) return cleaned
  }
  return [...DEFAULT_VIDEO_DURATION_OPTIONS]
}

export function resolveStudioRefModeKey(
  kind: 'image' | 'video',
  refs: StudioRefAsset[]
): string {
  if (kind === 'image') {
    return 'workspace.promptExpert.refModeImage'
  }
  if (refs.length === 0) {
    return 'workspace.promptExpert.refModeNone'
  }
  const slots = new Set(refs.map((r) => (r.slot || '').toLowerCase()))
  const hasFirst = slots.has('firstframe') || slots.has('first_frame')
  const hasLast = slots.has('lastframe') || slots.has('last_frame')
  const hasVideoOrAudio = refs.some(
    (r) => r.kind === 'video' || r.kind === 'audio'
  )
  if (hasVideoOrAudio) return 'workspace.promptExpert.refModeOmni'
  if (hasFirst && hasLast) return 'workspace.promptExpert.refModeFirstLast'
  if (hasFirst) return 'workspace.promptExpert.refModeFirstFrame'
  return 'workspace.promptExpert.refModeImage'
}

export interface ExpertDisplayGroup {
  id: string
  labelKey?: string
  rawLabel?: string
  items: PromptExpertItem[]
}

const CATEGORY_ORDER = ['通用', '行业', '任务型'] as const

const CATEGORY_LABEL_KEYS: Record<string, string> = {
  通用: 'workspace.promptExpert.categoryGeneral',
  行业: 'workspace.promptExpert.categoryIndustry',
  任务型: 'workspace.promptExpert.categoryTask',
}

function sortWithPinnedFirst(
  items: PromptExpertItem[],
  pinnedOrder: ReadonlyArray<string>
): PromptExpertItem[] {
  if (pinnedOrder.length === 0 || items.length <= 1) return items
  const rank = new Map<string, number>()
  for (let i = 0; i < pinnedOrder.length; i += 1) {
    rank.set(pinnedOrder[i], i)
  }
  const pinned: PromptExpertItem[] = []
  const unpinned: PromptExpertItem[] = []
  for (const item of items) {
    if (rank.has(item.id)) {
      pinned.push(item)
    } else {
      unpinned.push(item)
    }
  }
  if (pinned.length === 0) return items
  pinned.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
  return [...pinned, ...unpinned]
}

export function groupExpertsForDisplay(
  experts: PromptExpertItem[],
  pinnedOrder: ReadonlyArray<string>,
  scope: 'official' | 'user'
): ExpertDisplayGroup[] {
  const groups: ExpertDisplayGroup[] = []

  if (scope === 'user') {
    if (experts.length > 0) {
      groups.push({
        id: 'user-all',
        items: sortWithPinnedFirst(experts, pinnedOrder),
      })
    }
    return groups
  }

  const byCategory = new Map<string, PromptExpertItem[]>()
  for (const expert of experts) {
    const cat = expert.category?.trim() || '通用'
    const bucket = byCategory.get(cat)
    if (bucket) {
      bucket.push(expert)
    } else {
      byCategory.set(cat, [expert])
    }
  }

  const emitted = new Set<string>()
  for (const cat of CATEGORY_ORDER) {
    const items = byCategory.get(cat)
    if (items && items.length > 0) {
      groups.push({
        id: cat,
        labelKey: CATEGORY_LABEL_KEYS[cat],
        rawLabel: cat,
        items: sortWithPinnedFirst(items, pinnedOrder),
      })
      emitted.add(cat)
    }
  }

  for (const [cat, items] of byCategory.entries()) {
    if (emitted.has(cat) || items.length === 0) continue
    groups.push({
      id: cat,
      labelKey: CATEGORY_LABEL_KEYS[cat],
      rawLabel: cat,
      items: sortWithPinnedFirst(items, pinnedOrder),
    })
  }

  return groups
}
