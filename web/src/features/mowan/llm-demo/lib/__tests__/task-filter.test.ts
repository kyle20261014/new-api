import { describe, expect, it } from 'vitest'

import type { AttachmentRef, MediaTask } from '../../types'
import {
  deriveReferenceMethod,
  matchesReferenceMethod,
  parseWebSearch,
} from '../task-filter'

const image: AttachmentRef = {
  id: 'image',
  name: 'image.png',
  mime: 'image/png',
  size: 1,
  kind: 'image',
  url: '',
}

const video: AttachmentRef = {
  ...image,
  id: 'video',
  name: 'video.mp4',
  mime: 'video/mp4',
  kind: 'video',
}

const task = (
  id: string,
  referenceMethod: MediaTask['referenceMethod'],
  materials: AttachmentRef[] = []
): MediaTask => ({
  id,
  category: 'video',
  modelId: 'video-009',
  modelName: 'SD 2.5 满血版',
  prompt: id,
  status: 'succeeded',
  progress: 100,
  createdAt: 1,
  params: {},
  materials,
  referenceMethod,
  attempts: [],
  activeAttempt: 0,
  charged: true,
})

describe('reference-method facts', () => {
  it('derives only the observed universal-reference and extension methods', () => {
    expect(deriveReferenceMethod({ mode: '全能参考' }, [image])).toBe(
      'reference'
    )
    expect(deriveReferenceMethod({ mode: '全能参考' }, [video])).toBe(
      'reference'
    )
    expect(deriveReferenceMethod({ mode: '视频续写' }, [video])).toBe('extend')
    expect(deriveReferenceMethod({ mode: '自动' }, [])).toBe('none')
    expect(deriveReferenceMethod({}, [])).toBe('unknown')
    expect(deriveReferenceMethod({}, [image])).toBe('reference')
  })

  it('does not let universal reference absorb extension tasks', () => {
    const referenceTask = task('reference', 'reference', [image])
    const extensionTask = task('extension', 'extend', [video])
    expect(matchesReferenceMethod(referenceTask, 'reference')).toBe(true)
    expect(matchesReferenceMethod(extensionTask, 'reference')).toBe(false)
    expect(matchesReferenceMethod(extensionTask, 'extend')).toBe(true)
    expect(matchesReferenceMethod(referenceTask, 'extend')).toBe(false)
  })
})

describe('strict web-search snapshot parsing', () => {
  it('accepts only recorded explicit values', () => {
    expect(parseWebSearch({ webSearch: '联网搜索' })).toBe(true)
    expect(parseWebSearch({ webSearch: '开启' })).toBe(true)
    expect(parseWebSearch({ webSearch: ' ON ' })).toBe(true)
    expect(parseWebSearch({ webSearch: 'true' })).toBe(true)
    expect(parseWebSearch({ webSearch: '关闭搜索' })).toBe(false)
    expect(parseWebSearch({ webSearch: '关闭' })).toBe(false)
    expect(parseWebSearch({ webSearch: 'off' })).toBe(false)
    expect(parseWebSearch({ webSearch: 'false' })).toBe(false)
  })

  it('keeps unknown and missing history values unknown', () => {
    expect(parseWebSearch({ webSearch: 'optional' })).toBeUndefined()
    expect(parseWebSearch({ webSearch: 'none' })).toBeUndefined()
    expect(parseWebSearch({ webSearch: '' })).toBeUndefined()
    expect(parseWebSearch({})).toBeUndefined()
  })
})
