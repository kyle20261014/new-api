import { describe, expect, it } from 'vitest'

import { VIDEO_MODEL_CONFIGS } from '../data/video-models'
import {
  materialLabel,
  paramHint,
  paramLabel,
  paramOption,
} from '../lib/param-display'

const HAN = /[\u3400-\u9fff]/u

describe('video parameter localization coverage', () => {
  it('has no Chinese residue in en/fr/ru/vi across all 73 video configs', () => {
    const failures: string[] = []
    for (const [id, model] of Object.entries(VIDEO_MODEL_CONFIGS)) {
      for (const language of ['en', 'fr', 'ru', 'vi'] as const) {
        const check = (kind: string, key: string, output: string) => {
          if (HAN.test(output)) {
            failures.push(`${id}/${language}/${kind}/${key}: ${output}`)
          }
        }
        for (const field of model.fields) {
          check('label', field.key, paramLabel(field, language))
          check('hint', field.key, paramHint(field, language))
          for (const option of field.options) {
            check(`option:${option}`, field.key, paramOption(option, language))
          }
        }
        for (const slot of model.materials) {
          check('material', slot.key, materialLabel(slot.label, language))
        }
      }
    }
    expect(failures).toEqual([])
  })

  it('keeps zhCN machine-facing labels unchanged', () => {
    for (const model of Object.values(VIDEO_MODEL_CONFIGS)) {
      for (const field of model.fields) {
        expect(paramLabel(field, 'zhCN')).toBe(field.label)
        expect(paramHint(field, 'zhCN')).toBe(field.hint ?? '')
        for (const option of field.options) {
          expect(paramOption(option, 'zhCN')).toBe(option)
        }
      }
      for (const slot of model.materials) {
        expect(materialLabel(slot.label, 'zhCN')).toBe(slot.label)
      }
    }
  })
})
