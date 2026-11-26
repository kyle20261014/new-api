import { describe, expect, it } from 'vitest'

import { VIDEO_MODEL_CONFIGS } from '../data/video-models'
import { missingVideoRequirement } from '../lib/video-validation'
import type { AttachmentRef, VideoModelConfig } from '../types'

const material = (
  kind: AttachmentRef['kind'],
  slot?: string
): AttachmentRef => ({
  id: `${kind}-${slot ?? 'free'}`,
  name: `${kind}.bin`,
  mime: kind === 'image' ? 'image/png' : `${kind}/example`,
  size: 1024,
  kind,
  url: '',
  slot,
})

const config = (id: string): VideoModelConfig => {
  const found = VIDEO_MODEL_CONFIGS[id]
  if (!found) throw new Error(`missing ${id}`)
  return found
}

const field = (id: string, key: string) =>
  config(id).fields.find((item) => item.key === key)

describe('video audit overrides', () => {
  it('keeps the eight observed mode defaults selectable', () => {
    const expectations: Record<string, string> = {
      'video-004': '文生',
      'video-006': '参考生',
      'video-009': '参考生',
      'video-011': '自动',
      'video-032': '自动',
      'video-034': '自动',
      'video-048': '文生',
      'video-065': '自动',
    }
    for (const [id, value] of Object.entries(expectations)) {
      expect(field(id, 'mode')?.options, id).toContain(value)
      expect(field(id, 'mode')?.defaultValue, id).toBe(value)
    }
  })

  it('preserves all-in-one and first/last material roles', () => {
    const omni = config('video-032')
    expect(omni.flow).toBe('omni')
    expect(omni.materials.map((item) => [item.key, item.max])).toEqual([
      ['personImage', 1],
      ['referenceImage', 30],
      ['referenceVideo', 10],
      ['referenceAudio', 10],
    ])
    for (const id of ['video-033', 'video-035', 'video-059']) {
      expect(config(id).flow, id).toBe('first-last')
      expect(field(id, 'mode'), id).toBeUndefined()
      expect(
        config(id).materials.map((item) => item.key),
        id
      ).toEqual(['firstFrame', 'lastFrame'])
    }
    expect(config('video-016').materials.map((item) => item.key)).toEqual([
      'referenceImage',
    ])
    expect(config('video-016').materials[0]?.max).toBe(7)
  })

  it('exposes document/link without treating it as an image', () => {
    const slots = config('video-020').materials
    expect(slots.some((slot) => slot.accept === 'document')).toBe(true)
    expect(field('video-020', 'referenceLink')?.kind).toBe('text')
    expect(slots.some((slot) => slot.label === '文档/链接')).toBe(true)
  })

  it('carries known duration and resolution endpoints', () => {
    expect(field('video-049', 'duration')).toBeUndefined()
    expect(field('video-010', 'duration')?.options).toContain('16秒')
    expect(field('video-035', 'duration')?.options).not.toContain('30秒')
    expect(field('video-035', 'duration')?.defaultValue).toBe('4秒')
    expect(field('video-065', 'duration')?.options).not.toContain('30秒')
    expect(field('video-065', 'duration')?.defaultValue).toBe('4秒')
    expect(field('video-059', 'duration')?.options).toContain('1秒')
    expect(field('video-059', 'duration')?.defaultValue).toBe('1秒')
    expect(field('video-030', 'resolution')?.options).toEqual(
      expect.arrayContaining(['720P', '1080P', '4K', '8K'])
    )
    expect(field('video-005', 'resolution')?.options).toContain('4K')
    expect(field('video-057', 'duration')?.options).not.toContain('15秒')
    for (const id of ['video-070', 'video-071', 'video-072']) {
      expect(field(id, 'duration')?.options, id).not.toContain('15秒')
    }
  })

  it('keeps visible controls and quality candidates', () => {
    expect(field('video-041', 'mode')?.defaultValue).toBe('编辑视频')
    expect(field('video-030', 'fps')?.defaultValue).toBe('保持原帧率')
    expect(field('video-030', 'fps')?.options).not.toContain('30')
    expect(field('video-049', 'lipSync')?.defaultValue).toBe('关闭')
    expect(field('video-068', 'speechRate')?.defaultValue).toBe('1.1x')
    expect(field('video-036', 'offPeak')).toBeDefined()
    expect(field('video-057', 'multiShot')).toBeDefined()
    expect(field('video-024', 'quality')?.options).toContain('高品质模式')
    expect(field('video-055', 'quality')?.options).toContain('专业模式')
    expect(field('video-045', 'keepAudio')).toBeDefined()
    expect(field('video-050', 'orientation')).toBeDefined()
  })

  it('requires the first frame only on the two single-frame models', () => {
    for (const id of ['video-061', 'video-069']) {
      expect(
        config(id).materials.map((item) => item.key),
        id
      ).toEqual(['firstFrame'])
      expect(config(id).materials[0]?.required, id).toBe(true)
    }
    expect(config('video-066').materials.map((item) => item.key)).toEqual([
      'firstFrame',
      'referenceAudio',
    ])
  })

  it('uses real image caps and optional-only reference for the full model', () => {
    expect(config('video-068').materials[0]?.max).toBe(20)
    expect(config('video-068').materials[0]?.hintKey).toBe(
      'video.assetRecommend'
    )
    expect(config('video-002').materials[0]?.max).toBe(30)
    expect(config('video-009').materials.map((item) => item.max)).toEqual([
      30, 10, 10,
    ])
  })

  it('keeps observed defaults and resolution tiers for the SD family', () => {
    expect(field('video-013', 'version')?.defaultValue).toBe('标准')
    expect(field('video-013', 'resolution')?.defaultValue).toBe('720p')
    for (const id of ['video-028', 'video-038']) {
      expect(field(id, 'version')?.defaultValue, id).toBe('Mini')
      expect(field(id, 'resolution')?.defaultValue, id).toBe('480p')
      expect(field(id, 'resolution')?.optionsWhen, id).toEqual([
        {
          when: { key: 'version', values: ['Mini', '快速'] },
          options: ['480p', '720p'],
        },
      ])
    }
    for (const id of ['video-002', 'video-032']) {
      expect(field(id, 'aspect')?.defaultValue, id).toBe('自适应')
    }
    expect(field('video-068', 'aspect')?.defaultValue).toBe('9:16')
  })

  it('applies any-of groups and mode-conditional video requirements', () => {
    expect(missingVideoRequirement(config('video-015'), {}, [])).toBe(
      'video.ruleImage'
    )
    expect(
      missingVideoRequirement(config('video-021'), {}, [
        material('image', 'lastFrame'),
      ])
    ).toBeNull()
    expect(missingVideoRequirement(config('video-022'), {}, [])).toBe(
      'video.ruleImageOrVideo'
    )
    expect(
      missingVideoRequirement(config('video-022'), {}, [
        material('video', 'referenceVideo'),
      ])
    ).toBeNull()

    const six = config('video-006')
    expect(missingVideoRequirement(six, { mode: '参考生' }, [])).toBeNull()
    expect(
      missingVideoRequirement(six, { mode: '视频续写' }, [
        material('image', 'referenceImage'),
      ])
    ).toBe('video.extendVideoRequired')
    expect(
      missingVideoRequirement(six, { mode: '视频续写' }, [
        material('video', 'referenceVideo'),
      ])
    ).toBeNull()
  })

  it('keeps every select default inside its options and field keys unique', () => {
    for (const [id, item] of Object.entries(VIDEO_MODEL_CONFIGS)) {
      expect(new Set(item.fields.map((entry) => entry.key)).size, id).toBe(
        item.fields.length
      )
      for (const entry of item.fields) {
        if (entry.kind === 'select') {
          expect(entry.options, `${id}.${entry.key}`).toContain(
            entry.defaultValue
          )
        }
      }
    }
  })
})
