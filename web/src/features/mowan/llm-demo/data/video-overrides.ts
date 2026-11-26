import type {
  ParamField,
  VideoMaterialSlot,
  VideoModelConfig,
  VideoValidationRule,
} from '../types'

type Patch = {
  flow?: VideoModelConfig['flow']
  fields?: ParamField[]
  removeFields?: string[]
  materials?: VideoMaterialSlot[]
  validation?: VideoValidationRule
  promptLimit?: number
  promptPlaceholderKey?: string
}

const select = (
  key: string,
  label: string,
  options: string[],
  defaultValue: string,
  hint?: string
): ParamField => ({
  key,
  label,
  kind: 'select',
  options,
  defaultValue,
  hint,
  evidence: 'observed',
})

const toggle = (
  key: string,
  label: string,
  defaultValue = '关闭',
  hint?: string
): ParamField => ({
  key,
  label,
  kind: 'switch',
  options: ['关闭', '开启'],
  defaultValue,
  hint,
  evidence: 'observed',
})

const text = (key: string, label: string, hint?: string): ParamField => ({
  key,
  label,
  kind: 'text',
  options: [],
  defaultValue: '',
  hint,
  evidence: 'observed',
})

const slot = (
  key: string,
  label: string,
  accept: VideoMaterialSlot['accept'],
  max: number,
  required = false,
  requiredWhen?: VideoMaterialSlot['requiredWhen']
): VideoMaterialSlot => ({ key, label, accept, max, required, requiredWhen })

const image = (key = 'referenceImage', max = 9, label = '参考图') =>
  slot(key, label, 'image', max)
const video = (key = 'referenceVideo', max = 1, label = '参考视频') =>
  slot(key, label, 'video', max)
const audio = (key = 'referenceAudio', max = 1, label = '参考音频') =>
  slot(key, label, 'audio', max)
const frames = (): VideoMaterialSlot[] => [
  slot('firstFrame', '首帧', 'image', 1),
  slot('lastFrame', '尾帧', 'image', 1),
]
const person = (): VideoMaterialSlot =>
  slot('personImage', '人像形象', 'image', 1)

const PATCHES: Record<string, Patch> = {}

const patch = (id: string, value: Patch) => {
  PATCHES[id] = {
    ...PATCHES[id],
    ...value,
    fields: [...(PATCHES[id]?.fields ?? []), ...(value.fields ?? [])],
  }
}

const field = (id: string, value: ParamField) => patch(id, { fields: [value] })

const materials = (id: string, value: VideoMaterialSlot[]) =>
  patch(id, { materials: value })

const duration = (values: string[], defaultValue = values[0]) =>
  select('duration', '视频时长', values, defaultValue)

const standardDuration = duration(['4秒', '5秒', '8秒', '10秒', '15秒', '30秒'])

// F01 / F23: all-in-one reference models need the actual roles and range.
patch('video-032', {
  flow: 'omni',
  fields: [
    select('mode', '生成模式', ['自动', '全能参考'], '自动'),
    standardDuration,
  ],
  materials: [
    person(),
    image('referenceImage', 30),
    video('referenceVideo', 10),
    audio('referenceAudio', 10),
  ],
})
field(
  'video-032',
  select(
    'aspect',
    '画幅比例',
    ['16:9', '9:16', '1:1', '4:3', '3:4', '自适应'],
    '自适应'
  )
)

// F02: first frame + last frame are two distinct roles.
for (const id of ['video-033', 'video-035', 'video-059']) {
  patch(id, {
    flow: 'first-last',
    removeFields: ['mode'],
    materials: frames(),
  })
}

// F03: the token-billed full model keeps the same reference roles as 009.
materials('video-002', [
  image('referenceImage', 30),
  video('referenceVideo', 10),
  audio('referenceAudio', 10),
])
field(
  'video-002',
  select(
    'aspect',
    '画幅比例',
    ['16:9', '9:16', '1:1', '4:3', '3:4', '自适应'],
    '自适应'
  )
)

// F04: Kling V4 / V4 Flash consume image and video references.
materials('video-003', [
  image('referenceImage', 10),
  video('referenceVideo', 5),
])
materials('video-007', [image('referenceImage', 1), video('referenceVideo', 1)])

