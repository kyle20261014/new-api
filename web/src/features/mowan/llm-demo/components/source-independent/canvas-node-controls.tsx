import {
  BookmarkPlus,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Grid3X3,
  Info,
  Maximize2,
  Mic,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  Volume2,
  X,
} from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'

import { AUDIO_MODEL_CONFIGS } from '../../data/audio-models'
import { MODELS } from '../../data/catalog'
import { CHANNEL_STRATEGIES, getDemoChannels } from '../../data/channels'
import type {
  IndependentNode,
  IndependentOutput,
} from '../../data/source-independent-state'
import {
  CANVAS_NODE_KEYS as K,
  type CanvasNodeMessageKey,
} from '../../i18n/source-canvas-node-messages'
import { downloadText, downloadUrl, extensionForMime } from '../../lib/format'
import {
  allowedParamOptions,
  materialLabel,
  paramHint,
  paramLabel,
  paramOption,
} from '../../lib/param-display'
import type { AttachmentRef } from '../../types'
import { ModelIcon, PopoverMenu, useT } from '../common'
import { Dialog } from '../dialog'
import { VoicePicker } from '../VoicePicker'
import {
  CANVAS_NODE_LIMITS,
  CANVAS_NODE_SCOPES,
  canonicalCanvasMaterialId,
  canvasNodeCanGenerate,
  canvasNodeCategory,
  canvasNodeFieldParams,
  canvasNodeFieldValues,
  canvasNodeMaterialLimit,
  canvasNodeMaterialParams,
  canvasNodeMissingMaterials,
  canvasNodeModel,
  canvasNodeModelParams,
  canvasNodeReferenceSlots,
  canvasNodeSafeMediaUrl,
  canvasNodeSelectedMaterials,
  canvasNodeStoryboardParams,
  canvasNodeStoryboardSegments,
  canvasNodeVisibleFields,
  type CanvasStoryboardMode,
} from './canvas-node-helpers'

import '../../source-canvas-node-adapter.css'

export type CanvasNodeResultAction =
  | 'retry-item'
  | 'save-asset'
  | 'delete-result'
  | 'split-results'
  | 'edit-result'
  | 'image-upscale'
  | 'image-edit'
  | 'image-copy'
  | 'video-upscale'
  | 'video-frame'
  | 'audio-trim'
  | 'audio-speed'
  | 'audio-split'
  | 'clone-voice'
export interface CanvasNodeResultRequest {
  nodeId: string
  outputId?: string
  assetId?: string
  action: CanvasNodeResultAction
  options?: Record<string, string>
}
export interface CanvasNodeControlsProps {
  agentId: 'wuxianhuabu' | 'wuxianhuabu1'
  node: IndependentNode
  materials: readonly AttachmentRef[]
  connectedMaterials?: readonly AttachmentRef[]
  outputs: readonly IndependentOutput[]
  readOnly: boolean
  isGenerating?: boolean
  ownerKey: string
  pinnedModelIds?: readonly string[]
  onTogglePinnedModel?: (modelId: string) => void
  onPatchNode: (
    nodeId: string,
    patch: Partial<
      Pick<IndependentNode, 'text' | 'params' | 'stage' | 'status'>
    >
  ) => void
  onNodeGenerate: (nodeId: string) => void
  onRequestUpload?: (nodeId: string, kind: IndependentNode['kind']) => void
  onOpenAssets?: (nodeId: string, kind: IndependentNode['kind']) => void
  supportedResultActions?: readonly CanvasNodeResultAction[]
  onResultAction?: (request: CanvasNodeResultRequest) => void
}
interface PreviewItem {
  id: string
  kind: IndependentNode['kind']
  name: string
  url?: string
  text?: string
  outputId?: string
  assetId?: string
  mime?: string
}
const MODE_LABELS = {
  off: K.noStoryboard,
  newline: K.newline,
  byimage: K.byimage,
  ai: K.ai,
} as const
const STRATEGY_LABELS = {
  auto: 'channel.best',
  price: 'channel.price',
  speed: 'channel.speed',
  success: 'channel.success',
} as const
const PLACEHOLDERS = {
  text: K.placeholderText,
  image: K.placeholderImage,
  video: K.placeholderVideo,
  audio: K.placeholderAudio,
} as const

