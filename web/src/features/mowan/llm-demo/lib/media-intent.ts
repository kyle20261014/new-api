import type { ProcessParams } from '../components/MediaProcessing'

export interface MediaIntent {
  operationId: string
  kind: 'image' | 'video' | 'audio'
  inputKind?: 'image' | 'video' | 'audio'
  initialParams: Partial<ProcessParams>
}

const MEDIA_WORDS =
  /视频|影片|短片|音频|音轨|录音|媒体|图片|图像|media|video|audio|image/i
const MEDIA_ACTIONS =
  /截取|剪取|裁剪|去声|静音|消音|提取.*音轨|格式转换|压缩|变速|调整音量|拼接|合并|旋转|翻转|抽帧|截图/i

export function inferMediaIntent(prompt: string): MediaIntent | null {
  if (!MEDIA_WORDS.test(prompt) || !MEDIA_ACTIONS.test(prompt)) return null

  const seconds = /(\d+(?:\.\d+)?)\s*(?:秒|s\b)/i.exec(prompt)
  const duration = seconds ? Number(seconds[1]) : undefined
  let kind: MediaIntent['kind'] = 'video'
  if (/音频|音轨|录音|audio/i.test(prompt)) {
    kind = 'audio'
  } else if (
    /图片|图像|image/i.test(prompt) &&
    !/视频|影片|短片|video/i.test(prompt)
  ) {
    kind = 'image'
  }

  if (/提取.*音轨/.test(prompt)) {
    return {
      operationId: 'extract',
      kind: 'audio',
      inputKind: 'video',
      initialParams: {},
    }
  }
  if (/去声|静音|消音/.test(prompt)) {
    return { operationId: 'mute', kind: 'video', initialParams: {} }
  }
  if (/变速/.test(prompt)) {
    return {
      operationId: 'speed',
      kind: 'video',
      initialParams: { speed: 1.5 },
    }
  }
  if (/调整音量/.test(prompt)) {
    return {
      operationId: 'volume',
      kind,
      initialParams: { volume: 80 },
    }
  }
  if (/拼接|合并/.test(prompt)) {
    return {
      operationId: 'join',
      kind: 'video',
      initialParams: { join: 2 },
    }
  }
  if (/旋转/.test(prompt)) {
    return {
      operationId: 'rotate',
      kind: 'video',
      initialParams: { rotate: 90 },
    }
  }
  if (/翻转/.test(prompt)) {
    return {
      operationId: 'flip',
      kind: 'video',
      initialParams: { flip: 'horizontal' },
    }
  }
  if (/抽帧|截图/.test(prompt)) {
    return {
      operationId: 'screenshot',
      kind: 'video',
      initialParams: { start: duration ?? 1 },
    }
  }
  if (/压缩/.test(prompt) && kind === 'image') {
    return { operationId: 'compress', kind: 'image', initialParams: {} }
  }
  return {
    operationId: 'trim',
    kind,
    initialParams: { start: 0, end: duration ?? 2 },
  }
}
