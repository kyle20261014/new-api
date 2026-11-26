import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FIXTURES } from '../../../data/artifacts'
import { MODELS } from '../../../data/catalog'
import {
  independentInitial,
  independentTaskResult,
  type IndependentNode,
  type SourceIndependentSnapshot,
} from '../../../data/source-independent-state'
import { VIDEO_MODEL_CONFIGS } from '../../../data/video-models'
import { abortAllTimers, startMediaTask } from '../../../lib/task-engine'
import { useDemoStore } from '../../../store'
import type { AttachmentRef } from '../../../types'
import { legacyNodeGenerationPlans } from '../legacy-node-generation'

const reference: AttachmentRef = {
  id: 'upload-reference',
  assetId: 'owned-reference',
  name: 'product.png',
  kind: 'image',
  mime: 'image/png',
  size: 32,
  url: 'blob:owned-reference',
}
function row(
  id: string,
  kind: 'image' | 'video' | 'text' = 'image'
): IndependentNode {
  const stage = { video: 'video', text: 'product', image: 'batchImage' }[kind]
  const modelId = { video: 'video-001', text: 'chat-001', image: 'image-001' }[
    kind
  ]
  return {
    id,
    kind,
    stage,
    text: `Prompt ${id}`,
    x: 0,
    y: 0,
    params: { modelId, assetIds: JSON.stringify([reference.assetId]) },
  }
}
function snapshot(nodes = [row('selected')]): SourceIndependentSnapshot {
  const state = independentInitial('dianshang')
  state.nodes = nodes
  state.materials = [{ ...reference }]
  state.form = {
    ...state.form,
    activeStage: nodes[0]?.id ?? '',
    legacyBatchIds: '[]',
    'legacy.chatModels': '["chat-001","chat-002"]',
    legacyPromptLanguage: 'English',
    legacyRouting: '速度优先',
    planningImageCap: 30,
  }
  return state
}

beforeEach(() => {
  localStorage.clear()
  useDemoStore.setState(useDemoStore.getInitialState())
  vi.useFakeTimers()
})
afterEach(() => {
  abortAllTimers()
  vi.useRealTimers()
  localStorage.clear()
})

