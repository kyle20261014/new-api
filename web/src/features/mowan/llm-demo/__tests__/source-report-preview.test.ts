import { expect, it } from 'vitest'

import {
  advanceReportPreview,
  createReportPreview,
  reportSceneState,
} from '../lib/source-report-preview'

it('keeps the Source marketing scene bounded and resets after its complete cycle', () => {
  const initial = createReportPreview()
  expect(initial.kuai).toHaveLength(88)
  expect(initial.wenDang.map((item) => item.yeShu)).toEqual([286, 198, 4])
  let state = initial
  const phases = new Set<string>()
  for (let index = 0; index < 200 && state.jieDuan !== '完成'; index++) {
    state = advanceReportPreview(state, () => 0.2)
    phases.add(state.jieDuan)
    expect(
      state.kuai.filter((item) => item.zhuangTai === '抽取中').length
    ).toBeLessThanOrEqual(5)
  }
  expect(phases).toEqual(new Set(['解析', '抽取', '核验', '撰写', '完成']))
  expect(state).toMatchObject({
    jieDuan: '完成',
    zhengJu: 176,
    chongTu: 3,
    zhuanXie: 1,
  })
  expect(initial.kuai.every((item) => item.zhuangTai === '待抽取')).toBe(true)
  expect(Object.keys(reportSceneState(state))).toEqual([
    'jieDuan',
    'zhuangTai',
    'wenDang',
    'kuai',
    'zhengJu',
    'chongTu',
    'zhuanXie',
  ])
  for (let index = 0; index < 13; index++) {
    state = advanceReportPreview(state, () => 0.2)
  }
  expect(state).toEqual(initial)
})
