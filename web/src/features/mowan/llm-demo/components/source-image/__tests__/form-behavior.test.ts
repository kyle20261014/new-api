import { describe, expect, it } from 'vitest'

import {
  defaultImageSettings,
  imageFieldValues,
  imageLoops,
  imageRequestParameters,
  imageRunIdentityCurrent,
  localImageFixtureIds,
  normalizeImageForm,
  toggleImageField,
  validateImageRequest,
  visibleImageField,
} from '../../../data/source-image-local'
import {
  SOURCE_IMAGE_AGENTS,
  isSourceImageAgentId,
} from '../../../data/source-image-registry'
import { SOURCE_IMAGE_MESSAGES } from '../../../i18n/source-image-messages'

function definition(id: string) {
  const result = SOURCE_IMAGE_AGENTS.find((agent) => agent.id === id)
  if (!result) throw new Error(`Missing image definition: ${id}`)
  return result
}
function field(id: string, key: string) {
  const result = definition(id).fields.find((item) => item.key === key)
  if (!result) throw new Error(`Missing image field: ${id}/${key}`)
  return result
}

describe('Source image starter contracts', () => {
  it('routes exactly the 15 image S2 agents and translates every field option in seven languages', () => {
    expect(SOURCE_IMAGE_AGENTS).toHaveLength(15)
    expect(new Set(SOURCE_IMAGE_AGENTS.map((agent) => agent.id)).size).toBe(15)
    expect(isSourceImageAgentId('ppt')).toBe(false)
    for (const agent of SOURCE_IMAGE_AGENTS) {
      expect(isSourceImageAgentId(agent.id)).toBe(true)
      expect(agent.maxImages).toBe(9)
      for (const field of agent.fields) {
        for (const key of [
          field.label,
          ...field.options.map((option) => option.label),
        ]) {
          expect(SOURCE_IMAGE_MESSAGES[key]).toHaveLength(7)
          expect(
            SOURCE_IMAGE_MESSAGES[key].every((text) => text.trim().length > 0)
          ).toBe(true)
        }
      }
    }
  })

  it('rejects chip-only requests, accepts text or images, and enforces the real material/text limits', () => {
    for (const agent of SOURCE_IMAGE_AGENTS) {
      expect(validateImageRequest('', 0, agent.maxImages)).toBe('required')
      expect(validateImageRequest('  ', 1, agent.maxImages)).toBeNull()
      expect(
        validateImageRequest('draw a chair', 0, agent.maxImages)
      ).toBeNull()
      expect(validateImageRequest('draw a chair', 10, agent.maxImages)).toBe(
        'limit'
      )
      expect(validateImageRequest('x'.repeat(5001), 0, agent.maxImages)).toBe(
        'limit'
      )
    }
  })

  it('keeps image delivery mandatory and at least one portrait category selected', () => {
    const commerce = definition('dianshangs2')
    const delivery = field('dianshangs2', '交付内容')
    const form = normalizeImageForm(commerce)
    expect(
      imageFieldValues(
        toggleImageField(commerce, form, delivery, '图片'),
        '交付内容'
      )
    ).toContain('图片')
    const portrait = definition('xiezhens2')
    const kind = field('xiezhens2', '写真类型')
    expect(
      imageFieldValues(
        toggleImageField(portrait, normalizeImageForm(portrait), kind, '写真'),
        '写真类型'
      )
    ).toEqual(['写真'])
  })

  it('clears ID background and its custom value when ID photography is removed', () => {
    const portrait = definition('xiezhens2')
    const kind = field('xiezhens2', '写真类型')
    const background = field('xiezhens2', '证件照底色')
    const form = normalizeImageForm(portrait, {
      写真类型: ['写真', '证件照'],
      证件照底色: ['蓝底'],
      '证件照底色:custom': 'custom blue',
    })
    const next = toggleImageField(portrait, form, kind, '证件照')
    expect(visibleImageField(background, next)).toBe(false)
    expect(next['证件照底色']).toEqual([])
    expect(next['证件照底色:custom']).toBeUndefined()
    expect(imageRequestParameters(portrait, next)['证件照底色']).toBeUndefined()
  })

  it('restores saved selections, enforces independent single fields and clips custom request parameters', () => {
    const home = definition('jiazhuangs2')
    const form = normalizeImageForm(home, {
      空间类型: field('jiazhuangs2', '空间类型').options.map(
        (option) => option.value
      ),
      房屋现状: field('jiazhuangs2', '房屋现状').options.map(
        (option) => option.value
      ),
      '空间类型:custom': 'x'.repeat(100),
    })
    expect(imageFieldValues(form, '空间类型')).toHaveLength(12)
    expect(imageFieldValues(form, '房屋现状')).toHaveLength(1)
    expect(String(form['空间类型:custom'])).toHaveLength(50)
    expect(
      imageRequestParameters(home, form)['空间类型']?.length
    ).toBeLessThanOrEqual(99)
    const persisted = JSON.stringify(form)
    expect(normalizeImageForm(home, JSON.parse(persisted))).toEqual(form)
  })

  it('uses source settings defaults and clamps inspection rounds to 1 through 3', () => {
    expect(defaultImageSettings()).toMatchObject({
      chatModelId: '',
      channelId: null,
      imageModelIds: [],
      outputLanguage: 'adaptive',
      routing: 'auto',
      search: true,
      scrape: true,
      checkProduct: false,
      loops: 1,
    })
    expect([undefined, Number.NaN, 0, 2.9, 4].map(imageLoops)).toEqual([
      1, 1, 1, 2, 3,
    ])
  })

  it('reproduces real local images after Run restoration and changes results with meaningful inputs', () => {
    const agent = definition('wannengs2')
    const form = normalizeImageForm(agent)
    const settings = defaultImageSettings()
    const first = localImageFixtureIds(agent, 'chair', form, settings)
    const savedForm = JSON.stringify(form)
    const savedSettings = JSON.stringify(settings)
    expect(
      localImageFixtureIds(
        agent,
        'chair',
        JSON.parse(savedForm),
        JSON.parse(savedSettings)
      )
    ).toEqual(first)
    expect(
      first.every((id) =>
        ['image-landscape', 'image-portrait', 'image-transparent'].includes(id)
      )
    ).toBe(true)
    const variants = new Set(
      ['chair', 'chair 2', 'red chair', 'blue chair'].map((input) =>
        localImageFixtureIds(agent, input, form, settings).join(',')
      )
    )
    expect(variants.size).toBeGreaterThan(1)
  })

  it('rejects completion from another agent, another run or a superseded draft', () => {
    const origin = { agentId: 'wannengs2', runId: null }
    expect(imageRunIdentityCurrent(origin, origin)).toBe(true)
    expect(
      imageRunIdentityCurrent(origin, { agentId: 'haibaos2', runId: null })
    ).toBe(false)
    expect(
      imageRunIdentityCurrent(origin, { agentId: 'wannengs2', runId: 'run-2' })
    ).toBe(false)
  })
})
