import { describe, expect, it } from 'vitest'

import { inferMediaIntent } from '../media-intent'

describe('chat media intent', () => {
  it('maps an explicit trim request to the trim operation and duration', () => {
    expect(inferMediaIntent('将视频截取为2秒，先让我确认参数')).toEqual({
      operationId: 'trim',
      kind: 'video',
      initialParams: { start: 0, end: 2 },
    })
  })

  it('maps audio extraction and mute requests to their real operations', () => {
    expect(inferMediaIntent('提取这个视频的音轨')).toMatchObject({
      operationId: 'extract',
      kind: 'audio',
      inputKind: 'video',
    })
    expect(inferMediaIntent('把视频去声')?.operationId).toBe('mute')
  })

  it('does not intercept ordinary chat prompts', () => {
    expect(inferMediaIntent('帮我分析这个季度的增长')).toBeNull()
    expect(inferMediaIntent('写一份产品发布计划')).toBeNull()
  })
})
