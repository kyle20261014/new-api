import { MODELS } from '../../data/catalog'
import { SKILLS } from '../../data/skills'
import {
  validRegion,
  validStoryMusic,
  independentImageSize,
  parseLrc,
  maskPoints,
  type IndependentOutput,
  type SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import type { MessageKey } from '../../i18n/messages'
import { independentKey } from '../../i18n/source-independent-messages'
import { deleteAssetBlob, saveAssetBlob } from '../../lib/asset-store'
import { fileKind, newId } from '../../lib/format'
import { encodeCanvasImage } from '../../lib/media-image'
import { useDemoStore } from '../../store'
import { legacyIds, legacyParameterValues } from './legacy-node-model'
import { multiModelContext } from './multi-model-helpers'
import { productImageSize, productRenderSnapshots } from './product-render'

interface Metadata {
  kind: 'image' | 'video' | 'audio'
  duration?: number
  width?: number
  height?: number
}
export async function validateIndependentFile(
  id: string,
  file: File,
  portrait: boolean | 'product' = false
): Promise<Metadata> {
  const kind = fileKind(file.type, file.name)
  if (!['image', 'video', 'audio'].includes(kind)) {
    throw new Error('ind.fileType')
  }
  if (
    id === 'imageedit' &&
    (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
      file.size > 30 * 1024 ** 2)
  ) {
    throw new Error('ind.imageLimits')
  }
  if (id === 'shuziren' && portrait) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      throw new Error('ind.fileType')
    }
    if (portrait === true && file.size > 20 * 1024 ** 2) {
      throw new Error('ind.portraitLimits')
    }
    if (portrait === 'product' && file.size > 10 * 1024 ** 2) {
      throw new Error('ind.avatarProductLimits')
    }
  }
  if (
    id === 'videoerase' &&
    (kind !== 'video' || file.size > 200 * 1024 ** 2)
  ) {
    throw new Error('ind.videoLimits')
  }
  if (
    id === 'yinyuemv' &&
    (kind !== 'audio' ||
      !/\.(mp3|wav)$/i.test(file.name) ||
      file.size > 50 * 1024 ** 2)
  ) {
    throw new Error('ind.audioLimits')
  }
  if (id === 'gushizhuanshipin' && kind === 'audio' && !validStoryMusic(file)) {
    throw new Error('ind.bgmLimits')
  }
  const wanted = ['baokuanfuke', 'videoerase'].includes(id)
    ? ['video']
    : ['image']
  if (id === 'yinyuemv') wanted.splice(0, 1, 'audio')
  if (id === 'gushizhuanshipin') wanted.push('audio')
  if (id === 'baokuanfuke') {
    wanted.push('audio', 'image')
    if (
      kind === 'audio' &&
      (!file.type.startsWith('audio/') ||
        !/\.(mp3|wav|m4a|aac|flac|ogg)$/i.test(file.name))
    ) {
      throw new Error('ind.fileType')
    }
    // ponytail: local 50 MiB audio safety limit; Source chunked-upload server limit is unknown.
    if (kind === 'audio' && file.size > 50 * 1024 ** 2) {
      throw new Error('ind.localUploadLimit')
    }
  }
  if (!id.startsWith('wuxianhuabu') && !wanted.includes(kind)) {
    throw new Error('ind.fileType')
  }
  // ponytail: conservative 200 MiB local browser cap where Source upload config is unavailable.
  if (file.size > 200 * 1024 ** 2) throw new Error('ind.localUploadLimit')
  if (kind === 'image') {
    const image = await createImageBitmap(file)
    const metadata: Metadata = {
      kind: 'image',
      width: image.width,
      height: image.height,
    }
    image.close()
    const width = metadata.width ?? 0,
      height = metadata.height ?? 0
    if (
      id === 'imageedit' &&
      (width < 64 ||
        height < 64 ||
        width > 8192 ||
        height > 8192 ||
        width * height > 36000000)
    ) {
      throw new Error('ind.imageLimits')
    }
    return metadata
  }
  return new Promise<Metadata>((resolve, reject) => {
    const media = document.createElement(kind === 'video' ? 'video' : 'audio')
    const url = URL.createObjectURL(file)
    let settled = false
    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      const width =
        media instanceof HTMLVideoElement ? media.videoWidth : undefined
      const height =
        media instanceof HTMLVideoElement ? media.videoHeight : undefined
      const duration = media.duration
      media.removeAttribute('src')
      media.load()
      URL.revokeObjectURL(url)
      if (error) {
        reject(error)
        return
      }
      if (!Number.isFinite(duration) || duration <= 0) {
        reject(new Error('ind.metadataFailed'))
        return
      }
      if (
        id === 'videoerase' &&
        (duration > 600.5 || Math.min(width ?? 0, height ?? 0) > 2160)
      ) {
        reject(new Error('ind.videoLimits'))
        return
      }
      if (id === 'yinyuemv' && (duration < 15 || duration > 600)) {
        reject(new Error('ind.audioLimits'))
        return
      }
      resolve({
        kind: kind === 'video' ? 'video' : 'audio',
        duration,
        width,
        height,
      })
    }
    const timer = window.setTimeout(
      () => finish(new Error('ind.metadataFailed')),
      15000
    )
    media.preload = 'metadata'
    media.addEventListener('loadedmetadata', () => finish(), { once: true })
    media.addEventListener(
      'error',
      () => finish(new Error('ind.metadataFailed')),
      { once: true }
    )
    media.src = url
  })
}
export function textOutputs(
  id: string,
  state: SourceIndependentSnapshot,
  t: (key: MessageKey, params?: Record<string, string | number>) => string
): IndependentOutput[] {
  const prompt = String(state.form.prompt)
  const fields = [
    ['project', 'ind.project'],
    ['chapter', 'ind.chapter'],
    ['focus', 'ind.focus'],
    ['styleCustom', 'ind.customStyle'],
    ['focusCustom', 'ind.customFocus'],
    ['replacement', 'ind.replacement'],
    ['voice', 'ind.voice'],
    ['type', 'ind.workType'],
    ['audioMode', 'ind.audioMode'],
    ['start', 'ind.start'],
    ['end', 'ind.end'],
    ['speed', 'ind.speed'],
    ['avatar', 'ind.avatar'],
    ['model.chat', 'ind.model.chat'],
    ['model.image', 'ind.model.image'],
    ['model.video', 'ind.model.video'],
  ] as const
  const details = fields
    .filter(([key]) => state.form[key] !== undefined && state.form[key] !== '')
    .map(([key, label]) => `${t(label)}: ${String(state.form[key])}`)
    .join('\n')
  let context = `${prompt}\n${String(state.form.ratio)} · ${t(independentKey(`ind.style.${String(state.form.style)}`))} · ${String(state.form.duration)}s\n${details}\n${Object.entries(
    state.form
  )
    .filter(([key]) => key.startsWith('view.'))
    .map(([, value]) => String(value))
    .join('\n')}`
  if (['dianshang', 'dianshangshipin', 'tongyongyijianshengtu'].includes(id)) {
    const active = state.nodes.find(
      (node) => node.id === state.form.activeStage
    )
    const ids = new Set([
      active?.params?.modelId,
      ...legacyIds(state.form['legacy.chatModels']),
      state.form['model.chat'],
    ])
    const chatModels = MODELS.filter(
      (model) => model.category === 'chat' && ids.has(model.id)
    )
    context = [
      context,
      `${t('ind.model.chat')}: ${chatModels.map((model) => `${model.name} ${JSON.stringify(legacyParameterValues(state.form[`legacy.params.${model.id}`]))}`).join(' / ')}`,
      active?.params?.routing,
      active?.params?.promptLanguage,
    ]
      .filter(Boolean)
      .join('\n')
  }
  if (id === 'duomoxing') {
    const settings = multiModelContext(state)
    const store = useDemoStore.getState()
    const skills = [...SKILLS, ...store.customSkills].filter((skill) =>
      store.installedSkillIds.includes(skill.id)
    )
    const channels = [
      ['smart_best', 'channel.best'],
      ['smart_price', 'channel.price'],
      ['smart_speed', 'channel.speed'],
      ['smart_success', 'channel.success'],
    ] as const
    const channel =
      channels.find(([id]) => id === settings.channelId)?.[1] ?? 'channel.best'
    const toolbar = [
      `${t('multi.role')}: ${skills.find((skill) => skill.id === settings.roleId)?.name ?? t('common.none')}`,
      `${t('multi.skills')}: ${
        skills
          .filter((skill) => settings.skillIds.includes(skill.id))
          .map((skill) => skill.name)
          .join(', ') || t('common.none')
      }`,
      `${t('multi.channel')}: ${t(channel)}`,
    ].join('\n')
    const outputs: IndependentOutput[] = state.models.map((modelId, index) => ({
      id: `answer-${modelId}`,
      kind: 'text',
      modelId,
      text: `${MODELS.find((m) => m.id === modelId)?.name ?? modelId}\n${t('ind.localAnswer', { index: index + 1, prompt })}`,
    }))
    if (state.form.summary) {
      const modelId = String(state.form.summaryModel ?? state.models[0])
      outputs.push({
        id: 'summary',
        kind: 'text',
        modelId,
        text: `${MODELS.find((model) => model.id === modelId)?.name ?? modelId}\n${t('ind.localSummary', { prompt, count: state.models.length })}`,
      })
    }
    return outputs.map((output) => ({
      ...output,
      text: [output.text, toolbar].join('\n'),
    }))
  }
  if (id === 'yinyuemv') {
    const lyrics = parseLrc(String(state.form.lyrics))
    const directions = [
      'mv.visualBible',
      'mv.palette',
      'mv.story',
      'musicStyle',
      'musicSinger',
    ]
      .map((key) => String(state.form[key] ?? ''))
      .filter(Boolean)
      .join('\n')
    return [
      {
        id: 'lyrics',
        kind: 'text',
        text:
          lyrics.map((line) => `${line.time}s ${line.text}`).join('\n') ||
          String(state.form.lyrics),
      },
      {
        id: 'visualBible',
        kind: 'text',
        text: `${t('ind.tab.visualBible')}\n${context}\n${String(state.form.rhythm)}\n${directions}`,
      },
    ]
  }
  if (state.nodes.length) {
    const active = state.nodes.find(
      (node) => node.id === state.form.activeStage
    )
    return (active ? [active] : state.nodes).map((node) => {
      const labels = [
        ['camera', 'ind.camera'],
        ['angle', 'ind.angle'],
        ['movement', 'ind.movement'],
        ['speed', 'ind.speed'],
        ['platform', 'ind.stage.platform'],
        ['feedback', 'ind.feedback'],
      ] as const
      const details = labels
        .flatMap(([key, label]) => {
          const value = node.params?.[key]
          if (!value) return []
          const text = ['camera', 'angle', 'movement'].includes(key)
            ? t(independentKey(`ind.${key}.${value}`))
            : value
          return [`${t(label)}: ${text}`]
        })
        .join('\n')
      return {
        id: `plan-${node.id}`,
        nodeId: node.id,
        kind: 'text',
        text: `${t('ind.localNode')} · ${node.kind}\n${node.text}\n${node.params?.visual ?? ''}\n${details}\n${context}`,
      }
    })
  }
  return [
    {
      id: 'local-plan',
      kind: 'text',
      text: `${t('ind.editablePlan')}\n${context}\n${String(state.form.replacement ?? '')}`,
    },
  ]
}
export async function renderIndependentImage(
  id: string,
  state: SourceIndependentSnapshot,
  isOwned: () => boolean,
  productPrepared = false
): Promise<IndependentOutput[]> {
  const outputs: IndependentOutput[] = []
  let completed = false
  try {
    if (!isOwned()) return []
    if (id === 'shangpintugongfang' && !productPrepared) {
      const plans = productRenderSnapshots(state)
      if (!plans) throw new Error('ind.inputLimit')
      for (const plan of plans) {
        if (!isOwned()) return []
        outputs.push(...(await renderIndependentImage(id, plan, isOwned, true)))
      }
      if (!isOwned()) return []
      completed = true
      return outputs
    }
    const material = state.materials.find((m) => m.kind === 'image')
    if (!material) throw new Error('ind.imageRequired')
    const response = await fetch(material.url)
    if (!response.ok) throw new Error(`Image read failed: ${response.status}`)
    const image = await createImageBitmap(await response.blob())
    try {
      const operation =
        id === 'shangpintugongfang'
          ? String(state.form.tool)
          : String(state.form.operation)
      const scale = operation === 'upscale' ? Number(state.form.upscale) : 1
      const margin = operation === 'expand' ? Number(state.form.expand) : 0
      const size =
        id === 'shangpintugongfang'
          ? productImageSize(image.width, image.height, state.form.productRatio)
          : independentImageSize(
              image.width,
              image.height,
              operation,
              state.form
            )
      if (!size) throw new Error('ind.imageLimits')
      const { width, height } = size
      const count = Math.min(4, Math.max(1, Number(state.form.count) || 1))
      for (let index = 0; index < count; index++) {
        if (!isOwned()) return []
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas 2D unavailable')
        if (['expand', 'whitebg', 'scene'].includes(operation)) {
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, width, height)
        }
        if (operation === 'enhance') ctx.filter = 'contrast(1.12) saturate(1.1)'
        ctx.drawImage(
          image,
          margin,
          margin,
          operation === 'resize' || id === 'shangpintugongfang'
            ? width
            : image.width * scale,
          operation === 'resize' || id === 'shangpintugongfang'
            ? height
            : image.height * scale
        )
        ctx.filter = 'none'
        const region = state.regions.find((r) => validRegion(r, 0, true))
        const x = (region?.x ?? 0) * width,
          y = (region?.y ?? 0) * height
        const w = (region?.width ?? 1) * width,
          h = (region?.height ?? 1) * height
        const points = maskPoints(state.form.maskPath)
        const freehand =
          points.length > 1 &&
          ['brush', 'lasso'].includes(String(state.form.selection))
        ctx.save()
        ctx.filter =
          Number(state.form.feather) > 0
            ? `blur(${Number(state.form.feather)}px)`
            : 'none'
        if (freehand && state.form.selection === 'lasso') {
          ctx.beginPath()
          points.forEach((p, i) => {
            if (i === 0) ctx.moveTo(p.x * width, p.y * height)
            else ctx.lineTo(p.x * width, p.y * height)
          })
          ctx.closePath()
          ctx.clip()
        }
        if (operation === 'remove') {
          if (freehand && state.form.selection === 'brush') {
            ctx.globalCompositeOperation = 'destination-out'
            ctx.lineWidth = Number(state.form.brushSize)
            ctx.lineCap = 'round'
            ctx.beginPath()
            points.forEach((p, i) => {
              if (i === 0) ctx.moveTo(p.x * width, p.y * height)
              else ctx.lineTo(p.x * width, p.y * height)
            })
            ctx.stroke()
            ctx.globalCompositeOperation = 'source-over'
          } else {
            ctx.globalCompositeOperation = 'destination-out'
            ctx.fillRect(x, y, w, h)
            ctx.globalCompositeOperation = 'source-over'
          }
        }
        if (operation === 'cutout' && region) {
          ctx.clearRect(0, 0, width, y)
          ctx.clearRect(0, y + h, width, height - y - h)
          ctx.clearRect(0, y, x, h)
          ctx.clearRect(x + w, y, width - x - w, h)
        }
        if (
          operation === 'edit' ||
          operation === 'scene' ||
          operation === 'model'
        ) {
          const hash = [...String(state.form.prompt)].reduce(
            (n, char) => n + (char.codePointAt(0) ?? 0),
            index * 47
          )
          ctx.fillStyle = `hsla(${hash % 360},65%,50%,0.24)`
          if (freehand && state.form.selection === 'brush') {
            ctx.strokeStyle = ctx.fillStyle
            ctx.lineWidth = Number(state.form.brushSize)
            ctx.lineCap = 'round'
            ctx.beginPath()
            points.forEach((p, i) => {
              if (i === 0) ctx.moveTo(p.x * width, p.y * height)
              else ctx.lineTo(p.x * width, p.y * height)
            })
            ctx.stroke()
          } else ctx.fillRect(x, y, w, h)
        }
        ctx.restore()
        if (operation === 'text') {
          ctx.fillStyle = '#fff'
          ctx.strokeStyle = '#111'
          ctx.font = `${Math.max(16, Math.round(width / 24))}px sans-serif`
          const text = String(state.form.prompt).slice(0, 80)
          ctx.strokeText(text, x + 10, y + 50, Math.max(1, w - 20))
          ctx.fillText(text, x + 10, y + 50, Math.max(1, w - 20))
        }
        const encoded = await encodeCanvasImage(canvas, 'image/png', 100)
        if (!isOwned()) return []
        const assetId = newId('independent-image')
        const output: IndependentOutput = {
          id: assetId,
          kind: 'image',
          assetId,
          mime: encoded.mime,
        }
        if (id === 'shangpintugongfang') {
          output.text = String(state.form.productRenderName ?? '')
          output.modelId = state.models[0]
        }
        outputs.push(output)
        await saveAssetBlob(assetId, encoded.blob)
        if (!isOwned()) return []
        const url = URL.createObjectURL(encoded.blob)
        output.url = url
        if (!isOwned()) return []
        useDemoStore.getState().addAsset({
          id: assetId,
          name: `${id}-${operation}-${index + 1}.png`,
          mime: encoded.mime,
          size: encoded.blob.size,
          kind: 'image',
          createdAt: Date.now(),
          url,
          source: 'generated',
          width,
          height,
        })
      }
      completed = true
      return outputs
    } finally {
      image.close()
    }
  } finally {
    if (!completed || !isOwned()) {
      await Promise.all(
        outputs.map(async (output) => {
          if (!output.assetId) return
          useDemoStore.getState().removeAsset(output.assetId)
          if (output.url) URL.revokeObjectURL(output.url)
          await deleteAssetBlob(output.assetId)
        })
      )
    }
  }
}