// F05: Vega exposes lite/pro and video references.
for (const id of ['video-005', 'video-008']) {
  patch(id, {
    fields: [
      select('version', '版本/质量', ['lite', 'pro'], 'lite'),
      select(
        'resolution',
        '分辨率',
        ['480p', '720p', '720P', '1080p', '4K'],
        '720P'
      ),
    ],
    materials: [image('referenceImage', 9), video('referenceVideo', 3)],
  })
}

// F06: Vidu Q4 accepts audio references and its known duration/resolution.
patch('video-010', {
  fields: [
    duration(['3秒', '4秒', '5秒', '8秒', '10秒', '15秒', '16秒'], '3秒'),
    select(
      'resolution',
      '分辨率',
      ['540P', '480p', '720p', '1080p', '2K', '4K'],
      '540P'
    ),
  ],
  materials: [image('referenceImage', 15), audio('referenceAudio', 3)],
})

// F07: MiniMax and SD 2.0 full reference inputs.
for (const id of ['video-012', 'video-013', 'video-014']) {
  materials(id, [
    image('referenceImage', 9),
    video('referenceVideo', 3),
    audio('referenceAudio', 1),
  ])
}

// F08: Wan 3.0 has document/link input plus video/audio references. The link is
// stored as local form state only; it is never fetched by the demo.
for (const id of ['video-020', 'video-040']) {
  patch(id, {
    fields: [
      text('referenceLink', '参考链接', '仅保存并回显，不发起外部网络请求。'),
      select('version', '版本/质量', ['标准版', '高速版'], '标准版'),
    ],
    materials: [
      image('referenceImage', 9),
      ...(id === 'video-020'
        ? [video('referenceVideo', 3), audio('referenceAudio', 1)]
        : []),
      slot('referenceDoc', '文档/链接', 'document', 1),
    ],
  })
}
field('video-020', standardDuration)

// F09: Wan 2.7 reference-to-video accepts a reference video.
materials('video-067', [image('referenceImage', 9), video('referenceVideo', 1)])

// F10: Omni reference form only exposes reference images (1–7).
patch('video-016', {
  flow: 'reference',
  materials: [image('referenceImage', 7)],
})

// F11: person image is an independent role for these first/last forms.
materials('video-023', [
  person(),
  image('referenceImage', 9),
  video('referenceVideo', 3),
  audio('referenceAudio', 1),
])
for (const id of ['video-034', 'video-051']) {
  materials(id, [person(), ...frames()])
}

// F12: the visible mode label is “编辑视频” verbatim.
patch('video-041', {
  flow: 'edit',
  fields: [select('mode', '生成模式', ['视频参考', '编辑视频'], '编辑视频')],
  materials: [image('referenceImage', 4), video('referenceVideo', 1)],
})

// F13: function mode stays separate from quality.
field(
  'video-024',
  select('quality', '版本/质量', ['标准模式', '高品质模式'], '标准模式')
)
field(
  'video-055',
  select('quality', '版本/质量', ['标准模式', '专业模式'], '标准模式')
)

// F14: motion-control forms preserve audio and orientation choices.
for (const id of ['video-045', 'video-050']) {
  patch(id, {
    fields: [
      select(
        'quality',
        '版本/质量',
        id === 'video-045'
          ? ['标准模式', '高品质模式']
          : ['标准模式', '专业模式'],
        '标准模式'
      ),
      select('keepAudio', '保留原声', ['保留原声', '关闭'], '保留原声'),
      select('orientation', '朝向', ['与图片一致', '与视频一致'], '与视频一致'),
    ],
  })
}

// F15: upscale output controls.
patch('video-030', {
  fields: [
    select(
      'resolution',
      '分辨率',
      ['保持原分辨率', '720P', '1080P', '2K', '4K', '8K'],
      '1080P'
    ),
    select('fps', '帧率', ['保持原帧率', '60', '120'], '保持原帧率'),
    select('quality', '版本/质量', ['标准版', '专业版'], '标准版'),
    select('sourceType', '源类型', ['AI 生成视频', '实拍视频'], 'AI 生成视频'),
    select('style', '风格', ['自然', '电影感'], '自然'),
  ],
})