describe('Legacy3 pure request planning', () => {
  it.each(['__proto__', 'constructor', 'toString'])(
    'rejects inherited routing name %s at the request boundary',
    (routing) => {
      const state = snapshot()
      expect(legacyNodeGenerationPlans('dianshang', state)).toHaveLength(1)
      state.form.legacyRouting = routing
      expect(legacyNodeGenerationPlans('dianshang', state)).toBeNull()
    }
  )

  it('single targets only activeStage; explicit batches keep each real row model, prompt, canonical refs and params without mutating input', () => {
    const first = row('first')
    const second = row('second')
    second.params = {
      ...second.params,
      modelId: 'image-002',
      visual: 'Second visual',
      'param.ratio': '9:16 竖屏',
      'param.count': '3条',
      routing: '价格优先',
      promptLanguage: '日本語',
    }
    const state = snapshot([first, second])
    state.form['legacy.params.image-001'] = JSON.stringify({
      ratio: '16:9 横屏',
      count: '5条',
    })
    state.form['legacy.params.image-002'] = JSON.stringify({
      ratio: '1:1 正方形',
      count: '1条',
    })
    const before = structuredClone(state)
    const single = legacyNodeGenerationPlans('dianshang', state)
    expect(single).toHaveLength(1)
    expect(single?.[0]).toMatchObject({
      nodeId: 'first',
      input: {
        modelId: 'image-001',
        prompt: 'Prompt first',
        params: {
          count: '5条',
          ratio: '16:9 横屏',
          aspect: '16:9',
          promptLanguage: 'English',
          channelStrategy: 'speed',
        },
      },
    })
    expect(single?.[0].input.params.planningImageCap).toBeUndefined()
    expect(single?.[0].input.params.sourceRunId).toBeUndefined()
    expect(single?.[0].input.materials.map((item) => item.assetId)).toEqual([
      'owned-reference',
    ])
    expect(state).toEqual(before)
    state.form.legacyBatchIds = '["second","first"]'
    const plans = legacyNodeGenerationPlans('tongyongyijianshengtu', state)
    expect(plans?.map((plan) => plan.nodeId)).toEqual(['second', 'first'])
    expect(plans?.[0].input).toMatchObject({
      modelId: 'image-002',
      prompt: 'Second visual',
      params: {
        count: '3条',
        ratio: '9:16 竖屏',
        aspect: '9:16',
        routing: '价格优先',
        channelStrategy: 'price',
        promptLanguage: '日本語',
      },
    })
    expect(plans?.[0].input.materials[0] === state.materials[0]).toBe(false)
    const text = snapshot([row('chat', 'text')])
    expect(legacyNodeGenerationPlans('dianshang', text)).toEqual([])
    expect(text.form['legacy.chatModels']).toBe('["chat-001","chat-002"]')
  })

  it('unknown or foreign rows/models/refs and malformed or unsupported params reject the whole request instead of fallback', () => {
    const base = snapshot()
    const invalid: Array<(state: SourceIndependentSnapshot) => void> = [
      (state) => {
        state.form.activeStage = 'foreign-node'
      },
      (state) => {
        state.form.legacyBatchIds = '["selected","foreign-node"]'
      },
      (state) => {
        state.form.legacyBatchIds = '["selected","selected"]'
      },
      (state) => {
        state.form.legacyBatchIds = 'not-json'
      },
      (state) => {
        state.nodes.push({ ...row('selected') })
      },
      (state) => {
        state.nodes[0].params = {
          ...state.nodes[0].params,
          modelId: 'not-a-model',
        }
      },
      (state) => {
        state.nodes[0].params = {
          ...state.nodes[0].params,
          modelId: 'chat-001',
        }
      },
      (state) => {
        state.form['legacy.chatModels'] = '["image-001"]'
      },
      (state) => {
        state.nodes[0].stage = 'video'
      },
      (state) => {
        state.nodes[0].params = {
          ...state.nodes[0].params,
          assetIds: '["foreign-asset"]',
        }
      },
      (state) => {
        state.nodes[0].params = {
          ...state.nodes[0].params,
          assetIds: '["upload-reference"]',
        }
      },
      (state) => {
        state.nodes[0].params = {
          ...state.nodes[0].params,
          assetIds: '["owned-reference","owned-reference"]',
        }
      },
      (state) => {
        state.nodes[0].params = {
          ...state.nodes[0].params,
          'param.count': '30条',
        }
      },
      (state) => {
        state.nodes[0].params = {
          ...state.nodes[0].params,
          'param.count': '自定义数量',
        }
      },
      (state) => {
        state.nodes[0].params = {
          ...state.nodes[0].params,
          'param.ratio': '9:99 forged',
        }
      },
      (state) => {
        state.nodes[0].params = {
          ...state.nodes[0].params,
          'param.sourceRunId': 'forged',
        }
      },
      (state) => {
        state.nodes[0].params = {
          ...state.nodes[0].params,
          'param.ratio': '自定义比例',
          'param.ratioWidth': 'NaN',
        }
      },
      (state) => {
        state.form['legacy.params.image-001'] = '{"count":null}'
      },
      (state) => {
        state.form['legacy.params.image-001'] = '{"ratioWidth":1e999}'
      },
      (state) => {
        state.materials[0].kind = 'video'
      },
    ]
    for (const mutate of invalid) {
      const state = structuredClone(base)
      mutate(state)
      expect(legacyNodeGenerationPlans('dianshang', state)).toBeNull()
    }
    expect(legacyNodeGenerationPlans('dianshangshipins2', base)).toBeNull()
    expect(legacyNodeGenerationPlans('dianshang', base, [])).toBeNull()
    const refs = snapshot()
    refs.materials = Array.from({ length: 10 }, (_, index) => ({
      ...reference,
      id: `upload-${index}`,
      assetId: `owned-${index}`,
    }))
    refs.nodes[0].params = {
      modelId: 'image-001',
      assetIds: JSON.stringify(
        refs.materials.slice(0, 9).map((item) => item.assetId)
      ),
    }
    expect(
      legacyNodeGenerationPlans('dianshang', refs)?.[0].input.materials
    ).toHaveLength(9)
    refs.nodes[0].params.assetIds = JSON.stringify(
      refs.materials.map((item) => item.assetId)
    )
    expect(legacyNodeGenerationPlans('dianshang', refs)).toBeNull()
  })

  it('old video needs actual image refs and obeys captured required slots and count options; custom ratio must be positive', () => {
    const state = snapshot([row('video', 'video')])
    state.nodes[0].params = {
      ...state.nodes[0].params,
      'param.count': '4条',
      'param.aspect': '9:16',
    }
    const plans = legacyNodeGenerationPlans('dianshangshipin', state)
    expect(plans).toHaveLength(1)
    expect(plans?.[0].input).toMatchObject({
      category: 'video',
      params: { count: '4条', aspect: '9:16' },
      materials: [{ assetId: 'owned-reference', slot: 'referenceImage' }],
    })
    state.nodes[0].params = { ...state.nodes[0].params, 'param.count': '5条' }
    expect(legacyNodeGenerationPlans('dianshangshipin', state)).toBeNull()
    state.nodes[0].params = { modelId: 'video-001', assetIds: '[]' }
    expect(legacyNodeGenerationPlans('dianshangshipin', state)).toBeNull()
    state.nodes[0].params = {
      modelId: 'video-006',
      assetIds: '["owned-reference"]',
      'param.mode': '视频续写',
    }
    expect(legacyNodeGenerationPlans('dianshangshipin', state)).toBeNull()
    const firstLast = Object.entries(VIDEO_MODEL_CONFIGS).find(
      ([, config]) =>
        config.flow === 'first-last' &&
        config.materials.filter(
          (slot) => slot.accept === 'image' && slot.max === 1
        ).length === 2 &&
        !config.materials.some(
          (slot) => slot.required && slot.accept !== 'image'
        )
    )
    expect(firstLast).toBeDefined()
    if (!firstLast) throw new Error('Captured first/last model missing')
    state.nodes[0].params = {
      modelId: firstLast[0],
      assetIds: '["owned-reference"]',
    }
    expect(
      legacyNodeGenerationPlans('dianshangshipin', state)?.[0].input.materials
    ).toHaveLength(1)
    state.materials.push({
      ...reference,
      id: 'upload-last',
      assetId: 'owned-last',
    })
    state.nodes[0].params.assetIds = '["owned-reference","owned-last"]'
    expect(
      legacyNodeGenerationPlans(
        'dianshangshipin',
        state
      )?.[0].input.materials.map((item) => item.slot)
    ).toEqual(
      firstLast[1].materials
        .filter((slot) => slot.accept === 'image')
        .map((slot) => slot.key)
    )
    const image = snapshot()
    image.nodes[0].params = {
      ...image.nodes[0].params,
      'param.ratio': '自定义比例',
      'param.ratioWidth': '7',
      'param.ratioHeight': '3',
    }
    expect(
      legacyNodeGenerationPlans('dianshang', image)?.[0].input.params.aspect
    ).toBe('7:3')
    image.nodes[0].params['param.ratioHeight'] = '0'
    expect(legacyNodeGenerationPlans('dianshang', image)).toBeNull()
    expect(MODELS).toHaveLength(143)
  })

  it('real Core keeps four typed videos plus image count and trusted node provenance through the existing fixture/asset/ledger/result path', async () => {
    const video = row('actual-video', 'video')
    video.params = {
      ...video.params,
      'param.count': '4条',
      'param.aspect': '9:16',
    }
    const image = row('actual-image')
    image.stage = 'firstFrame'
    image.params = {
      ...image.params,
      'param.count': '3条',
      'param.ratio': '9:16 竖屏',
    }
    const state = snapshot([video, image])
    state.form.legacyBatchIds = '["actual-video","actual-image"]'
    state.form.outputLanguage = 'ja'
    const plans = legacyNodeGenerationPlans('dianshangshipin', state)
    expect(plans).toHaveLength(2)
    if (!plans) throw new Error('Valid media plans missing')
    const ids = plans.map((plan) =>
      startMediaTask({
        ...plan.input,
        params: {
          ...plan.input.params,
          sourceAgent: 'dianshangshipin',
          sourceRunId: 'owned-run',
          sourceNodeId: plan.nodeId,
        },
      })
    )
    state.form.mediaTaskIds = JSON.stringify(ids)
    await vi.runAllTimersAsync()
    const store = useDemoStore.getState()
    const tasks = ids.map((id) => store.tasks.find((task) => task.id === id))
    expect(tasks.map((task) => task?.status)).toEqual([
      'succeeded',
      'succeeded',
    ])
    expect(tasks.map((task) => task?.artifacts?.length)).toEqual([4, 3])
    expect(tasks[0]?.materials[0].assetId).toBe('owned-reference')
    expect(
      tasks[0]?.artifacts?.every(
        (item) =>
          item.mime === 'video/mp4' &&
          FIXTURES.some((fixture) => fixture.demo && fixture.url === item.url)
      )
    ).toBe(true)
    expect(
      tasks[1]?.artifacts?.every((item) => item.mime === 'image/jpeg')
    ).toBe(true)
    const result = independentTaskResult(state, store.tasks, FIXTURES, {
      id: 'owned-run',
      agentId: 'dianshangshipin',
    })
    expect(result?.status).toBe('complete')
    expect(
      result?.outputs.filter((output) => output.nodeId === 'actual-video')
    ).toHaveLength(4)
    expect(
      result?.outputs.filter((output) => output.nodeId === 'actual-image')
    ).toHaveLength(3)
    expect(
      result?.outputs.every(
        (output) =>
          output.language === 'ja' && !!output.fixtureId && !!output.assetId
      )
    ).toBe(true)
    expect(
      independentTaskResult(state, store.tasks, FIXTURES, {
        id: 'foreign-run',
        agentId: 'dianshangshipin',
      })?.outputs
    ).toEqual([])
    expect(
      store.ledger.filter((entry) => ids.includes(entry.taskId))
    ).toHaveLength(2)
    expect(
      store.assets.filter((asset) =>
        result?.outputs.some((output) => output.assetId === asset.id)
      )
    ).toHaveLength(7)
  })
})
