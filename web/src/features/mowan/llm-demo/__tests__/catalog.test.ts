import { describe, expect, it } from 'vitest'

import { AUDIO_MODEL_CONFIGS } from '../data/audio-models'
import { MODELS } from '../data/catalog'
import { channelUnit } from '../data/channels'
import { IMAGE_MODEL_CONFIGS } from '../data/image-models'
import { VIDEO_MODEL_CONFIGS } from '../data/video-models'

describe('model catalog and per-model parameter coverage', () => {
  it('keeps the observed SD 2.0 availability and NEW state', () => {
    expect(MODELS.find((model) => model.id === 'video-001')).toMatchObject({
      rating: 98,
      badge: null,
    })
  })

  it('preserves explicitly declared token and per-second display units', () => {
    expect(channelUnit('image-001')).toBe('channel.perCall')
    expect(channelUnit('video-001')).toBe('channel.perCall')
    expect(channelUnit('image-002')).toBe('channel.perMillion')
    for (const model of MODELS.filter(
      (item) => item.category === 'video' && /按秒计费/.test(item.description)
    )) {
      expect(channelUnit(model.id), model.name).toBe('channel.perSecond')
    }
  })
  it('keeps the loaded Source video badges, percentages and missing percentages', () => {
    expect(MODELS.find((model) => model.id === 'video-006')?.badge).toBe('NEW')
    expect(MODELS.find((model) => model.id === 'video-002')?.badge).toBeNull()
    expect(MODELS.find((model) => model.id === 'video-005')?.rating).toBe(99)
    expect(MODELS.find((model) => model.id === 'video-004')?.rating).toBeNull()
    expect(IMAGE_MODEL_CONFIGS['image-001'].referenceMax).toBe(16)
  })
  it('contains all 143 models with unique ids and category counts', () => {
    expect(MODELS).toHaveLength(143)
    expect(new Set(MODELS.map((model) => model.id)).size).toBe(143)
    const counts = MODELS.reduce<Record<string, number>>((result, model) => {
      result[model.category] = (result[model.category] ?? 0) + 1
      return result
    }, {})
    expect(counts).toEqual({ chat: 40, image: 24, video: 73, audio: 6 })
  })

  it('has a typed image form for every image model', () => {
    const imageModels = MODELS.filter((model) => model.category === 'image')
    expect(imageModels).toHaveLength(24)
    for (const model of imageModels) {
      const config = IMAGE_MODEL_CONFIGS[model.id]
      expect(config, model.name).toBeDefined()
      expect(config.fields.length, model.name).toBeGreaterThan(0)
      expect(
        config.fields.some((field) => field.key === 'count'),
        model.name
      ).toBe(true)
    }
  })

  it('keeps conditional image fields and verified option sets', () => {
    const gifConfig = IMAGE_MODEL_CONFIGS['image-005']
    expect(gifConfig.special).toContain('gif')
    const format = gifConfig.fields.find((field) => field.key === 'format')
    expect(format?.options).toContain('GIF 动图')
    const ratio = gifConfig.fields.find((field) => field.key === 'ratio')
    expect(ratio?.disabledWhen).toEqual({ key: 'format', values: ['GIF 动图'] })
    const frames = gifConfig.fields.find((field) => field.key === 'gifFrames')
    expect(frames?.when).toEqual({ key: 'format', values: ['GIF 动图'] })
    expect(frames?.options).toEqual(['4 帧', '6 帧', '9 帧', '12 帧', '16 帧'])
    const interval = gifConfig.fields.find(
      (field) => field.key === 'gifInterval'
    )
    expect(interval?.options).toEqual([
      '100 毫秒',
      '200 毫秒',
      '300 毫秒',
      '500 毫秒',
      '1000 毫秒',
    ])

    const customRatio = IMAGE_MODEL_CONFIGS['image-001'].fields.find(
      (field) => field.key === 'ratioWidth'
    )
    expect(customRatio?.when).toEqual({ key: 'ratio', values: ['自定义比例'] })
    expect(customRatio?.kind).toBe('number')
  })

  it('has a form for every video and audio model', () => {
    const videoModels = MODELS.filter((model) => model.category === 'video')
    expect(videoModels).toHaveLength(73)
    for (const model of videoModels) {
      const config = VIDEO_MODEL_CONFIGS[model.id]
      expect(config, model.name).toBeDefined()
      expect(config.flow, model.name).toBeTruthy()
      expect(config.fields.length, model.name).toBeGreaterThan(0)
    }
    expect(Object.keys(AUDIO_MODEL_CONFIGS)).toHaveLength(6)
    expect(
      AUDIO_MODEL_CONFIGS['audio-001'].fields.map((field) => field.key)
    ).toEqual(expect.arrayContaining(['version', 'mode', 'gender']))
    expect(AUDIO_MODEL_CONFIGS['audio-002'].clone).toBe(true)
    expect(AUDIO_MODEL_CONFIGS['audio-005'].voicePicker).toBe(true)
  })

  it('keeps every select default selectable and preserves current video modes', () => {
    for (const config of Object.values(VIDEO_MODEL_CONFIGS)) {
      for (const field of config.fields) {
        if (field.kind !== 'select') continue
        expect(field.options, `${field.key}: ${field.defaultValue}`).toContain(
          field.defaultValue
        )
      }
    }

    const expected: Record<string, string[]> = {
      'video-004': ['文生', '参考生'],
      'video-006': ['参考生', '视频续写'],
      'video-009': ['参考生', '视频续写'],
      'video-011': ['自动', '参考生'],
      'video-032': ['自动', '全能参考'],
      'video-034': ['自动', '首帧', '首尾帧'],
      'video-048': ['文生', '参考生'],
      'video-065': ['自动', '参考生'],
      'video-041': ['视频参考', '编辑视频'],
      'video-061': ['首帧'],
    }
    const current: Record<string, string> = {
      'video-041': '编辑视频',
    }
    for (const [id, modes] of Object.entries(expected)) {
      const mode = VIDEO_MODEL_CONFIGS[id]?.fields.find(
        (field) => field.key === 'mode'
      )
      expect(mode?.options, id).toEqual(modes)
      expect(mode?.defaultValue, id).toBe(current[id] ?? modes[0])
    }
  })

  it('keeps reference-first video materials optional after mode changes', () => {
    for (const id of ['video-006', 'video-009']) {
      const config = VIDEO_MODEL_CONFIGS[id]
      const mode = config.fields.find((field) => field.key === 'mode')
      expect(mode?.defaultValue, id).toBe('参考生')
      expect(
        config.materials.every((slot) => !slot.required),
        id
      ).toBe(true)
      expect(
        config.materials.map((slot) => slot.accept),
        id
      ).toEqual(expect.arrayContaining(['image', 'video', 'audio']))
    }
  })
})