// F16: music-video lip reference and three visible controls.
patch('video-049', {
  fields: [
    select('style', '风格', ['不选择预设', '真人写实'], '不选择预设'),
    toggle('lipSync', '对口型', '关闭'),
    toggle('subtitle', '字幕', '关闭'),
  ],
  removeFields: ['duration'],
  materials: [
    slot('referenceImage', '人物/风格参考图', 'image', 7, true),
    slot('lipReference', '口型参考', 'image', 1),
    slot('referenceAudio', '歌曲音频', 'audio', 1, true),
  ],
  promptLimit: 3000,
  promptPlaceholderKey: 'video.mvPromptPlaceholder',
})

// F17: Wan 2.6 first-frame form has audio input, not a last-frame role.
patch('video-066', {
  fields: [
    select('mode', '生成模式', ['首帧'], '首帧'),
    toggle('multiShot', '多镜头', '关闭'),
  ],
  materials: [
    slot('firstFrame', '参考图片', 'image', 1),
    audio('referenceAudio', 1, '音频文件'),
  ],
})

// F18: the actual counter is 0/20; 3–10 is a recommendation, not a cap.
materials('video-068', [
  { ...image('referenceImage', 20, '资产'), hintKey: 'video.assetRecommend' },
])
patch('video-068', {
  fields: [
    select(
      'aspect',
      '画幅比例',
      ['16:9', '9:16', '1:1', '4:3', '3:4', '自适应'],
      '9:16'
    ),
    select('language', '语言', ['中文', '英文'], '中文'),
    select('style', '风格', ['真人写实', '动漫'], '真人写实'),
    select('speechRate', '语速', ['0.8x', '1.0x', '1.1x', '1.2x'], '1.1x'),
    toggle('lipSync', '对口型', '开启'),
  ],
})

// F19: Wan 3.0 standard/high-speed tiers.
for (const id of [
  'video-017',
  'video-020',
  'video-037',
  'video-040',
  'video-056',
]) {
  field(id, select('version', '版本/质量', ['标准版', '高速版'], '标准版'))
}

// F20: off-peak mode is visible on Turbo reference.
field('video-036', toggle('offPeak', '错峰模式', '关闭'))

// F21: Wan 2.6 reference supports multi-shot and high quality; 15s exceeds
// the source-declared 5–10s range.
patch('video-057', {
  fields: [
    select(
      'version',
      '版本/质量',
      ['快速', '标准', '高清', '高质量', '自动'],
      '快速'
    ),
    duration(['2秒', '4秒', '5秒', '8秒', '10秒'], '2秒'),
    toggle('multiShot', '多镜头', '关闭'),
  ],
})

// F22: Kuailema first-frame forms only expose a required first frame.
for (const id of ['video-061', 'video-069']) {
  patch(id, {
    fields: [select('mode', '生成模式', ['首帧'], '首帧')],
    materials: [slot('firstFrame', '首帧', 'image', 1, true)],
  })
}

// F24: at least one image, without making every optional slot required.
for (const id of ['video-015', 'video-021', 'video-039', 'video-043']) {
  patch(id, {
    validation: {
      anyOf: ['image'],
      min: 1,
      messageKey: 'video.ruleImage',
    },
  })
}

// F25: at least one image or reference video.
for (const id of ['video-022', 'video-023']) {
  patch(id, {
    validation: {
      anyOf: ['image', 'video'],
      min: 1,
      messageKey: 'video.ruleImageOrVideo',
    },
  })
}

// F28: Mini is the observed current tier on these SD reference forms.
field(
  'video-011',
  select('version', '版本/质量', ['标准', '快速', 'Mini'], 'Mini')
)
field(
  'video-013',
  select(
    'version',
    '版本/质量',
    ['标准', '快速', '高清', '自动', 'Mini'],
    '标准'
  )
)
field(
  'video-023',
  select(
    'version',
    '版本/质量',
    ['自动', '快速', '标准', '高清', 'Mini'],
    'Mini'
  )
)
for (const id of ['video-026', 'video-028', 'video-034', 'video-038']) {
  field(id, select('version', '版本/质量', ['标准', '快速', 'Mini'], 'Mini'))
}