export function CanvasNodeControls(props: CanvasNodeControlsProps): ReactNode {
  return (
    <CanvasNodeSession key={`${props.ownerKey}:${props.node.id}`} {...props} />
  )
}
function CanvasNodeSession(props: CanvasNodeControlsProps): ReactNode {
  const { t, n, language } = useT()
  const tr = (
    key: CanvasNodeMessageKey,
    params?: Record<string, string | number>
  ) => t(key, params)
  const id = useId()
  const latest = useRef(props)
  latest.current = props
  const mounted = useRef(true)
  useEffect(
    () => () => {
      mounted.current = false
    },
    []
  )
  const mutable = () =>
    mounted.current &&
    !latest.current.readOnly &&
    latest.current.ownerKey === props.ownerKey &&
    latest.current.node.id === props.node.id
  const [collapsed, setCollapsed] = useState(false)
  const [selectingMaterials, setSelectingMaterials] = useState(false)
  const [query, setQuery] = useState('')
  const [voiceOpen, setVoiceOpen] = useState(false)
  useEffect(() => {
    if (props.readOnly) setVoiceOpen(false)
  }, [props.readOnly])
  const [details, setDetails] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [draft, setDraft] = useState('')
  const [storyPreview, setStoryPreview] = useState(false)
  const [confirmByImage, setConfirmByImage] = useState(false)
  const [previewId, setPreviewId] = useState<string>()
  const [notice, setNotice] = useState('')
  const [audioTool, setAudioTool] = useState<'trim' | 'speed'>()
  const [speed, setSpeed] = useState('1')
  const [start, setStart] = useState('0')
  const [end, setEnd] = useState('0')
  const [duration, setDuration] = useState(0)
  const [previewRange, setPreviewRange] = useState<{
    start: number
    end: number
  }>()
  const mediaRef = useRef<HTMLMediaElement>(null)
  const { copyToClipboard, copiedText } = useCopyToClipboard({ notify: false })
  const model = canvasNodeModel(props.node)
  const params = props.node.params ?? {}
  const generated = props.node.stage !== 'input'
  const hasText = generated || props.node.kind === 'text'
  const variant =
    props.agentId === 'wuxianhuabu'
      ? CANVAS_NODE_SCOPES.old
      : CANVAS_NODE_SCOPES.new
  const scope = {
    [`data-v-${variant[generated ? 'generate' : 'input'][props.node.kind]}`]:
      '',
  }
  const bodyScope = { [`data-v-${variant.body}`]: '' }
  const sharedScope = { [`data-v-${variant.shared}`]: '' }
  const materialScope = generated ? sharedScope : scope
  const referenceKinds = (['image', 'video', 'audio'] as const).filter(
    (kind) => canvasNodeMaterialLimit(props.node, kind) > 0
  )
  const referenceKindLabels = {
    image: 'nav.image',
    video: 'nav.video',
    audio: 'nav.audio',
  } as const
  let materialGridClass = 'media-grid'
  if (generated) materialGridClass = 'sr-image-grid'
  else if (props.node.kind === 'image') materialGridClass = 'image-grid'
  else if (props.node.kind === 'audio') materialGridClass = 'audio-list'
  const materialItemClass = (item: AttachmentRef): string => {
    if (generated) return 'sr-img-thumb'
    if (item.kind === 'image') return 'img-thumb'
    if (item.kind === 'audio') return 'audio-item'
    return 'media-thumb'
  }
  const selected = canvasNodeSelectedMaterials(props.node, props.materials)
  const connected = props.connectedMaterials ?? []
  const allMaterials = [
    ...selected,
    ...connected.filter(
      (item) =>
        !selected.some(
          (selectedItem) =>
            canonicalCanvasMaterialId(item) ===
            canonicalCanvasMaterialId(selectedItem)
        )
    ),
  ]
  const slots = canvasNodeReferenceSlots(props.node)
  const missing = canvasNodeMissingMaterials(props.node, allMaterials)
  const values = canvasNodeFieldValues(props.node)
  const ownOutputs = props.outputs.filter(
    (output) => output.nodeId === props.node.id
  )
  const materialItems: PreviewItem[] = selected.map((item) => ({
    id: canonicalCanvasMaterialId(item),
    assetId: canonicalCanvasMaterialId(item),
    kind: item.kind === 'video' || item.kind === 'audio' ? item.kind : 'image',
    name: item.name,
    url: canvasNodeSafeMediaUrl(item.url),
    mime: item.mime,
  }))
  const items: PreviewItem[] = generated
    ? ownOutputs.map((output) => ({
        id: output.id,
        outputId: output.id,
        assetId: output.assetId,
        kind: output.kind,
        name: output.id,
        url: canvasNodeSafeMediaUrl(output.url),
        text: output.text,
        mime: output.mime,
      }))
    : materialItems
  const viewItems = generated ? [...items, ...materialItems] : items
  const currentPreview = viewItems.find((item) => item.id === previewId)
  const currentIndex = viewItems.findIndex((item) => item.id === previewId)
  const storyboardMode: CanvasStoryboardMode = [
    'newline',
    'byimage',
    'ai',
  ].includes(params.storyboardMode ?? '')
    ? (params.storyboardMode as CanvasStoryboardMode)
    : 'off'
  const fields = canvasNodeVisibleFields(props.node)
  const patchParams = (next: Record<string, string>) => {
    if (mutable()) {
      latest.current.onPatchNode(latest.current.node.id, { params: next })
    }
  }
  const setParam = (key: string, value: string) =>
    patchParams({ ...latest.current.node.params, [key]: value })
  const canTool = (action: CanvasNodeResultAction) =>
    Boolean(
      props.onResultAction &&
      props.supportedResultActions?.includes(action) &&
      !props.readOnly
    )
  const requestTool = (
    item: PreviewItem | undefined,
    action: CanvasNodeResultAction,
    options?: Record<string, string>
  ) => {
    if (
      !mutable() ||
      !item ||
      !latest.current.onResultAction ||
      !latest.current.supportedResultActions?.includes(action)
    ) {
      return
    }
    const valid =
      latest.current.outputs.some(
        (output) =>
          output.id === item.outputId &&
          output.nodeId === latest.current.node.id
      ) ||
      latest.current.materials.some(
        (material) => canonicalCanvasMaterialId(material) === item.assetId
      )
    if (valid) {
      latest.current.onResultAction({
        nodeId: latest.current.node.id,
        outputId: item.outputId,
        assetId: item.assetId,
        action,
        options,
      })
    }
  }
  const copyText = async (text: string) => {
    const result = await copyToClipboard(text)
    if (mounted.current) setNotice(tr(result ? K.copied : K.copyFailed))
  }
  const downloadItem = (item: PreviewItem) => {
    const mime = {
      image: 'image/png',
      video: 'video/mp4',
      audio: 'audio/mpeg',
      text: 'text/plain',
    }[item.kind]
    if (item.text !== undefined) {
      downloadText(item.text, `${props.node.id}-${item.id}.txt`, 'text/plain')
    } else if (item.url) {
      downloadUrl(
        item.url,
        `${props.node.id}-${item.id}.${extensionForMime(item.mime ?? mime)}`
      )
    } else setNotice(tr('canvasNode.noRemoteUrl'))
  }
  const removeMaterial = (item: AttachmentRef) => {
    if (!mutable()) return
    const current = canvasNodeSelectedMaterials(
      latest.current.node,
      latest.current.materials
    )
    patchParams(
      canvasNodeMaterialParams(
        latest.current.node,
        current.filter(
          (candidate) =>
            canonicalCanvasMaterialId(candidate) !==
            canonicalCanvasMaterialId(item)
        )
      )
    )
  }
  const chooseMaterial = (item: AttachmentRef) => {
    if (!mutable()) return
    const current = canvasNodeSelectedMaterials(
      latest.current.node,
      latest.current.materials
    )
    const exists = current.some(
      (candidate) =>
        canonicalCanvasMaterialId(candidate) === canonicalCanvasMaterialId(item)
    )
    const next = exists
      ? current.filter(
          (candidate) =>
            canonicalCanvasMaterialId(candidate) !==
            canonicalCanvasMaterialId(item)
        )
      : [...current, item]
    const nextParams = canvasNodeMaterialParams(latest.current.node, next)
    if (
      !exists &&
      !canvasNodeSelectedMaterials(
        { ...latest.current.node, params: nextParams },
        latest.current.materials
      ).some(
        (candidate) =>
          canonicalCanvasMaterialId(candidate) ===
          canonicalCanvasMaterialId(item)
      )
    ) {
      setNotice(tr('canvasNode.materialLimit'))
    }
    patchParams(nextParams)
  }
  const movePreview = (delta: number) => {
    if (viewItems.length) {
      setPreviewId(
        viewItems[(currentIndex + delta + viewItems.length) % viewItems.length]
          .id
      )
      setPreviewRange(undefined)
      setDuration(0)
    }
  }
  const mediaLoaded = (event: SyntheticEvent<HTMLMediaElement>) => {
    const mediaDuration = event.currentTarget.duration
    if (Number.isFinite(mediaDuration)) {
      setDuration(mediaDuration)
      setEnd(String(mediaDuration))
    }
  }
  const mediaTimeUpdated = (event: SyntheticEvent<HTMLMediaElement>) => {
    if (previewRange && event.currentTarget.currentTime >= previewRange.end) {
      event.currentTarget.pause()
      event.currentTarget.currentTime = previewRange.start
    }
  }
  const applyAudioPreview = () => {
    const media = mediaRef.current
    if (!media) return
    if (audioTool === 'speed') {
      const value = Number(speed)
      if (!Number.isFinite(value) || value < 0.1 || value > 4) return
      try {
        media.playbackRate = value
        setNotice(tr('canvasNode.previewOnly'))
      } catch {
        setNotice(tr('canvasNode.previewFailed'))
      }
    } else {
      const range = { start: Number(start), end: Number(end) }
      if (
        !Number.isFinite(range.start) ||
        !Number.isFinite(range.end) ||
        range.start < 0 ||
        range.end <= range.start ||
        !duration ||
        range.end > duration
      ) {
        setNotice(tr('canvasNode.invalidRange'))
        return
      }
      media.currentTime = range.start
      setPreviewRange(range)
      setNotice(tr('canvasNode.previewOnly'))
    }
  }
  const menu = (
    label: string,
    content: ReactNode | ((close: () => void) => ReactNode),
    icon: ReactNode = <SlidersHorizontal size={13} />,
    disabled = props.readOnly
  ) => (
    <PopoverMenu
      ariaLabel={label}
      title={label}
      disabled={disabled}
      placement='bottom'
      width={300}
      triggerClassName='sp-btn node-btn-custom canvas-node-trigger'
      trigger={
        <>
          {icon}
          <span>{label}</span>
        </>
      }
    >
      {typeof content === 'function' ? (
        (close) => (
          <div className='cfg-pop canvas-node-pop' {...bodyScope}>
            {content(close)}
          </div>
        )
      ) : (
        <div className='cfg-pop canvas-node-pop' {...bodyScope}>
          {content}
        </div>
      )}
    </PopoverMenu>
  )
  const selectOptions = (
    label: string,
    value: string,
    options: readonly { value: string; label: string }[],
    onSelect: (value: string) => void
  ) =>
    menu(label, (close) => (
      <div className='cfg-pop-grid' {...bodyScope}>
        {options.map((option) => (
          <Button
            key={option.value}
            variant='ghost'
            role='menuitemradio'
            aria-checked={value === option.value}
            disabled={props.readOnly}
            className={`cfg-pop-item node-btn-custom ${value === option.value ? 'selected' : ''}`}
            {...bodyScope}
            onClick={() => {
              if (mutable()) onSelect(option.value)
              close()
            }}
          >
            {option.label}
            {value === option.value ? <Check size={12} {...bodyScope} /> : null}
          </Button>
        ))}
      </div>
    ))
  const toolButton = (
    item: PreviewItem,
    action: CanvasNodeResultAction,
    label: string,
    icon: ReactNode,
    options?: Record<string, string>
  ) => (
    <Button
      variant='ghost'
      size='icon-sm'
      className='result-action-btn node-btn-custom'
      {...scope}
      disabled={!canTool(action)}
      title={
        canTool(action)
          ? label
          : `${label} · ${tr('canvasNode.toolUnavailable')}`
      }
      aria-label={label}
      onClick={() => requestTool(item, action, options)}
    >
      {icon}
    </Button>
  )
  const showModel = generated
    ? menu(
        model?.name ?? tr(K.model),
        (close) => (
          <>
            <div className='cfg-model-search' {...bodyScope}>
              <Search size={12} {...bodyScope} />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={tr(K.searchModel)}
                aria-label={tr(K.searchModel)}
                className='cfg-model-search-input'
                {...bodyScope}
              />
            </div>
            <div className='cfg-model-list' {...bodyScope}>
              {MODELS.filter(
                (item) =>
                  item.category === canvasNodeCategory(props.node) &&
                  `${item.name} ${item.vendor}`
                    .toLowerCase()
                    .includes(query.trim().toLowerCase())
              ).map((item) => (
                <div
                  key={item.id}
                  className={`cfg-pop-item cfg-model-item ${item.id === model?.id ? 'selected' : ''}`}
                  {...bodyScope}
                >
                  <Button
                    variant='ghost'
                    className='canvas-node-model-choice'
                    role='menuitemradio'
                    aria-checked={item.id === model?.id}
                    disabled={props.readOnly}
                    onClick={() => {
                      if (mutable()) {
                        patchParams(
                          canvasNodeModelParams(latest.current.node, item.id)
                        )
                      }
                      close()
                    }}
                  >
                    <ModelIcon modelId={item.id} />
                    <span>{item.name}</span>
                    {item.id === model?.id ? <Check size={12} /> : null}
                  </Button>
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    className='cfg-model-star node-btn-custom'
                    {...bodyScope}
                    disabled={!props.onTogglePinnedModel || props.readOnly}
                    aria-label={t('nav.pinned')}
                    aria-pressed={
                      props.pinnedModelIds?.includes(item.id) ?? false
                    }
                    onClick={() => {
                      if (mutable()) props.onTogglePinnedModel?.(item.id)
                    }}
                  >
                    <Star size={13} />
                  </Button>
                </div>
              ))}
            </div>
            <small className='canvas-node-help'>
              {tr('canvasNode.capturedFields')}
            </small>
          </>
        ),
        <Box size={13} />
      )
    : null

  return (
    <div
      className='canvas-node-controls nodrag nopan'
      {...scope}
      data-node-id={props.node.id}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {hasText ? (
        <div className='canvas-node-content-head'>
          <span>{tr(K.chars, { count: n(props.node.text.length) })}</span>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={tr(
              collapsed ? 'canvasNode.expand' : 'canvasNode.collapse'
            )}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((value) => !value)}
          >
            <ChevronDown size={13} />
          </Button>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={tr(K.preview)}
            onClick={() => {
              setDraft(latest.current.node.text)
              setExpanded(true)
            }}
          >
            <Maximize2 size={13} />
          </Button>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={tr('canvasNode.localDetails')}
            onClick={() => setDetails(true)}
          >
            <Info size={13} />
          </Button>
        </div>
      ) : null}
      {hasText &&
        (collapsed ? (
          <div className='node-text-placeholder' {...scope}>
            <FileText size={16} />
            <span>{n(props.node.text.length)}</span>
          </div>
        ) : (
          <Textarea
            className='node-textarea'
            {...scope}
            {...sharedScope}
            rows={4}
            value={props.node.text}
            readOnly={props.readOnly}
            maxLength={CANVAS_NODE_LIMITS.text}
            aria-label={tr(generated ? K.prompt : K.textPlaceholder)}
            placeholder={tr(generated ? K.prompt : K.textPlaceholder)}
            onChange={(event) => {
              if (mutable()) {
                latest.current.onPatchNode(latest.current.node.id, {
                  text: event.target.value,
                })
              }
            }}
          />
        ))}
      {selected.length ? (
        <div className={materialGridClass} {...materialScope}>
          {selected.map((item) => (
            <div
              key={canonicalCanvasMaterialId(item)}
              className={materialItemClass(item)}
              {...materialScope}
            >
              <Button
                variant='ghost'
                className='canvas-node-thumb-button'
                aria-label={`${tr(K.preview)} ${item.name}`}
                onClick={() => {
                  setPreviewId(canonicalCanvasMaterialId(item))
                  setAudioTool(undefined)
                }}
              >
                {item.kind === 'image' && canvasNodeSafeMediaUrl(item.url) ? (
                  <img
                    src={item.url}
                    className='thumb-img'
                    alt={item.name}
                    {...scope}
                  />
                ) : null}
                {item.kind === 'video' && canvasNodeSafeMediaUrl(item.url) ? (
                  <video
                    src={item.url}
                    className='thumb-video'
                    muted
                    preload='metadata'
                    playsInline
                    {...scope}
                  />
                ) : null}
                {!canvasNodeSafeMediaUrl(item.url) || item.kind === 'audio' ? (
                  <>
                    <Mic size={16} />
                    <span className='ap-name' {...scope}>
                      {item.name}
                    </span>
                  </>
                ) : null}
              </Button>
              <Button
                variant='ghost'
                size='icon-sm'
                className='media-remove'
                {...scope}
                disabled={props.readOnly}
                aria-label={tr('canvasNode.removeMaterial', {
                  name: item.name,
                })}
                onClick={() => removeMaterial(item)}
              >
                <X size={10} />
              </Button>
              {slots.length ? (
                <label className='canvas-node-slot'>
                  {tr('canvasNode.selectSlot')}
                  <NativeSelect
                    value={item.slot ?? ''}
                    disabled={props.readOnly}
                    aria-label={`${tr('canvasNode.selectSlot')} ${item.name}`}
                    onChange={(event) => {
                      const allSlots = Object.fromEntries(
                        selected
                          .filter((selectedItem) => selectedItem.slot)
                          .map((selectedItem) => [
                            canonicalCanvasMaterialId(selectedItem),
                            selectedItem.slot,
                          ])
                      )
                      allSlots[canonicalCanvasMaterialId(item)] =
                        event.target.value
                      setParam('assetSlotsJSON', JSON.stringify(allSlots))
                    }}
                  >
                    <NativeSelectOption value=''>
                      {t('common.select')}
                    </NativeSelectOption>
                    {slots
                      .filter((slot) => slot.accept === item.kind)
                      .map((slot) => (
                        <NativeSelectOption key={slot.key} value={slot.key}>
                          {materialLabel(slot.label, language)}
                          {slot.required
                            ? ` · ${tr('canvasNode.requiredRef', { label: materialLabel(slot.label, language) })}`
                            : ''}
                        </NativeSelectOption>
                      ))}
                  </NativeSelect>
                </label>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      <div className='canvas-node-material-actions' {...sharedScope}>
        {referenceKinds.length ? (
          <Button
            variant='ghost'
            size='sm'
            className='add-media-btn node-btn-custom'
            {...scope}
            disabled={props.readOnly}
            onClick={() => setSelectingMaterials(true)}
          >
            <Plus size={13} />
            {tr('canvasNode.selectMaterials')}
          </Button>
        ) : null}
        {referenceKinds.map((kind) => (
          <span key={kind}>
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label={`${tr('canvasNode.upload')} · ${t(referenceKindLabels[kind])}`}
              disabled={props.readOnly || !props.onRequestUpload}
              onClick={() => {
                if (mutable()) props.onRequestUpload?.(props.node.id, kind)
              }}
            >
              <Plus size={13} />
            </Button>
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label={`${tr(K.sourceAssets)} · ${t(referenceKindLabels[kind])}`}
              disabled={props.readOnly || !props.onOpenAssets}
              onClick={() => {
                if (mutable()) props.onOpenAssets?.(props.node.id, kind)
              }}
            >
              <BookmarkPlus size={13} />
            </Button>
          </span>
        ))}
      </div>
      {connected.length ? (
        <div className='canvas-node-help'>
          {tr('canvasNode.connected')}:{' '}
          {connected.map((item) => item.name).join('、')}
        </div>
      ) : null}
      {generated ? (
        <div
          className={`node-body node-body--${props.node.kind} canvas-node-config`}
          {...bodyScope}
        >
          <div className='sp-row' {...bodyScope}>
            {showModel}
            {model
              ? menu(
                  t('channel.title'),
                  <>
                    <p className='canvas-node-help'>
                      {tr('canvasNode.channelsLocal')}
                    </p>
                    {CHANNEL_STRATEGIES.map((strategy) => (
                      <Button
                        key={strategy.id}
                        variant='ghost'
                        className='cfg-pop-item node-btn-custom'
                        {...bodyScope}
                        role='menuitemradio'
                        aria-checked={
                          (params.channelStrategy ?? 'auto') === strategy.id
                        }
                        disabled={props.readOnly}
                        onClick={() =>
                          patchParams({
                            ...latest.current.node.params,
                            channelStrategy: strategy.id,
                            channelId: '',
                          })
                        }
                      >
                        {t(STRATEGY_LABELS[strategy.id])}
                      </Button>
                    ))}
                    {getDemoChannels(model.id).map((channel) => (
                      <Button
                        key={channel.id}
                        variant='ghost'
                        className='cfg-pop-item node-btn-custom'
                        {...bodyScope}
                        role='menuitemradio'
                        aria-checked={params.channelId === channel.id}
                        disabled={props.readOnly}
                        onClick={() =>
                          patchParams({
                            ...latest.current.node.params,
                            channelId: channel.id,
                            channelStrategy: '',
                          })
                        }
                      >
                        {channel.name}
                      </Button>
                    ))}
                  </>
                )
              : null}
            {props.node.kind !== 'text' && storyboardMode === 'off'
              ? selectOptions(
                  tr(K.count),
                  params.genCount ?? '1',
                  Array.from(
                    { length: CANVAS_NODE_LIMITS.genCount },
                    (_, index) => ({
                      value: String(index + 1),
                      label: n(index + 1),
                    })
                  ),
                  (value) => setParam('genCount', value)
                )
              : null}
            {fields.length
              ? menu(
                  tr('canvasNode.capturedFields'),
                  <div className='cfg-spec-grid' {...bodyScope}>
                    {fields.map((field) => (
                      <div
                        key={field.key}
                        className='cfg-spec-group'
                        {...bodyScope}
                      >
                        <label htmlFor={`${id}-${field.key}`}>
                          {paramLabel(field, language)}
                        </label>
                        {field.options.length ? (
                          <div className='cfg-spec-options' {...bodyScope}>
                            {allowedParamOptions(field, values).map(
                              (option) => (
                                <Button
                                  variant='ghost'
                                  key={option}
                                  className={`cfg-pop-item node-btn-custom ${values[field.key] === option ? 'selected' : ''}`}
                                  {...bodyScope}
                                  role='menuitemradio'
                                  aria-checked={values[field.key] === option}
                                  disabled={props.readOnly}
                                  onClick={() =>
                                    patchParams(
                                      canvasNodeFieldParams(
                                        latest.current.node,
                                        field.key,
                                        option
                                      )
                                    )
                                  }
                                >
                                  {paramOption(option, language)}
                                </Button>
                              )
                            )}
                          </div>
                        ) : (
                          <Input
                            id={`${id}-${field.key}`}
                            type={field.kind === 'number' ? 'number' : 'text'}
                            min={field.min}
                            max={field.max}
                            step={field.step}
                            value={values[field.key]}
                            disabled={props.readOnly}
                            aria-label={paramLabel(field, language)}
                            onChange={(event) =>
                              patchParams(
                                canvasNodeFieldParams(
                                  latest.current.node,
                                  field.key,
                                  event.target.value
                                )
                              )
                            }
                          />
                        )}
                        {field.hint ? (
                          <small>{paramHint(field, language)}</small>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )
              : null}
            {props.node.kind === 'text' &&
            params.sourceNodeType !== 'fantui' ? (
              <>
                {selectOptions(
                  tr(K.referenceMode),
                  params.referenceMode ?? 'plain',
                  [
                    { value: 'smart', label: tr(K.smart) },
                    { value: 'plain', label: tr(K.plain) },
                  ],
                  (value) => setParam('referenceMode', value)
                )}
                {menu(
                  tr(K.split),
                  <Input
                    type='number'
                    min={0}
                    max={CANVAS_NODE_LIMITS.splitCount}
                    step={1}
                    aria-label={tr(K.split)}
                    value={params.splitCount ?? '0'}
                    disabled={props.readOnly}
                    onChange={(event) => {
                      const count = Number(event.target.value)
                      if (
                        event.target.value &&
                        Number.isInteger(count) &&
                        count >= 0 &&
                        count <= CANVAS_NODE_LIMITS.splitCount
                      ) {
                        setParam('splitCount', String(count))
                      }
                    }}
                  />
                )}
              </>
            ) : null}
            {props.node.kind === 'text'
              ? selectOptions(
                  tr(
                    params.sourceNodeType === 'fantui'
                      ? K.language
                      : 'canvasNode.localLanguage'
                  ),
                  params.outputLang ?? 'zh',
                  [
                    { value: 'zh', label: tr(K.zh) },
                    { value: 'en', label: tr(K.en) },
                  ],
                  (value) => setParam('outputLang', value)
                )
              : null}
            {props.node.kind === 'image' || props.node.kind === 'video'
              ? menu(
                  `${tr(K.storyboard)} · ${tr(MODE_LABELS[storyboardMode])}`,
                  <>
                    <div className='cfg-pop-grid' {...bodyScope}>
                      {(
                        [
                          'off',
                          'ai',
                          'newline',
                          ...(props.node.kind === 'video' ? ['byimage'] : []),
                        ] as CanvasStoryboardMode[]
                      ).map((mode) => (
                        <Button
                          variant='ghost'
                          key={mode}
                          className={`cfg-pop-item node-btn-custom ${storyboardMode === mode ? 'selected' : ''}`}
                          {...bodyScope}
                          role='menuitemradio'
                          aria-checked={storyboardMode === mode}
                          disabled={props.readOnly}
                          onClick={() => {
                            if (mode === 'byimage') setConfirmByImage(true)
                            else {
                              patchParams(
                                canvasNodeStoryboardParams(
                                  latest.current.node,
                                  mode
                                )
                              )
                            }
                          }}
                        >
                          {tr(MODE_LABELS[mode])}
                        </Button>
                      ))}
                    </div>
                    {storyboardMode === 'newline' ? (
                      <label>
                        {tr(K.delimiter)}
                        <Input
                          value={params.delimiter ?? '\n'}
                          maxLength={100}
                          aria-label={tr(K.delimiter)}
                          onChange={(event) =>
                            setParam('delimiter', event.target.value)
                          }
                          disabled={props.readOnly}
                        />
                      </label>
                    ) : null}
                    {storyboardMode === 'ai' ? (
                      <>
                        <label>
                          {tr(K.storyModel)}
                          <NativeSelect
                            value={params.storyboardModelId ?? ''}
                            disabled={props.readOnly}
                            aria-label={tr(K.storyModel)}
                            onChange={(event) => {
                              if (
                                MODELS.some(
                                  (item) =>
                                    item.id === event.target.value &&
                                    item.category === 'chat'
                                )
                              ) {
                                setParam(
                                  'storyboardModelId',
                                  event.target.value
                                )
                              }
                            }}
                          >
                            <NativeSelectOption value=''>
                              {t('common.select')}
                            </NativeSelectOption>
                            {MODELS.filter(
                              (item) => item.category === 'chat'
                            ).map((item) => (
                              <NativeSelectOption key={item.id} value={item.id}>
                                {item.name}
                              </NativeSelectOption>
                            ))}
                          </NativeSelect>
                        </label>
                        <small>{tr('canvasNode.storyAiBoundary')}</small>
                      </>
                    ) : null}
                    {storyboardMode !== 'off' ? (
                      <Button
                        variant='outline'
                        className='cfg-sb-split-btn node-btn-custom'
                        {...bodyScope}
                        onClick={() => setStoryPreview(true)}
                      >
                        {tr('canvasNode.storyPreview')}
                      </Button>
                    ) : null}
                  </>,
                  <Grid3X3 size={13} />
                )
              : null}
            {model && AUDIO_MODEL_CONFIGS[model.id]?.voicePicker ? (
              <Button
                variant='ghost'
                className='sp-btn node-btn-custom'
                {...bodyScope}
                disabled={props.readOnly}
                title={tr('canvasNode.localVoices')}
                onClick={() => setVoiceOpen(true)}
              >
                <Mic size={13} />
                {params.voiceName || tr(K.voice)}
              </Button>
            ) : null}
          </div>
          {missing.map((slot) => (
            <div className='canvas-node-required' role='status' key={slot.key}>
              {tr('canvasNode.requiredRef', {
                label: materialLabel(slot.label, language),
              })}
            </div>
          ))}
          <Button
            variant='default'
            size='sm'
            disabled={
              props.readOnly || !canvasNodeCanGenerate(props.node, allMaterials)
            }
            title={props.readOnly ? tr('canvasNode.nodePending') : undefined}
            onClick={() => {
              if (
                mutable() &&
                canvasNodeCanGenerate(latest.current.node, [
                  ...canvasNodeSelectedMaterials(
                    latest.current.node,
                    latest.current.materials
                  ),
                  ...(latest.current.connectedMaterials ?? []),
                ])
              ) {
                latest.current.onNodeGenerate(latest.current.node.id)
              }
            }}
          >
            <Play size={13} />
            {props.isGenerating ? tr(K.generating) : tr('canvasNode.run')}
          </Button>
        </div>
      ) : null}
      {generated ? (
        <div className='canvas-node-results' {...scope}>
          {props.isGenerating ? (
            <div className='output-placeholder-card' role='status' {...scope}>
              {tr(K.generating)}
            </div>
          ) : null}
          {!items.length && !props.isGenerating ? (
            <div className='output-placeholder-card' {...scope}>
              <span className='output-placeholder-title' {...scope}>
                {tr(PLACEHOLDERS[props.node.kind])}
              </span>
              <span className='output-placeholder-count' {...scope}>
                ×
                {n(
                  props.node.kind === 'text' ? 1 : Number(params.genCount) || 1
                )}
              </span>
            </div>
          ) : null}
          {items.map((item) => (
            <div
              key={item.id}
              className={
                item.kind === 'image' ? 'result-img-wrap' : 'result-slot-wrap'
              }
              {...scope}
            >
              {item.kind === 'text' ? (
                <pre className='result-text-content' {...scope}>
                  {item.text}
                </pre>
              ) : (
                <Button
                  variant='ghost'
                  className='canvas-node-result-preview'
                  aria-label={`${tr(K.preview)} ${item.name}`}
                  onClick={() => {
                    setPreviewId(item.id)
                    setAudioTool(undefined)
                  }}
                >
                  {item.kind === 'image' && item.url ? (
                    <img
                      src={item.url}
                      alt={item.name}
                      className='result-img'
                      {...scope}
                    />
                  ) : null}
                  {item.kind === 'video' && item.url ? (
                    <video
                      src={item.url}
                      muted
                      playsInline
                      preload='metadata'
                      className='result-video'
                      {...scope}
                    />
                  ) : null}
                  {!item.url || item.kind === 'audio' ? (
                    <>
                      <Volume2 size={20} />
                      <span>{item.name}</span>
                    </>
                  ) : null}
                </Button>
              )}
              <div className='canvas-node-result-tools'>
                {item.kind === 'text' ? (
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    aria-label={tr(K.copy)}
                    onClick={() => void copyText(item.text ?? '')}
                  >
                    {copiedText === item.text ? (
                      <Check size={13} />
                    ) : (
                      <Copy size={13} />
                    )}
                  </Button>
                ) : null}
                <Button
                  variant='ghost'
                  size='icon-sm'
                  aria-label={tr(K.download)}
                  disabled={!item.url && item.text === undefined}
                  onClick={() => downloadItem(item)}
                >
                  <Download size={13} />
                </Button>
                {toolButton(
                  item,
                  'save-asset',
                  tr(K.saveAsset),
                  <BookmarkPlus size={13} />
                )}
                {toolButton(
                  item,
                  'delete-result',
                  tr(K.deleteResult),
                  <Trash2 size={13} />
                )}
                {item.kind === 'image' ? (
                  <>
                    {toolButton(
                      item,
                      'retry-item',
                      tr(K.retryImage),
                      <RefreshCw size={13} />
                    )}
                    {toolButton(
                      item,
                      'image-upscale',
                      tr('canvasNode.imageUpscale'),
                      <Maximize2 size={13} />
                    )}
                    {toolButton(
                      item,
                      'image-edit',
                      tr(K.editImage),
                      <SlidersHorizontal size={13} />
                    )}
                    {toolButton(
                      item,
                      'image-copy',
                      tr(K.copyImage),
                      <Copy size={13} />
                    )}
                  </>
                ) : null}
                {item.kind === 'video' ? (
                  <>
                    {toolButton(
                      item,
                      'retry-item',
                      tr(K.retryVideo),
                      <RefreshCw size={13} />
                    )}
                    {toolButton(
                      item,
                      'video-upscale',
                      tr(K.upscaleVideo),
                      <Maximize2 size={13} />,
                      { resolution: '1080p' }
                    )}
                    {menu(
                      tr(K.frame),
                      <>
                        {(['first', 'last', 'both'] as const).map((mode) => (
                          <Button
                            key={mode}
                            variant='ghost'
                            disabled={!canTool('video-frame')}
                            onClick={() =>
                              requestTool(item, 'video-frame', { frames: mode })
                            }
                          >
                            {tr(K[mode])}
                          </Button>
                        ))}
                        <small>{tr('canvasNode.toolUnavailable')}</small>
                      </>,
                      <Scissors size={13} />,
                      false
                    )}
                  </>
                ) : null}
                {item.kind === 'audio' ? (
                  <>
                    <Button
                      variant='ghost'
                      size='icon-sm'
                      aria-label={tr(K.trim)}
                      onClick={() => {
                        setPreviewId(item.id)
                        setAudioTool('trim')
                      }}
                    >
                      <Scissors size={13} />
                    </Button>
                    <Button
                      variant='ghost'
                      size='icon-sm'
                      aria-label={tr(K.speed)}
                      onClick={() => {
                        setPreviewId(item.id)
                        setAudioTool('speed')
                      }}
                    >
                      <Volume2 size={13} />
                    </Button>
                    {toolButton(
                      item,
                      'audio-split',
                      tr('canvasNode.audioSplit'),
                      <Scissors size={13} />
                    )}
                  </>
                ) : null}
                {item.kind === 'text'
                  ? toolButton(
                      item,
                      'edit-result',
                      tr('canvasNode.editResult'),
                      <FileText size={13} />
                    )
                  : null}
              </div>
            </div>
          ))}
          {items.length > 1 ? (
            <div className='canvas-node-result-tools'>
              <Button
                variant='ghost'
                size='sm'
                onClick={() => items.forEach(downloadItem)}
              >
                <Download size={13} />
                {tr(K.downloadAll)}
              </Button>
              {toolButton(
                items[0],
                'split-results',
                tr(K.splitResults),
                <Grid3X3 size={13} />
              )}
            </div>
          ) : null}
        </div>
      ) : null}
      {notice ? (
        <p className='canvas-node-help' role='status'>
          {notice}
        </p>
      ) : null}
      <Dialog
        open={selectingMaterials}
        onOpenChange={setSelectingMaterials}
        title={tr('canvasNode.selectMaterials')}
      >
        <div className='canvas-node-material-grid'>
          {props.materials
            .filter(
              (item) => canvasNodeMaterialLimit(props.node, item.kind) > 0
            )
            .map((item) => (
              <Button
                key={canonicalCanvasMaterialId(item)}
                variant='outline'
                role='checkbox'
                aria-checked={selected.some(
                  (selectedItem) =>
                    canonicalCanvasMaterialId(selectedItem) ===
                    canonicalCanvasMaterialId(item)
                )}
                disabled={props.readOnly}
                onClick={() => chooseMaterial(item)}
              >
                {item.kind === 'image' && canvasNodeSafeMediaUrl(item.url) ? (
                  <img src={item.url} alt='' />
                ) : (
                  <FileText size={16} />
                )}
                <span>{item.name}</span>
              </Button>
            ))}
        </div>
        {!props.materials.some(
          (item) => canvasNodeMaterialLimit(props.node, item.kind) > 0
        ) ? (
          <p>{tr('canvasNode.noMaterials')}</p>
        ) : null}
      </Dialog>
      <Dialog
        open={expanded}
        onOpenChange={setExpanded}
        title={tr(K.prompt)}
        footer={
          <Button
            disabled={props.readOnly}
            onClick={() => {
              if (mutable()) {
                latest.current.onPatchNode(latest.current.node.id, {
                  text: draft,
                })
              }
              setExpanded(false)
            }}
          >
            {tr(K.save)}
          </Button>
        }
      >
        <Textarea
          value={draft}
          maxLength={CANVAS_NODE_LIMITS.text}
          readOnly={props.readOnly}
          aria-label={tr(K.prompt)}
          rows={12}
          onChange={(event) => setDraft(event.target.value)}
        />
        <span>{tr(K.chars, { count: n(draft.length) })}</span>
      </Dialog>
      <Dialog
        open={details}
        onOpenChange={setDetails}
        title={tr('canvasNode.localDetails')}
      >
        <p>{tr('canvasNode.localBoundary')}</p>
        <p>{tr('canvasNode.noPricing')}</p>
        <p>{tr('canvasNode.toolUnavailable')}</p>
      </Dialog>
      <Dialog
        open={confirmByImage}
        onOpenChange={setConfirmByImage}
        title={tr(K.byimage)}
        footer={
          <Button
            disabled={props.readOnly}
            onClick={() => {
              if (mutable()) {
                patchParams(
                  canvasNodeStoryboardParams(latest.current.node, 'byimage')
                )
              }
              setConfirmByImage(false)
            }}
          >
            {t('common.confirm')}
          </Button>
        }
      >
        <p>{tr('canvasNode.byImageLocal')}</p>
      </Dialog>
      <Dialog
        open={storyPreview}
        onOpenChange={setStoryPreview}
        title={tr('canvasNode.storyPreview')}
      >
        <p>
          {storyboardMode === 'ai'
            ? tr('canvasNode.storyAiBoundary')
            : tr('canvasNode.localBoundary')}
        </p>
        <ol>
          {(() => {
            const occurrences = new Map<string, number>()
            return canvasNodeStoryboardSegments(props.node, allMaterials).map(
              (text) => {
                const occurrence = (occurrences.get(text) ?? 0) + 1
                occurrences.set(text, occurrence)
                return <li key={JSON.stringify([text, occurrence])}>{text}</li>
              }
            )
          })()}
        </ol>
      </Dialog>
      <VoicePicker
        open={voiceOpen}
        onOpenChange={setVoiceOpen}
        value={params.voiceName ?? ''}
        onChange={(voice) => {
          if (mutable()) {
            patchParams({
              ...latest.current.node.params,
              voiceId: voice.id,
              voiceName: voice.name,
            })
          }
        }}
        onCreate={() => {
          setVoiceOpen(false)
          setDetails(true)
        }}
      />
      <Dialog
        open={Boolean(currentPreview)}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewId(undefined)
            setAudioTool(undefined)
            setPreviewRange(undefined)
          }
        }}
        title={currentPreview?.name ?? tr(K.preview)}
        contentClassName='canvas-node-lightbox'
      >
        <div
          className='canvas-node-lightbox-body'
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') {
              event.preventDefault()
              movePreview(-1)
            }
            if (event.key === 'ArrowRight') {
              event.preventDefault()
              movePreview(1)
            }
          }}
        >
          {viewItems.length > 1 ? (
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label={tr(K.previous)}
              onClick={() => movePreview(-1)}
            >
              <ChevronLeft size={18} />
            </Button>
          ) : null}
          {currentPreview?.kind === 'image' && currentPreview.url ? (
            <img
              src={currentPreview.url}
              alt={currentPreview.name}
              className='preview-image'
              {...scope}
            />
          ) : null}
          {currentPreview?.kind === 'video' && currentPreview.url ? (
            <video
              key={currentPreview.id}
              ref={(element) => {
                mediaRef.current = element
              }}
              src={currentPreview.url}
              controls
              playsInline
              aria-label={currentPreview.name}
              className='preview-video'
              {...scope}
              onLoadedMetadata={mediaLoaded}
              onTimeUpdate={mediaTimeUpdated}
              onError={() => setNotice(tr('canvasNode.previewFailed'))}
            />
          ) : null}
          {currentPreview?.kind === 'audio' && currentPreview.url ? (
            <audio
              key={currentPreview.id}
              ref={(element) => {
                mediaRef.current = element
              }}
              src={currentPreview.url}
              controls
              aria-label={currentPreview.name}
              {...scope}
              onLoadedMetadata={mediaLoaded}
              onTimeUpdate={mediaTimeUpdated}
              onError={() => setNotice(tr('canvasNode.previewFailed'))}
            />
          ) : null}
          {currentPreview?.text !== undefined ? (
            <pre>{currentPreview.text}</pre>
          ) : null}
          {!currentPreview?.url && currentPreview?.text === undefined ? (
            <p>{tr('canvasNode.noRemoteUrl')}</p>
          ) : null}
          {viewItems.length > 1 ? (
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label={tr(K.next)}
              onClick={() => movePreview(1)}
            >
              <ChevronRight size={18} />
            </Button>
          ) : null}
        </div>
        {currentPreview?.kind === 'audio' ? (
          <div className='yg-bar canvas-node-audio-tools' {...scope}>
            <Button variant='ghost' onClick={() => setAudioTool('trim')}>
              {tr(K.trim)}
            </Button>
            <Button variant='ghost' onClick={() => setAudioTool('speed')}>
              {tr(K.speed)}
            </Button>
            {audioTool === 'speed' ? (
              <label>
                {tr('canvasNode.speed')}
                <Input
                  type='number'
                  min={0.1}
                  max={4}
                  step={0.05}
                  value={speed}
                  aria-label={tr('canvasNode.speed')}
                  onChange={(event) => setSpeed(event.target.value)}
                />
              </label>
            ) : null}
            {audioTool === 'trim' ? (
              <>
                <label>
                  {tr('canvasNode.start')}
                  <Input
                    type='number'
                    min={0}
                    max={duration}
                    step={0.1}
                    value={start}
                    aria-label={tr('canvasNode.start')}
                    onChange={(event) => setStart(event.target.value)}
                  />
                </label>
                <label>
                  {tr('canvasNode.end')}
                  <Input
                    type='number'
                    min={0}
                    max={duration}
                    step={0.1}
                    value={end}
                    aria-label={tr('canvasNode.end')}
                    onChange={(event) => setEnd(event.target.value)}
                  />
                </label>
              </>
            ) : null}
            {audioTool ? (
              <Button onClick={applyAudioPreview}>
                {tr('canvasNode.applyPreview')}
              </Button>
            ) : null}
            <small>{tr('canvasNode.previewOnly')}</small>
          </div>
        ) : null}
        {currentPreview ? (
          <Button
            variant='outline'
            disabled={!currentPreview.url && currentPreview.text === undefined}
            onClick={() => downloadItem(currentPreview)}
          >
            <Download size={13} />
            {tr(K.download)}
          </Button>
        ) : null}
      </Dialog>
    </div>
  )
}