// F29: keep each form's observed current resolution and restrict the Mini /
// fast tiers without transferring that restriction to video-013.
field(
  'video-013',
  select('resolution', '分辨率', ['480p', '720p', '1080p', '4K'], '720p')
)
for (const id of ['video-028', 'video-038']) {
  field(id, {
    ...select('resolution', '分辨率', ['480p', '720p', '1080p', '4K'], '480p'),
    optionsWhen: [
      {
        when: { key: 'version', values: ['Mini', '快速'] },
        options: ['480p', '720p'],
      },
    ],
  })
}

// F23 / F26 / F27: add the source-declared upper endpoint; keep 006/009
// reference flows and require a source video only after choosing 视频续写.
for (const id of [
  'video-002',
  'video-003',
  'video-004',
  'video-006',
  'video-007',
  'video-009',
  'video-017',
  'video-018',
  'video-019',
  'video-020',
  'video-027',
  'video-031',
  'video-032',
  'video-040',
  'video-046',
  'video-051',
  'video-058',
]) {
  field(id, standardDuration)
}
for (const id of ['video-035', 'video-065']) {
  field(id, duration(['4秒', '5秒', '8秒', '10秒', '15秒', '16秒'], '4秒'))
}
for (const id of ['video-010', 'video-036']) {
  field(
    id,
    duration(['3秒', '4秒', '5秒', '8秒', '10秒', '15秒', '16秒'], '3秒')
  )
}
field(
  'video-059',
  duration(['1秒', '3秒', '4秒', '5秒', '8秒', '10秒', '15秒', '16秒'], '1秒')
)
// Source SD 2.5 满血版 exposes an independent 联网搜索 switch.
patch('video-009', {
  fields: [toggle('webSearch', '联网搜索')],
})
field(
  'video-003',
  duration(['3秒', '4秒', '5秒', '8秒', '10秒', '15秒', '30秒'], '5秒')
)
for (const id of ['video-070', 'video-071', 'video-072']) {
  field(id, duration(['5秒', '8秒', '10秒'], '5秒'))
}

for (const id of ['video-006', 'video-009']) {
  patch(id, {
    materials: [
      image('referenceImage', id === 'video-006' ? 9 : 30),
      {
        ...video('referenceVideo', id === 'video-006' ? 1 : 10),
        requiredWhen: {
          key: 'mode',
          value: '视频续写',
          messageKey: 'video.extendVideoRequired',
        },
      },
      audio('referenceAudio', id === 'video-006' ? 1 : 10),
    ],
  })
}

// F35: Vidu Q3 reference standard/high-quality tier and off-peak switch.
patch('video-065', {
  fields: [
    select('version', '版本/质量', ['标准版', '高质量'], '标准版'),
    toggle('offPeak', '错峰模式', '关闭'),
  ],
})

function mergeFields(
  base: ParamField[],
  additions: ParamField[]
): ParamField[] {
  const deduped = [
    ...new Map(additions.map((item) => [item.key, item])).values(),
  ]
  const remaining = deduped.filter(
    (addition) => !base.some((item) => item.key === addition.key)
  )
  const overrides = new Map(
    deduped.map((item) => {
      const current = base.find((baseItem) => baseItem.key === item.key)
      if (
        item.key === 'duration' &&
        current &&
        item.options.includes(current.defaultValue)
      ) {
        return [item.key, { ...item, defaultValue: current.defaultValue }]
      }
      return [item.key, item]
    })
  )
  return [...base.map((item) => overrides.get(item.key) ?? item), ...remaining]
}

export function applyVideoOverrides(
  base: Record<string, VideoModelConfig>
): Record<string, VideoModelConfig> {
  const result = { ...base }
  for (const [id, value] of Object.entries(PATCHES)) {
    const current = base[id]
    if (!current) continue
    result[id] = {
      ...current,
      ...value,
      fields: mergeFields(current.fields, value.fields ?? []).filter(
        (item) => !value.removeFields?.includes(item.key)
      ),
      materials: value.materials ?? current.materials,
      validation: value.validation ?? current.validation,
      promptLimit: value.promptLimit ?? current.promptLimit,
      promptPlaceholderKey:
        value.promptPlaceholderKey ?? current.promptPlaceholderKey,
    }
  }
  return result
}
