import {
  Check,
  Copy,
  CornerDownLeft,
  Download,
  History,
  Image as ImageIcon,
  Library,
  ScanLine,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  createElement,
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'

import { FIXTURES } from '../../data/artifacts'
import { MODELS } from '../../data/catalog'
import { getDemoChannels } from '../../data/channels'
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
  type SourceImageForm,
  type SourceImageSettings,
} from '../../data/source-image-local'
import {
  SOURCE_IMAGE_AGENTS,
  type SourceImageDefinition,
  type SourceImageSvgShape,
} from '../../data/source-image-registry'
import type { SourceImageMessageKey } from '../../i18n/source-image-messages'
import {
  attachmentFromAsset,
  makeAttachment,
  REUSE_ASSET_EVENT,
} from '../../lib/asset-use'
import { extensionForMime, newId } from '../../lib/format'
import { deleteAgentRunWithTasks } from '../../lib/task-engine'
import { useDemoStore, type AgentRun } from '../../store'
import type { AssetRecord, AttachmentRef } from '../../types'
import { Switch, useT } from '../common'
import { Dialog } from '../dialog'
import { ReferenceAssetPickerDialog } from '../ReferenceAssetPickerDialog'
import { SourceImagePreview } from './SourceImagePreview'

import '../../source-image-original.css'
import '../../source-image-workspace.css'

const CHAT_MODELS = MODELS.filter((model) => model.category === 'chat')
const IMAGE_MODELS = MODELS.filter((model) => model.category === 'image')
const SHARED_SCOPE = { 'data-v-6fb13570': '' }
const TEMPLATE_SCOPE = { 'data-v-73e01336': '' }
const CANVAS_SCOPE = { 'data-v-4b21ef8a': '' }
const DIALOGUE_SCOPE = { 'data-v-3b856b23': '' }
const ROLE_SCOPE = { 'data-v-c3766d40': '' }
const SETTINGS_SCOPE = { 'data-v-60a34977': '' }
const START_INPUT_SCOPE = { 'data-v-bd07c7ad': '' }
const REFERENCE_SCOPE = { 'data-v-f636fbdd': '' }
const TEXT_INPUT_SCOPE = { 'data-v-a6179c67': '' }
const RUN_INPUT_SCOPE = { 'data-v-b0e77b03': '' }
const START_TASK_SCOPE = { 'data-v-a8eaf38f': '' }
const TAB_KEYS = {
  references: 'agent.shengTuS2.huaBu.tabShangChuan',
  analysis: 'agent.shengTuS2.huaBu.tabFenXi',
  plan: 'agent.shengTuS2.huaBu.tabFangAn',
  images: 'agent.shengTuS2.huaBu.tabShengTu',
  copy: 'agent.shengTuS2.huaBu.tabWenAn',
  document: 'agent.shengTuS2.huaBu.tabWenDang',
  note: 'agent.shengTuS2.huaBu.tabBiJiYuLan',
  pictureBook: 'agent.shengTuS2.huaBu.tabHuiBenYuLan',
  article: 'agent.shengTuS2.huaBu.tabWenZhangYuLan',
} as const satisfies Record<string, SourceImageMessageKey>
type CanvasTab = keyof typeof TAB_KEYS
const PREVIEW_TABS: Record<string, CanvasTab | undefined> = {
  xiaohongshu: 'note',
  huiben: 'pictureBook',
  gongzhonghao: 'article',
}
const ROUTING_KEYS = {
  auto: 'sourceImage.best',
  price: 'sourceImage.price',
  speed: 'sourceImage.speed',
  success: 'sourceImage.success',
} as const
const TOOL_KEYS = {
  search: 'sourceImage.search',
  scrape: 'sourceImage.scrape',
  checkProduct: 'sourceImage.checkProduct',
} as const

function SourceSvg({
  shapes,
  scope,
  className,
}: {
  shapes: SourceImageSvgShape[]
  scope: string
  className?: string
}) {
  const scoped = { [scope]: '' }
  return (
    <svg
      {...scoped}
      className={className}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.8'
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
    >
      {shapes.map((shape, index) =>
        createElement(shape.tag, { ...scoped, ...shape.attrs, key: index })
      )}
    </svg>
  )
}

function initialCanvasTab(run?: AgentRun): CanvasTab {
  if (run?.status === 'complete') return 'images'
  if (run && run.stage >= 1) return 'plan'
  return 'references'
}

export function SourceImageWorkspace({
  agentId,
  onOpenAssets,
}: {
  agentId: string
  onOpenAssets: () => void
}) {
  const [draftEpoch, setDraftEpoch] = useState(0)
  const definition = SOURCE_IMAGE_AGENTS.find((agent) => agent.id === agentId)
  const run = useDemoStore((state) =>
    state.agentRuns.find(
      (item) => item.id === state.activeAgentRunId && item.agentId === agentId
    )
  )
  if (!definition) return null
  return (
    <ImageWorkspace
      key={`${agentId}:${run?.id ?? 'new'}:${draftEpoch}`}
      definition={definition}
      run={run}
      onOpenAssets={onOpenAssets}
      onNewTask={() => {
        useDemoStore.setState({ activeAgentRunId: null })
        setDraftEpoch((value) => value + 1)
      }}
    />
  )
}

function ImageWorkspace({
  definition,
  run,
  onOpenAssets,
  onNewTask,
}: {
  definition: SourceImageDefinition
  run?: AgentRun
  onOpenAssets: () => void
  onNewTask: () => void
}) {
  const { t, n, languages } = useT()
  const assets = useDemoStore((state) => state.assets)
  const allRuns = useDemoStore((state) => state.agentRuns)
  const runs = allRuns.filter((item) => item.agentId === definition.id)
  const [input, setInput] = useState(run?.input ?? '')
  const [form, setForm] = useState<SourceImageForm>(() =>
    normalizeImageForm(definition, run?.settings?.form)
  )
  const [settings, setSettings] = useState<SourceImageSettings>(() => ({
    ...defaultImageSettings(),
    ...run?.settings,
  }))
  const [attachments, setAttachments] = useState<AttachmentRef[]>(() =>
    (run?.materialIds ?? []).flatMap((id) => {
      const asset = useDemoStore
        .getState()
        .assets.find((item) => item.id === id && item.kind === 'image')
      return asset ? [attachmentFromAsset(asset)] : []
    })
  )
  const [automatic, setAutomatic] = useState(run?.automatic ?? false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(
    null
  )
  const [tab, setTab] = useState<CanvasTab>(() => initialCanvasTab(run))
  const { copyToClipboard } = useCopyToClipboard({ notify: false })
  const [mobileCanvas, setMobileCanvas] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [chat, setChat] = useState('')
  const [enterToSend, setEnterToSend] = useState(true)
  const [composerHeight, setComposerHeight] = useState(0)
  const [referencesExpanded, setReferencesExpanded] = useState(false)
  const [customPlatform, setCustomPlatform] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const composerRef = useRef<HTMLFormElement>(null)
  const alive = useRef(true)
  const inFlight = useRef(false)
  const attachmentsRef = useRef(attachments)
  const identity = { agentId: definition.id, runId: run?.id ?? null }
  const currentIdentity = () => {
    const state = useDemoStore.getState()
    return { agentId: state.activeAgentId, runId: state.activeAgentRunId }
  }
  const isCurrent = () =>
    alive.current && imageRunIdentityCurrent(identity, currentIdentity())
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    const element = composerRef.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() =>
      setComposerHeight(element.offsetHeight)
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Keyed by agent/run: late uploads can enter the library but never attach to another task.
  useEffect(() => {
    const reuse = (event: Event) => {
      if (!(event instanceof CustomEvent) || !isCurrent()) return
      const candidate: unknown = event.detail
      if (
        !candidate ||
        typeof candidate !== 'object' ||
        !('id' in candidate) ||
        typeof candidate.id !== 'string'
      ) {
        return
      }
      const asset = useDemoStore
        .getState()
        .assets.find((item) => item.id === candidate.id)
      if (asset?.kind === 'image') attachAssets([asset])
    }
    window.addEventListener(REUSE_ASSET_EVENT, reuse)
    return () => window.removeEventListener(REUSE_ASSET_EVENT, reuse)
  })

  const source = { [definition.scope]: '' }
  const accentStyle = {
    ...definition.theme,
    '--accent-r-g-b': definition.accent,
  } as CSSProperties
  const parameters = imageRequestParameters(definition, form)
  const outputs = (run?.fixtureIds ?? []).flatMap((id) => {
    const fixture = FIXTURES.find(
      (item) => item.id === id && item.mime.startsWith('image/')
    )
    return fixture ? [fixture] : []
  })
  const selectedModels = (settings.imageModelIds ?? []).flatMap((id) =>
    IMAGE_MODELS.filter((model) => model.id === id)
  )
  const planModels = selectedModels.length
    ? selectedModels.slice(0, 3)
    : IMAGE_MODELS.slice(0, 1)
  const needsCopy =
    definition.variant === 'dianshang'
      ? imageFieldValues(form, '交付内容').includes('文案')
      : ['xiaohongshu', 'gongzhonghao', 'huiben'].includes(definition.variant)
  const needsDocument =
    definition.variant === 'dianshang' &&
    imageFieldValues(form, '交付内容').includes('Word文档')
  const tabs: CanvasTab[] = ['references', 'analysis', 'plan', 'images']
  if (needsCopy) tabs.push('copy')
  if (needsDocument) tabs.push('document')
  const previewTab = PREVIEW_TABS[definition.variant]
  if (previewTab) tabs.push(previewTab)
  const activeTab = tabs.includes(tab) ? tab : 'references'
  const localizedParameters = definition.fields
    .filter((field) => parameters[field.key])
    .map((field) => {
      const values = imageFieldValues(form, field.key).map((value) => {
        const option = field.options.find((item) => item.value === value)
        return option ? t(option.label) : value.replace(/^自定义:/, '')
      })
      const custom = form[`${field.key}:custom`]
      return `${t(field.label)}: ${[...values, ...(typeof custom === 'string' && custom ? [custom] : [])].join(' · ')}`
    })
  const localCopy = [t('sourceImage.local'), input, ...localizedParameters]
    .filter(Boolean)
    .join('\n\n')

  function editRun(patch: Partial<AgentRun>) {
    if (run && isCurrent()) {
      useDemoStore.getState().updateAgentRun(run.id, patch)
    }
  }
  function saveForm(next: SourceImageForm) {
    setForm(next)
    editRun({
      settings: { ...settings, form: next },
      stage: 0,
      status: 'pending',
      fixtureIds: [],
    })
  }
  function saveSettings(patch: Partial<SourceImageSettings>) {
    const next = { ...settings, ...patch }
    setSettings(next)
    editRun({
      settings: { ...next, form },
      stage: 0,
      status: 'pending',
      fixtureIds: [],
    })
  }
  function saveAttachments(next: AttachmentRef[]) {
    attachmentsRef.current = next
    setAttachments(next)
    editRun({
      materialIds: next.flatMap((item) => (item.assetId ? [item.assetId] : [])),
      stage: 0,
      status: 'pending',
      fixtureIds: [],
    })
  }
  function attachAssets(items: AssetRecord[]) {
    if (!isCurrent()) return
    const next = [...attachmentsRef.current]
    for (const asset of items) {
      if (
        asset.kind !== 'image' ||
        next.some((item) => item.assetId === asset.id)
      ) {
        continue
      }
      if (next.length >= definition.maxImages) {
        setError(t('sourceImage.limit'))
        break
      }
      next.push(attachmentFromAsset(asset))
    }
    saveAttachments(next)
  }
  async function upload(files: File[]) {
    if (inFlight.current || !files.length) return
    if (
      files.some(
        (file) =>
          !file.type.startsWith('image/') || file.size > 20 * 1024 * 1024
      ) ||
      files.length + attachments.length > definition.maxImages
    ) {
      setError(t('sourceImage.limit'))
      return
    }
    inFlight.current = true
    setUploading(true)
    setError('')
    try {
      const uploaded = await Promise.all(
        files.map((file) => makeAttachment(file))
      )
      if (!isCurrent()) return
      const fresh = uploaded.flatMap((attachment) => {
        const asset = useDemoStore
          .getState()
          .assets.find((item) => item.id === attachment.assetId)
        return asset ? [asset] : []
      })
      attachAssets(fresh)
    } catch {
      if (isCurrent()) setError(t('sourceImage.uploadError'))
    } finally {
      inFlight.current = false
      if (isCurrent()) setUploading(false)
    }
  }
  function createRun() {
    if (uploading || inFlight.current) return
    const invalid = validateImageRequest(
      input,
      attachments.length,
      definition.maxImages
    )
    if (invalid) {
      setError(
        t(invalid === 'required' ? 'sourceImage.required' : 'sourceImage.limit')
      )
      return
    }
    const materialIds = attachments.flatMap((item) =>
      item.assetId ? [item.assetId] : []
    )
    const savedSettings = { ...settings, form }
    const record: AgentRun = {
      id: newId('source-image'),
      agentId: definition.id,
      input: input.trim(),
      stage: automatic ? 2 : 0,
      status: automatic ? 'complete' : 'pending',
      automatic,
      createdAt: Date.now(),
      pages: 0,
      materialIds,
      settings: savedSettings,
      fixtureIds: automatic
        ? localImageFixtureIds(
            definition,
            input,
            form,
            savedSettings,
            materialIds
          )
        : [],
    }
    useDemoStore.getState().addAgentRun(record)
    useDemoStore.setState({ activeAgentRunId: record.id })
  }
  function advance() {
    if (!run || !isCurrent() || uploading || inFlight.current) return
    const invalid = validateImageRequest(
      run.input,
      attachments.length,
      definition.maxImages
    )
    if (invalid) {
      setError(
        t(invalid === 'required' ? 'sourceImage.required' : 'sourceImage.limit')
      )
      return
    }
    if (run.stage < 1 && !automatic) {
      editRun({ stage: 1, status: 'pending' })
      setTab('plan')
      return
    }
    const fixtureIds = localImageFixtureIds(
      definition,
      run.input,
      form,
      { ...settings, form },
      run.materialIds
    )
    editRun({
      stage: 2,
      status: 'complete',
      fixtureIds,
      automatic,
      settings: { ...settings, form },
    })
    setTab('images')
  }
  function saveOutput(fixture: (typeof FIXTURES)[number]) {
    const id = `${run?.id ?? definition.id}:${fixture.id}`
    if (!useDemoStore.getState().assets.some((asset) => asset.id === id)) {
      useDemoStore.getState().addAsset({
        id,
        name: `${t(definition.title)}.${extensionForMime(fixture.mime)}`,
        mime: fixture.mime,
        size: fixture.bytes,
        kind: 'image',
        createdAt: Date.now(),
        url: fixture.url,
        source: 'generated',
        description: localCopy,
      })
    }
    useDemoStore.getState().setToast({
      id: newId('toast'),
      title: t('sourceImage.saved'),
      variant: 'success',
    })
  }
  async function copyLocalText() {
    const copied = await copyToClipboard(localCopy)
    if (!isCurrent()) return
    if (copied) {
      useDemoStore.getState().setToast({
        id: newId('toast'),
        title: t('agent.shengTuS2.huaBu.yiFuZhi'),
        variant: 'success',
      })
    } else setError(t('sourceImage.copyError'))
  }
  const header = (
    <header {...SHARED_SCOPE} className='sts2-gongzuo-tou'>
      <div {...SHARED_SCOPE} className='sts2-gongzuo-renwu'>
        <span
          {...SHARED_SCOPE}
          className='sts2-gongzuo-ming'
          title={run?.input}
        >
          {run?.input || t(definition.title)}
        </span>
        <span {...SHARED_SCOPE} className='sts2-gongzuo-zt' role='status'>
          {t(
            run?.status === 'complete'
              ? 'sourceImage.complete'
              : 'sourceImage.pending'
          )}
        </span>
      </div>
      <div {...SHARED_SCOPE} className='sts2-gongzuo-caozuo'>
        <Button
          {...SHARED_SCOPE}
          variant='ghost'
          className='sts2-tubiao-btn'
          title={t('sourceImage.history')}
          aria-label={t('sourceImage.history')}
          onClick={() => setHistoryOpen(true)}
        >
          <svg
            viewBox='0 0 24 24'
            fill='none'
            width='16'
            height='16'
            aria-hidden='true'
          >
            <circle
              cx='12'
              cy='12'
              r='9'
              stroke='currentColor'
              strokeWidth='1.5'
            />
            <path
              d='M12 7v5l3 3'
              stroke='currentColor'
              strokeWidth='1.5'
              strokeLinecap='round'
            />
          </svg>
        </Button>
        <Button
          {...SHARED_SCOPE}
          variant='ghost'
          className='sts2-tubiao-btn'
          aria-label={t('agent.shengTuS2.qiShiYe.sheZhi')}
          onClick={() => setSettingsOpen(true)}
        >
          <svg
            viewBox='0 0 24 24'
            fill='none'
            width='16'
            height='16'
            aria-hidden='true'
          >
            <circle
              cx='12'
              cy='12'
              r='3.2'
              stroke='currentColor'
              strokeWidth='1.5'
            />
            <path
              d='M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.06-.4.1-.8.1-1.2z'
              stroke='currentColor'
              strokeWidth='1.3'
              strokeLinejoin='round'
            />
          </svg>
        </Button>
        <Button
          {...SHARED_SCOPE}
          variant='ghost'
          className='sts2-tubiao-btn sts2-xinjian-btn'
          onClick={onNewTask}
        >
          <svg
            viewBox='0 0 24 24'
            fill='none'
            width='14'
            height='14'
            aria-hidden='true'
          >
            <path
              d='M12 5v14M5 12h14'
              stroke='currentColor'
              strokeWidth='2'
              strokeLinecap='round'
            />
          </svg>
          <span>{t('sourceImage.new')}</span>
        </Button>
      </div>
    </header>
  )

  const fieldForm = (
    <div {...source} className='sts2-rukou'>
      {definition.fields
        .filter((field) => visibleImageField(field, form))
        .map((field) => (
          <div key={field.key} {...source} className='sts2-rukou-hang'>
            <div {...source} className='sts2-rukou-biao'>
              <div {...source} className='sts2-rukou-icon-wrap'>
                <SourceSvg
                  shapes={field.icon}
                  scope={definition.scope}
                  className='sts2-rukou-icon'
                />
              </div>
              <span
                {...source}
                className='sts2-rukou-biao-wen'
                id={`${definition.id}-${field.key}`}
              >
                {t(field.label)}
              </span>
            </div>
            <div
              {...source}
              className='sts2-rukou-qu sts2-rukou-chips'
              role='group'
              aria-labelledby={`${definition.id}-${field.key}`}
            >
              {field.key === '销售平台' ? (
                <div data-v-a7159ea4='' className='ptxz-rongqi'>
                  {field.options.map((option) => {
                    const selected = imageFieldValues(form, field.key).includes(
                      option.value
                    )
                    return (
                      <Button
                        key={option.value}
                        data-v-a7159ea4=''
                        variant='ghost'
                        className={`ptxz-chip${selected ? ' ptxz-xuanzhong' : ''}`}
                        aria-pressed={selected}
                        onClick={() =>
                          saveForm(
                            toggleImageField(
                              definition,
                              form,
                              field,
                              option.value
                            )
                          )
                        }
                      >
                        {selected ? (
                          <svg
                            data-v-a7159ea4=''
                            className='ptxz-gou'
                            viewBox='0 0 12 12'
                            width='12'
                            height='12'
                            fill='none'
                            aria-hidden='true'
                          >
                            <path
                              d='M2 6.5L4.5 9L10 3'
                              stroke='currentColor'
                              strokeWidth='1.6'
                              strokeLinecap='round'
                              strokeLinejoin='round'
                            />
                          </svg>
                        ) : null}
                        <span>{t(option.label)}</span>
                      </Button>
                    )
                  })}
                  {imageFieldValues(form, field.key)
                    .filter((value) => value.startsWith('自定义:'))
                    .map((value) => (
                      <Button
                        key={value}
                        data-v-a7159ea4=''
                        variant='ghost'
                        className='ptxz-chip ptxz-xuanzhong'
                        aria-pressed
                        onClick={() =>
                          saveForm(
                            toggleImageField(definition, form, field, value)
                          )
                        }
                      >
                        <span>{value.slice(4)}</span>
                        <svg
                          data-v-a7159ea4=''
                          className='ptxz-cha'
                          viewBox='0 0 12 12'
                          width='10'
                          height='10'
                          fill='none'
                          aria-hidden='true'
                        >
                          <path
                            d='M3 3L9 9M9 3L3 9'
                            stroke='currentColor'
                            strokeWidth='1.4'
                            strokeLinecap='round'
                          />
                        </svg>
                      </Button>
                    ))}
                  {customPlatform === null ? (
                    <Button
                      data-v-a7159ea4=''
                      variant='ghost'
                      className='ptxz-chip ptxz-jia'
                      onClick={() => setCustomPlatform('')}
                    >
                      <svg
                        viewBox='0 0 12 12'
                        width='12'
                        height='12'
                        fill='none'
                        aria-hidden='true'
                      >
                        <path
                          d='M6 2V10M2 6H10'
                          stroke='currentColor'
                          strokeWidth='1.4'
                          strokeLinecap='round'
                        />
                      </svg>
                      <span>{t('sourceImage.custom')}</span>
                    </Button>
                  ) : (
                    <div data-v-a7159ea4='' className='ptxz-zidingyi-shuru'>
                      <Input
                        data-v-a7159ea4=''
                        className='ptxz-input'
                        autoFocus
                        aria-label={t('sourceImage.customPlatform')}
                        placeholder={t('sourceImage.customPlatform')}
                        maxLength={30}
                        value={customPlatform}
                        onChange={(event) =>
                          setCustomPlatform(event.target.value)
                        }
                        onBlur={(event) => {
                          const value = event.currentTarget.value.trim()
                          if (value) {
                            saveForm(
                              normalizeImageForm(definition, {
                                ...form,
                                [field.key]: [
                                  ...imageFieldValues(form, field.key),
                                  `自定义:${value}`,
                                ],
                              })
                            )
                          }
                          setCustomPlatform(null)
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            event.currentTarget.blur()
                          } else if (event.key === 'Escape') {
                            event.currentTarget.value = ''
                            setCustomPlatform(null)
                          }
                        }}
                      />
                    </div>
                  )}
                </div>
              ) : (
                field.options.map((option) => {
                  const selected = imageFieldValues(form, field.key).includes(
                    option.value
                  )
                  const locked = field.locked?.includes(option.value) ?? false
                  return (
                    <Button
                      key={option.value}
                      {...source}
                      variant='ghost'
                      className={`sts2-rukou-chip${selected ? ' sts2-rukou-chip-active' : ''}`}
                      aria-pressed={selected}
                      aria-disabled={locked}
                      title={locked ? t('sourceImage.locked') : t(option.label)}
                      onClick={() =>
                        saveForm(
                          toggleImageField(
                            definition,
                            form,
                            field,
                            option.value
                          )
                        )
                      }
                    >
                      {selected ? (
                        <svg
                          {...source}
                          className='sts2-rukou-gou'
                          viewBox='0 0 12 12'
                          width='11'
                          height='11'
                          fill='none'
                          aria-hidden='true'
                        >
                          <path
                            {...source}
                            d='M2 6.5L4.5 9L10 3'
                            stroke='currentColor'
                            strokeWidth='1.8'
                            strokeLinecap='round'
                            strokeLinejoin='round'
                          />
                        </svg>
                      ) : null}
                      <span>{t(option.label)}</span>
                      {locked ? <small>{t('sourceImage.locked')}</small> : null}
                    </Button>
                  )
                })
              )}
              {field.placeholder && field.key !== '销售平台' ? (
                <Input
                  {...source}
                  aria-label={`${t(field.label)} · ${t('sourceImage.custom')}`}
                  className='sts2-rukou-shuru'
                  maxLength={field.customMax ?? 50}
                  placeholder={t(field.placeholder)}
                  value={
                    typeof form[`${field.key}:custom`] === 'string'
                      ? String(form[`${field.key}:custom`])
                      : ''
                  }
                  onChange={(event) =>
                    saveForm(
                      normalizeImageForm(definition, {
                        ...form,
                        [`${field.key}:custom`]: event.target.value,
                      })
                    )
                  }
                />
              ) : null}
            </div>
          </div>
        ))}
    </div>
  )

  const references = (
    <div className='source-image-reference-list'>
      {attachments.map((attachment) => (
        <div
          className='source-image-reference'
          key={attachment.assetId ?? attachment.id}
        >
          <Button
            variant='ghost'
            className='source-image-reference-preview'
            aria-label={`${t('sourceImage.preview')}: ${attachment.name}`}
            onClick={() =>
              setPreview({
                url:
                  assets.find((asset) => asset.id === attachment.assetId)
                    ?.url ?? attachment.url,
                name: attachment.name,
              })
            }
          >
            <img
              src={
                assets.find((asset) => asset.id === attachment.assetId)?.url ??
                attachment.url
              }
              alt={attachment.name}
            />
          </Button>
          <Button
            variant='ghost'
            className='source-image-remove'
            aria-label={`${t('agent.shengTuS2.gongGong.shanChu')}: ${attachment.name}`}
            onClick={() =>
              saveAttachments(
                attachments.filter((item) => item.id !== attachment.id)
              )
            }
          >
            <X size={14} />
          </Button>
        </div>
      ))}
    </div>
  )
  const uploadControls = (
    <>
      <input
        ref={fileRef}
        type='file'
        aria-label={t('sourceImage.upload')}
        accept='image/*'
        multiple
        hidden
        onChange={(event) => {
          void upload([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
      <div className='source-image-upload-controls'>
        <Button
          variant='outline'
          disabled={uploading || attachments.length >= definition.maxImages}
          onClick={() => fileRef.current?.click()}
        >
          <Upload size={14} />
          {t(uploading ? 'sourceImage.uploading' : 'sourceImage.upload')}
        </Button>
        <Button
          variant='outline'
          disabled={uploading || attachments.length >= definition.maxImages}
          onClick={() => setPickerOpen(true)}
        >
          <ImageIcon size={14} />
          {t('sourceImage.assets')}
        </Button>
        <Button variant='ghost' onClick={onOpenAssets}>
          {t('sourceImage.openAssets')}
        </Button>
        <span>
          {n(attachments.length)}/{n(definition.maxImages)}
        </span>
      </div>
    </>
  )
  const composer = (
    <form
      {...START_INPUT_SCOPE}
      ref={composerRef}
      className='bottom-input-wrapper'
      onSubmit={(event) => {
        event.preventDefault()
        createRun()
      }}
    >
      <div
        {...START_INPUT_SCOPE}
        className='bottom-container'
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          void upload([...event.dataTransfer.files])
        }}
      >
        <div {...START_INPUT_SCOPE} className='top-section'>
          <div {...START_INPUT_SCOPE} className='left-section'>
            <div {...REFERENCE_SCOPE} className='cankaotu-container'>
              <input
                ref={fileRef}
                type='file'
                aria-label={t('sourceImage.upload')}
                accept='image/*'
                multiple
                hidden
                onChange={(event) => {
                  void upload([...(event.target.files ?? [])])
                  event.target.value = ''
                }}
              />
              {!attachments.length ? (
                <Button
                  {...REFERENCE_SCOPE}
                  variant='ghost'
                  className='initial-upload'
                  aria-label={t(definition.label)}
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                >
                  <div {...REFERENCE_SCOPE} className='upload-placeholder'>
                    <div {...REFERENCE_SCOPE} className='plus-icon'>
                      +
                    </div>
                    <div {...REFERENCE_SCOPE} className='frame-label'>
                      {t(definition.label)}
                    </div>
                  </div>
                </Button>
              ) : (
                <div
                  {...REFERENCE_SCOPE}
                  className='image-stack-container'
                  onMouseEnter={() => setReferencesExpanded(true)}
                  onMouseLeave={() => setReferencesExpanded(false)}
                >
                  {attachments.map((attachment, index) => (
                    <div
                      key={attachment.id}
                      {...REFERENCE_SCOPE}
                      className={`image-upload-card stacked-card has-image${referencesExpanded ? ' expanded' : ''}`}
                      style={{
                        zIndex: attachments.length - index,
                        transform: referencesExpanded
                          ? `translateX(${(index * 56) / 16}rem) rotate(${index % 2 === 0 ? -8 : 8}deg)`
                          : `rotate(${index % 2 === 0 ? -(10 + index * 4) : 10 + index * 4}deg)`,
                      }}
                    >
                      <Button
                        {...REFERENCE_SCOPE}
                        variant='ghost'
                        className='image-preview'
                        aria-label={`${t('sourceImage.preview')}: ${attachment.name}`}
                        onClick={() =>
                          setPreview({
                            url:
                              assets.find(
                                (asset) => asset.id === attachment.assetId
                              )?.url ?? attachment.url,
                            name: attachment.name,
                          })
                        }
                      >
                        <img
                          {...REFERENCE_SCOPE}
                          src={
                            assets.find(
                              (asset) => asset.id === attachment.assetId
                            )?.url ?? attachment.url
                          }
                          alt={attachment.name}
                        />
                      </Button>
                      <Button
                        {...REFERENCE_SCOPE}
                        variant='ghost'
                        className='delete-btn-expanded'
                        aria-label={`${t('agent.shengTuS2.gongGong.shanChu')}: ${attachment.name}`}
                        onClick={() =>
                          saveAttachments(
                            attachments.filter(
                              (item) => item.id !== attachment.id
                            )
                          )
                        }
                      >
                        <X size={8} />
                      </Button>
                    </div>
                  ))}
                  {attachments.length < definition.maxImages ? (
                    <Button
                      {...REFERENCE_SCOPE}
                      variant='ghost'
                      className={`unified-upload-component ${referencesExpanded ? 'expanded' : 'collapsed'}`}
                      aria-label={t(definition.label)}
                      disabled={uploading}
                      onClick={() => fileRef.current?.click()}
                      style={{
                        zIndex: referencesExpanded ? 0 : 100,
                        transform: referencesExpanded
                          ? `translateX(${(attachments.length * 56) / 16}rem) rotate(${attachments.length % 2 === 0 ? -8 : 8}deg)`
                          : 'translateX(2.5rem) translateY(3.4375rem)',
                      }}
                    >
                      <div {...REFERENCE_SCOPE} className='card-form'>
                        <div
                          {...REFERENCE_SCOPE}
                          className='upload-placeholder'
                        >
                          <div {...REFERENCE_SCOPE} className='plus-icon'>
                            +
                          </div>
                          <div {...REFERENCE_SCOPE} className='frame-label'>
                            {t(definition.label)}
                          </div>
                        </div>
                      </div>
                      <div {...REFERENCE_SCOPE} className='circle-form'>
                        <div {...REFERENCE_SCOPE} className='add-icon'>
                          +
                        </div>
                      </div>
                    </Button>
                  ) : null}
                </div>
              )}
            </div>
          </div>
          <div {...START_INPUT_SCOPE} className='right-section'>
            <div {...TEXT_INPUT_SCOPE} className='shurukuang-wrapper'>
              <Textarea
                {...TEXT_INPUT_SCOPE}
                id={`${definition.id}-request`}
                className='shurukuang-textarea'
                aria-label={t('sourceImage.description')}
                maxLength={5000}
                value={input}
                placeholder={t(definition.placeholder)}
                onChange={(event) => {
                  setInput(event.target.value)
                  setError('')
                }}
                onKeyDown={(event) => {
                  if (
                    enterToSend &&
                    event.key === 'Enter' &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault()
                    createRun()
                  }
                }}
                onPaste={(event) => {
                  const files = [...event.clipboardData.files].filter((file) =>
                    file.type.startsWith('image/')
                  )
                  if (files.length) {
                    event.preventDefault()
                    void upload(files)
                  }
                }}
                aria-describedby={error ? 'source-image-error' : undefined}
              />
            </div>
          </div>
        </div>
        <div {...START_INPUT_SCOPE} className='bottom-section'>
          <div
            {...START_INPUT_SCOPE}
            className='bottom-action-slot bottom-action-left'
          >
            <div {...TEMPLATE_SCOPE} className='config-btn-wrapper'>
              <Button
                {...TEMPLATE_SCOPE}
                variant='ghost'
                className='config-btn'
                aria-label={t('agent.shengTuS2.qiShiYe.sheZhi')}
                onClick={() => setSettingsOpen(true)}
              >
                <Settings size={18} strokeWidth={1.9} />
              </Button>
            </div>
          </div>
          <div {...START_INPUT_SCOPE} className='spacer' />
          <div
            {...START_INPUT_SCOPE}
            className='bottom-action-slot bottom-action-right'
          />
          <Button
            {...START_INPUT_SCOPE}
            variant='ghost'
            type='submit'
            className='send-button'
            style={{ backgroundColor: `rgba(${definition.accent}, .9)` }}
            disabled={uploading}
            aria-label={t('sourceImage.start')}
            title={t('sourceImage.localNote')}
          >
            <svg
              {...START_INPUT_SCOPE}
              className='send-icon'
              viewBox='0 0 24 24'
              width='16'
              height='16'
              fill='none'
              aria-hidden='true'
            >
              <path
                d='M4 12L20 4l-4.5 16-4-6.5L4 12z'
                stroke='currentColor'
                strokeWidth='1.6'
                strokeLinejoin='round'
              />
            </svg>
          </Button>
        </div>
        {error ? (
          <p id='source-image-error' role='alert'>
            {error}
          </p>
        ) : null}
      </div>
      <div {...START_INPUT_SCOPE} className='bottom-external-mode-actions'>
        <Button
          {...START_INPUT_SCOPE}
          variant='ghost'
          className={`enter-mode-button${enterToSend ? '' : ' is-enter-newline'}`}
          aria-label={t(
            enterToSend ? 'sourceImage.enterSend' : 'sourceImage.enterNewline'
          )}
          aria-pressed={enterToSend}
          onClick={() => setEnterToSend(!enterToSend)}
        >
          <CornerDownLeft size={14} strokeWidth={1.9} />
        </Button>
      </div>
      <div {...START_INPUT_SCOPE} className='bottom-left-mode-actions'>
        <Button
          {...START_INPUT_SCOPE}
          variant='ghost'
          className='mode-action-button ext-asset-btn'
          aria-label={t('sourceImage.assets')}
          disabled={uploading || attachments.length >= definition.maxImages}
          onClick={() => setPickerOpen(true)}
        >
          <Library className='asset-lib-icon' size={12} />
        </Button>
        <Button
          {...START_INPUT_SCOPE}
          variant='ghost'
          className='mode-action-button ext-asset-btn'
          aria-label={t('sourceImage.openAssets')}
          onClick={onOpenAssets}
        >
          <ImageIcon size={12} />
        </Button>
        <Button
          {...START_INPUT_SCOPE}
          variant='ghost'
          className='mode-action-button ext-scan-btn'
          disabled
          title={t('sourceImage.localNote')}
          aria-label={t('sourceImage.scan')}
        >
          <ScanLine size={14} strokeWidth={2.2} />
        </Button>
      </div>
    </form>
  )

  const imageCards = (
    <div {...CANVAS_SCOPE} className='sts2-sc-wangge source-image-results'>
      {outputs.map((fixture, index) => (
        <figure key={fixture.id} {...CANVAS_SCOPE} className='sts2-sc-gezi'>
          <ImageResult
            key={fixture.url}
            url={fixture.url}
            name={`${t(definition.title)} ${n(index + 1)}`}
            onPreview={() =>
              setPreview({ url: fixture.url, name: t(definition.title) })
            }
          />
          <figcaption>
            <span>
              {n(index + 1)} · {fixture.mime}
            </span>
            <div className='source-image-result-actions'>
              <Button
                variant='ghost'
                aria-label={t('agent.shengTuS2.huaBu.xiaZai')}
                render={
                  <a
                    href={fixture.url}
                    download={`${definition.variant}-${index + 1}.${extensionForMime(fixture.mime)}`}
                  />
                }
              >
                <Download size={15} />
              </Button>
              <Button variant='ghost' onClick={() => saveOutput(fixture)}>
                {t('sourceImage.save')}
              </Button>
            </div>
          </figcaption>
        </figure>
      ))}
    </div>
  )
  function renderCanvasContent() {
    if (activeTab === 'references') {
      return (
        <>
          {references}
          {uploadControls}
          {!attachments.length ? (
            <p className='sts2-hb-kong' {...CANVAS_SCOPE}>
              {t('sourceImage.noImages')}
            </p>
          ) : null}
        </>
      )
    }
    if (activeTab === 'analysis') {
      return (
        <div {...CANVAS_SCOPE} className='sts2-fx-ka'>
          <h3>{t('sourceImage.local')}</h3>
          <p>{t('sourceImage.localNote')}</p>
          <p>{run?.input}</p>
          {localizedParameters.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )
    }
    if (activeTab === 'plan') {
      const planScope = { 'data-v-b451ac8e': '' }
      const columns = (
        <colgroup>
          {[
            'xu',
            'biaoti',
            'leixing',
            'tishici',
            'moxing',
            'zhangshu',
            'zhuangtai',
          ].map((name) => (
            <col
              key={name}
              {...planScope}
              className={`sts2-fabg-col-${name}`}
            />
          ))}
        </colgroup>
      )
      return (
        <div {...CANVAS_SCOPE} className='sts2-hb-qu'>
          <p>{t('sourceImage.localNote')}</p>
          {run && run.stage >= 1 ? (
            <div {...planScope} className='sts2-fabg'>
              <div {...planScope} className='sts2-fabg-toubu'>
                <table {...planScope} className='sts2-fabg-biao'>
                  {columns}
                  <thead {...planScope}>
                    <tr {...planScope}>
                      <th {...planScope} className='sts2-fabg-xu'>
                        #
                      </th>
                      <th {...planScope}>
                        {t('agent.shengTuS2.fangAnBiaoGe.biaoTi')}
                      </th>
                      <th {...planScope}>
                        {t('agent.shengTuS2.fangAnBiaoGe.leiXing')}
                      </th>
                      <th {...planScope}>
                        {t('agent.shengTuS2.fangAnBiaoGe.tiShiCi')}
                      </th>
                      <th {...planScope}>
                        {t('agent.shengTuS2.fangAnBiaoGe.moxingYuKuanGaoBi')}
                      </th>
                      <th {...planScope}>
                        {t('agent.shengTuS2.fangAnBiaoGe.zhangShu')}
                      </th>
                      <th {...planScope}>
                        {t('agent.shengTuS2.fangAnBiaoGe.zhuangTai')}
                      </th>
                    </tr>
                  </thead>
                </table>
              </div>
              <div {...planScope} className='sts2-fabg-shenti'>
                <table {...planScope} className='sts2-fabg-biao'>
                  {columns}
                  <tbody {...planScope}>
                    {planModels.map((model, index) => (
                      <tr key={model.id} {...planScope}>
                        <td {...planScope} className='sts2-fabg-xu'>
                          {n(index + 1)}
                        </td>
                        <td {...planScope}>
                          <span {...planScope} className='sts2-fabg-wen'>
                            {run.input}
                          </span>
                        </td>
                        <td {...planScope}>
                          <span {...planScope} className='sts2-fabg-wen'>
                            {t('sourceImage.local')}
                          </span>
                        </td>
                        <td {...planScope} className='sts2-fabg-chang'>
                          <span
                            {...planScope}
                            className='sts2-fabg-wen sts2-fabg-duohang'
                          >
                            {localCopy}
                          </span>
                        </td>
                        <td {...planScope}>
                          <div
                            {...planScope}
                            className='sts2-fabg-moxing-bi sts2-fabg-moxing-bi-readonly'
                          >
                            <span {...planScope} className='sts2-moxing-text'>
                              {model.name}
                            </span>
                          </div>
                        </td>
                        <td {...planScope} className='sts2-fabg-zhangshu'>
                          {n(1)}
                        </td>
                        <td {...planScope}>
                          <span {...planScope} className='sts2-fabg-zt'>
                            {t(
                              run.status === 'complete'
                                ? 'sourceImage.complete'
                                : 'sourceImage.pending'
                            )}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <p {...CANVAS_SCOPE} className='sts2-hb-kong'>
              {t('sourceImage.empty')}
            </p>
          )}
          {run?.status !== 'complete' ? (
            <Button disabled={uploading} onClick={advance}>
              {t(
                run && run.stage >= 1
                  ? 'sourceImage.confirm'
                  : 'sourceImage.plan'
              )}
            </Button>
          ) : null}
        </div>
      )
    }
    if (activeTab === 'images') {
      return outputs.length ? (
        imageCards
      ) : (
        <p {...CANVAS_SCOPE} className='sts2-hb-kong'>
          {t('sourceImage.noImages')}
        </p>
      )
    }
    if (activeTab === 'copy' || activeTab === 'document') {
      return (
        <article {...CANVAS_SCOPE} className='sts2-wa-ka'>
          <header>
            <h3>
              {t(
                activeTab === 'document'
                  ? 'sourceImage.docLocal'
                  : 'sourceImage.local'
              )}
            </h3>
            <Button variant='ghost' onClick={() => void copyLocalText()}>
              <Copy size={15} />
              {t('agent.shengTuS2.huaBu.fuZhi')}
            </Button>
          </header>
          <p className='source-image-preserve'>{localCopy}</p>
          {activeTab === 'document' && run?.status === 'complete' ? (
            <Button
              variant='outline'
              render={
                <a
                  href={
                    FIXTURES.find((fixture) => fixture.id === 'doc-docx')?.url
                  }
                  download='local-sample.docx'
                />
              }
            >
              <Download size={15} />
              {t('agent.shengTuS2.huaBu.xiaZai')}
            </Button>
          ) : null}
        </article>
      )
    }
    return (
      <SourceImagePreview
        key={activeTab}
        kind={activeTab}
        title={run?.input ?? t(definition.title)}
        text={localCopy}
        images={outputs}
        createdAt={run?.createdAt ?? Date.now()}
        onPreview={(url) => setPreview({ url, name: t(definition.title) })}
        onCopy={() => void copyLocalText()}
      />
    )
  }
  const canvas = (
    <section
      {...CANVAS_SCOPE}
      className='sts2-huabu'
      aria-label={t('sourceImage.local')}
    >
      <div
        {...CANVAS_SCOPE}
        className='sts2-huabu-tabs'
        role='tablist'
        aria-label={t('sourceImage.local')}
        onKeyDown={(event) => {
          const position = tabs.indexOf(activeTab)
          let next = position
          if (event.key === 'ArrowRight') next = (position + 1) % tabs.length
          else if (event.key === 'ArrowLeft') {
            next = (position - 1 + tabs.length) % tabs.length
          } else if (event.key === 'Home') next = 0
          else if (event.key === 'End') next = tabs.length - 1
          else return
          event.preventDefault()
          const destination = tabs[next]
          if (!destination) return
          setTab(destination)
          event.currentTarget
            .querySelector<HTMLElement>(`#source-image-tab-${destination}`)
            ?.focus()
        }}
      >
        {tabs.map((item) => (
          <Button
            key={item}
            {...CANVAS_SCOPE}
            variant='ghost'
            role='tab'
            tabIndex={activeTab === item ? 0 : -1}
            id={`source-image-tab-${item}`}
            aria-selected={activeTab === item}
            aria-controls={`source-image-panel-${item}`}
            className={`sts2-huabu-tab${activeTab === item ? ' sts2-huabu-tab-huo' : ''}`}
            onClick={() => setTab(item)}
          >
            {t(TAB_KEYS[item])}
            {item === 'images' ? ` ${n(outputs.length)}` : ''}
          </Button>
        ))}
      </div>
      <div
        {...CANVAS_SCOPE}
        className='sts2-huabu-shen'
        role='tabpanel'
        id={`source-image-panel-${activeTab}`}
        aria-labelledby={`source-image-tab-${activeTab}`}
      >
        {renderCanvasContent()}
      </div>
    </section>
  )

  return (
    <div
      {...SHARED_SCOPE}
      className='source-image-workspace agents-workspace s2-yemian sts2-yemian'
      style={accentStyle}
      data-agent-id={definition.id}
    >
      {!run ? (
        <div
          {...source}
          {...TEMPLATE_SCOPE}
          className='qsy-moban-rongqi source-image-start'
        >
          <SourceBackground scope={definition.backgroundScope} />
          <div
            {...TEMPLATE_SCOPE}
            className='content-wrapper'
            style={{
              paddingBottom: composerHeight
                ? `${composerHeight + 2.75 * (Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16.8)}px`
                : '11.5rem',
            }}
          >
            <div {...TEMPLATE_SCOPE} className='hero-section'>
              <div {...source} className='sts2-hero'>
                <div {...source} className='sts2-hero-guang' />
                <div {...source} className='sts2-hero-suo'>
                  <div {...source} className='sts2-hero-logo'>
                    <img
                      {...source}
                      src={`/llm-demo/source/${definition.variant === 'dianshang' ? 'dianshangs2' : definition.variant}.svg`}
                      alt={t(definition.title)}
                    />
                    <span {...source} className='sts2-hero-logo-shan' />
                  </div>
                  <div {...source} className='sts2-hero-wen'>
                    <div {...source} className='sts2-hero-meixian'>
                      <span {...source} className='sts2-hero-meixian-dian' />
                      <span {...source} className='sts2-hero-meixian-wen'>
                        {t(definition.badge)}
                      </span>
                    </div>
                    <h1 {...source} className='sts2-hero-biaoti'>
                      <span {...source} className='sts2-hero-biaoti-wen'>
                        {t(definition.title)}
                      </span>
                      <span {...source} className='sts2-hero-s2'>
                        {t(definition.version)}
                      </span>
                    </h1>
                  </div>
                </div>
                <div {...source} className='sts2-hero-nengli'>
                  {definition.capabilities.map((key, index) => (
                    <Fragment key={key}>
                      {index ? (
                        <span {...source} className='sts2-hero-nengli-ge' />
                      ) : null}
                      <span {...source} className='sts2-hero-nengli-xiang'>
                        {t(key)}
                      </span>
                    </Fragment>
                  ))}
                </div>
              </div>
            </div>
            <div {...source} className='sts2-above-wrapper'>
              <section {...source} className='sts2-caozuoqu'>
                <div {...source} className='sts2-caozuoqu-guang' />
                <header {...source} className='sts2-caozuoqu-tou'>
                  <div {...source} className='sts2-caozuoqu-icon'>
                    <SourceSvg
                      shapes={definition.operationIcon}
                      scope={definition.scope}
                    />
                  </div>
                  <div {...source} className='sts2-caozuoqu-wen'>
                    <div {...source} className='sts2-caozuoqu-biaoti'>
                      {t(definition.heading)}
                    </div>
                    <div {...source} className='sts2-caozuoqu-fubiaoti'>
                      {t(definition.subheading)}
                    </div>
                  </div>
                </header>
                {fieldForm}
              </section>
            </div>
          </div>
          <div {...START_TASK_SCOPE} className='renwu-panel'>
            <Button
              {...START_TASK_SCOPE}
              variant='ghost'
              className='new-task-btn'
              onClick={onNewTask}
            >
              <svg
                width='14'
                height='14'
                viewBox='0 0 24 24'
                fill='none'
                aria-hidden='true'
              >
                <path
                  d='M12 5V19M5 12H19'
                  stroke='currentColor'
                  strokeWidth='2'
                  strokeLinecap='round'
                />
              </svg>
              <span {...START_TASK_SCOPE} className='btn-text'>
                {t('sourceImage.new')}
              </span>
            </Button>
            <div
              {...START_TASK_SCOPE}
              className={`history-trigger${historyOpen ? ' expanded' : ''}`}
            >
              <Button
                {...START_TASK_SCOPE}
                variant='ghost'
                className='trigger-bar'
                aria-label={t('sourceImage.history')}
                aria-expanded={historyOpen}
                onClick={() => setHistoryOpen(!historyOpen)}
              >
                <History size={14} />
                <span {...START_TASK_SCOPE} className='trigger-text'>
                  {t('sourceImage.history')}
                </span>
                <svg
                  {...START_TASK_SCOPE}
                  className='trigger-arrow'
                  width='10'
                  height='10'
                  viewBox='0 0 24 24'
                  fill='none'
                  aria-hidden='true'
                >
                  <path
                    d='M6 9L12 15L18 9'
                    stroke='currentColor'
                    strokeWidth='2'
                    strokeLinecap='round'
                  />
                </svg>
              </Button>
              {historyOpen ? (
                <div {...START_TASK_SCOPE} className='dropdown-panel'>
                  <div {...START_TASK_SCOPE} className='list-wrapper'>
                    {runs.length ? (
                      runs.map((item) => (
                        <div
                          key={item.id}
                          {...START_TASK_SCOPE}
                          className='task-item'
                        >
                          <Button
                            {...START_TASK_SCOPE}
                            variant='ghost'
                            className='item-body'
                            onClick={() => {
                              useDemoStore.setState({
                                activeAgentRunId: item.id,
                              })
                              setHistoryOpen(false)
                            }}
                          >
                            <span {...START_TASK_SCOPE} className='item-title'>
                              {item.input || t(definition.title)}
                            </span>
                          </Button>
                          <Button
                            {...START_TASK_SCOPE}
                            variant='ghost'
                            className='act-btn del-btn'
                            aria-label={t('agent.shengTuS2.gongGong.shanChu')}
                            onClick={() => setDeleteId(item.id)}
                          >
                            <Trash2 size={11} />
                          </Button>
                        </div>
                      ))
                    ) : (
                      <div {...START_TASK_SCOPE} className='state-box'>
                        {t('sourceImage.emptyHistory')}
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
          {composer}
          <div {...TEMPLATE_SCOPE} className='wide-legacy-actions'>
            <div {...TEMPLATE_SCOPE} className='config-btn-wrapper'>
              <Button
                {...TEMPLATE_SCOPE}
                variant='ghost'
                className='config-btn'
                aria-label={t('agent.shengTuS2.qiShiYe.sheZhi')}
                onClick={() => setSettingsOpen(true)}
              >
                <span {...TEMPLATE_SCOPE} className='config-btn-bg' />
                <Settings size={18} strokeWidth={1.9} />
              </Button>
            </div>
          </div>
          <div {...TEMPLATE_SCOPE} className='compact-action-entry'>
            <Button
              {...TEMPLATE_SCOPE}
              variant='ghost'
              className='compact-action-fab'
              aria-label={t('agent.shengTuS2.qiShiYe.sheZhi')}
              onClick={() => setSettingsOpen(true)}
            >
              <Settings size={18} strokeWidth={1.8} />
              <span>{t('agent.shengTuS2.qiShiYe.sheZhi')}</span>
            </Button>
          </div>
        </div>
      ) : (
        <div {...SHARED_SCOPE} className='sts2-gongzuo'>
          {header}
          <div {...SHARED_SCOPE} className='sts2-gongzuo-shen'>
            <div
              {...SHARED_SCOPE}
              className={`sts2-gongzuo-huabu${mobileCanvas ? ' sts2-huabu-fu' : ''}`}
            >
              {mobileCanvas ? (
                <div {...SHARED_SCOPE} className='sts2-huabu-fu-tou'>
                  <span>{t('sourceImage.local')}</span>
                  <Button
                    {...SHARED_SCOPE}
                    variant='ghost'
                    className='sts2-tubiao-btn'
                    aria-label={t('agent.shengTuS2.gongGong.guanBi')}
                    onClick={() => setMobileCanvas(false)}
                  >
                    <X size={16} />
                  </Button>
                </div>
              ) : null}
              {canvas}
            </div>
            <div {...SHARED_SCOPE} className='sts2-gongzuo-duihua'>
              <div {...DIALOGUE_SCOPE} className='sts2-duihualiu-wai'>
                <div {...DIALOGUE_SCOPE} className='sts2-duihualiu'>
                  <div {...DIALOGUE_SCOPE} className='sts2-duihualiu-nei'>
                    <div {...DIALOGUE_SCOPE} className='sts2-yonghu-pao-hang'>
                      <div {...DIALOGUE_SCOPE} className='sts2-yonghu-pao'>
                        <p {...DIALOGUE_SCOPE} className='sts2-yonghu-wen'>
                          {run.input}
                        </p>
                      </div>
                    </div>
                    <div {...ROLE_SCOPE} className='sts2-jueseka-zhuguan'>
                      <div {...ROLE_SCOPE} className='sts2-jueseka-tou'>
                        <span {...ROLE_SCOPE} className='sts2-jueseka-ming'>
                          {t('sourceImage.local')}
                        </span>
                      </div>
                      <div
                        {...ROLE_SCOPE}
                        className='sts2-jueseka-zhuguan-shen'
                      >
                        <p>{t('sourceImage.localNote')}</p>
                        {localizedParameters.map((line) => (
                          <p key={line}>{line}</p>
                        ))}
                        <p>
                          {t('sourceImage.imageModels')}:{' '}
                          {planModels.map((model) => model.name).join(' · ')}
                        </p>
                      </div>
                    </div>
                    {run.status !== 'complete' ? (
                      <div
                        {...DIALOGUE_SCOPE}
                        className='sts2-hudong-ka sts2-hudong-huo'
                      >
                        <div {...DIALOGUE_SCOPE} className='sts2-hudong-biaoti'>
                          {t('sourceImage.local')}
                          <span
                            {...DIALOGUE_SCOPE}
                            className='sts2-hudong-wait-badge'
                          >
                            {t('sourceImage.pending')}
                          </span>
                        </div>
                        <div {...DIALOGUE_SCOPE} className='sts2-hudong-yindao'>
                          <label className='source-image-switch-row'>
                            <Switch
                              checked={automatic}
                              onChange={(value) => {
                                setAutomatic(value)
                                editRun({ automatic: value })
                              }}
                              label={t('sourceImage.auto')}
                            />
                            {t(
                              automatic
                                ? 'sourceImage.auto'
                                : 'sourceImage.manual'
                            )}
                          </label>
                        </div>
                        <div {...DIALOGUE_SCOPE} className='sts2-hudong-jiao'>
                          <Button
                            {...DIALOGUE_SCOPE}
                            disabled={uploading}
                            onClick={advance}
                          >
                            {t(
                              run.stage >= 1 || automatic
                                ? 'sourceImage.confirm'
                                : 'sourceImage.plan'
                            )}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                    <details className='source-image-run-parameters'>
                      <summary>{t('sourceImage.description')}</summary>
                      {fieldForm}
                    </details>
                  </div>
                </div>
              </div>
              <form
                {...SHARED_SCOPE}
                className='sts2-gongzuo-shuru'
                onSubmit={(event) => {
                  event.preventDefault()
                  if (!chat.trim() || uploading || inFlight.current) return
                  const next = `${run.input}\n${chat.trim()}`.slice(0, 5000)
                  setInput(next)
                  editRun({
                    input: next,
                    stage: 0,
                    status: 'pending',
                    fixtureIds: [],
                  })
                  setChat('')
                  setTab('analysis')
                }}
              >
                <div {...RUN_INPUT_SCOPE} className='sts2-shuru'>
                  <div {...RUN_INPUT_SCOPE} className='sts2-shuru-hang'>
                    <Button
                      {...RUN_INPUT_SCOPE}
                      variant='ghost'
                      className='sts2-shuru-fujian'
                      aria-label={t('sourceImage.assets')}
                      disabled={uploading}
                      onClick={() => setPickerOpen(true)}
                    >
                      <svg
                        viewBox='0 0 24 24'
                        width='17'
                        height='17'
                        fill='none'
                        aria-hidden='true'
                      >
                        <path
                          d='M21 15V6.5A3.5 3.5 0 0 0 17.5 3h-11A3.5 3.5 0 0 0 3 6.5v11A3.5 3.5 0 0 0 6.5 21H15'
                          stroke='currentColor'
                          strokeWidth='1.5'
                          strokeLinecap='round'
                        />
                        <path
                          d='M3 16l4.5-4.5a2 2 0 0 1 2.8 0L16 17M14 14.5l1.7-1.7a2 2 0 0 1 2.8 0L21 15.3M18 18.5v4M16 20.5h4'
                          stroke='currentColor'
                          strokeWidth='1.5'
                          strokeLinecap='round'
                          strokeLinejoin='round'
                        />
                        <circle cx='15' cy='8' r='1.4' fill='currentColor' />
                      </svg>
                    </Button>
                    <Textarea
                      {...RUN_INPUT_SCOPE}
                      id='source-image-chat'
                      className='sts2-shuru-kuang'
                      rows={1}
                      aria-label={t('sourceImage.chat')}
                      placeholder={t('sourceImage.chat')}
                      value={chat}
                      maxLength={Math.max(0, 4999 - run.input.length)}
                      onChange={(event) => setChat(event.target.value)}
                      onKeyDown={(event) => {
                        if (
                          event.key === 'Enter' &&
                          !event.shiftKey &&
                          !event.nativeEvent.isComposing
                        ) {
                          event.preventDefault()
                          event.currentTarget.form?.requestSubmit()
                        }
                      }}
                    />
                    <Button
                      {...RUN_INPUT_SCOPE}
                      variant='ghost'
                      className='sts2-shuru-fasong'
                      type='submit'
                      disabled={!chat.trim() || uploading}
                      aria-label={t('sourceImage.send')}
                    >
                      <svg
                        viewBox='0 0 24 24'
                        width='16'
                        height='16'
                        fill='none'
                        aria-hidden='true'
                      >
                        <path
                          d='M4 12L20 4l-4.5 16-4-6.5L4 12z'
                          stroke='currentColor'
                          strokeWidth='1.6'
                          strokeLinejoin='round'
                        />
                      </svg>
                    </Button>
                  </div>
                  {error ? <p role='alert'>{error}</p> : null}
                </div>
              </form>
            </div>
          </div>
          <Button
            {...SHARED_SCOPE}
            variant='ghost'
            className='sts2-huabu-anniu'
            aria-label={t('sourceImage.local')}
            onClick={() => setMobileCanvas(true)}
          >
            <ImageIcon size={18} />
            <span {...SHARED_SCOPE} className='sts2-huabu-anniu-wen'>
              {t(TAB_KEYS[activeTab])}
            </span>
          </Button>
        </div>
      )}
      <Dialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        title={t('agent.shengTuS2.qiShiYe.sheZhi')}
        description={t('sourceImage.settingsNote')}
        contentClassName='source-image-settings agents-workspace s2-piaoceng'
        footer={
          <Button onClick={() => setSettingsOpen(false)}>
            {t('agent.shengTuS2.gongGong.guanBi')}
          </Button>
        }
      >
        <div {...SETTINGS_SCOPE} className='source-image-settings-grid'>
          <label>
            {t(automatic ? 'sourceImage.auto' : 'sourceImage.manual')}
            <Switch
              checked={automatic}
              onChange={setAutomatic}
              label={t('sourceImage.auto')}
            />
          </label>
          <label>
            {t('sourceImage.chatModel')}
            <NativeSelect
              value={settings.chatModelId ?? ''}
              onChange={(event) =>
                saveSettings({
                  chatModelId: event.target.value,
                  channelId: null,
                })
              }
            >
              <NativeSelectOption value=''>
                {t('sourceImage.adaptive')}
              </NativeSelectOption>
              {CHAT_MODELS.map((model) => (
                <NativeSelectOption key={model.id} value={model.id}>
                  {model.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <label>
            {t('sourceImage.channel')}
            <NativeSelect
              value={settings.channelId ?? ''}
              onChange={(event) =>
                saveSettings({ channelId: event.target.value || null })
              }
            >
              <NativeSelectOption value=''>
                {t('sourceImage.adaptive')}
              </NativeSelectOption>
              {getDemoChannels(settings.chatModelId ?? '').map((channel) => (
                <NativeSelectOption key={channel.id} value={channel.id}>
                  {channel.vendor} · {channel.id}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <fieldset>
            <legend>{t('sourceImage.imageModels')}</legend>
            <div className='source-image-model-list'>
              {IMAGE_MODELS.map((model) => (
                <Button
                  variant='outline'
                  key={model.id}
                  aria-pressed={
                    settings.imageModelIds?.includes(model.id) ?? false
                  }
                  onClick={() => {
                    const ids = settings.imageModelIds ?? []
                    const next = ids.includes(model.id)
                      ? ids.filter((id) => id !== model.id)
                      : [...ids, model.id]
                    saveSettings({
                      imageModelIds: next,
                      modelId: next[0] ?? '',
                    })
                  }}
                >
                  {settings.imageModelIds?.includes(model.id) ? (
                    <Check size={12} />
                  ) : null}
                  {model.name}
                </Button>
              ))}
            </div>
          </fieldset>
          <label>
            {t('sourceImage.language')}
            <NativeSelect
              value={settings.outputLanguage}
              onChange={(event) =>
                saveSettings({ outputLanguage: event.target.value })
              }
            >
              <NativeSelectOption value='adaptive'>
                {t('sourceImage.adaptive')}
              </NativeSelectOption>
              {languages.map((language) => (
                <NativeSelectOption value={language.code} key={language.code}>
                  {language.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <label>
            {t('sourceImage.routing')}
            <NativeSelect
              value={settings.routing ?? 'auto'}
              onChange={(event) =>
                saveSettings({ routing: event.target.value })
              }
            >
              {(['auto', 'price', 'speed', 'success'] as const).map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {t(ROUTING_KEYS[value])}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          {(['search', 'scrape', 'checkProduct'] as const).map((key) => (
            <label className='source-image-switch-row' key={key}>
              <Switch
                checked={settings[key] ?? key !== 'checkProduct'}
                onChange={(value) => saveSettings({ [key]: value })}
                label={t(TOOL_KEYS[key])}
              />
              {t(TOOL_KEYS[key])}
            </label>
          ))}
          <label>
            {t('sourceImage.loops')}
            <NativeSelect
              disabled={!settings.checkProduct}
              value={String(imageLoops(settings.loops))}
              onChange={(event) =>
                saveSettings({ loops: imageLoops(Number(event.target.value)) })
              }
            >
              {[1, 2, 3].map((value) => (
                <NativeSelectOption key={value} value={String(value)}>
                  {n(value)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
        </div>
      </Dialog>
      <Dialog
        open={!!run && historyOpen}
        onOpenChange={setHistoryOpen}
        title={t('sourceImage.history')}
      >
        {runs.length ? (
          runs.map((item) => (
            <div className='source-image-history-row' key={item.id}>
              <Button
                variant='ghost'
                className='source-image-history-select'
                onClick={() => {
                  useDemoStore.setState({ activeAgentRunId: item.id })
                  setHistoryOpen(false)
                }}
              >
                <span>{item.input || t(definition.title)}</span>
                <small>
                  {t(
                    item.status === 'complete'
                      ? 'sourceImage.complete'
                      : 'sourceImage.pending'
                  )}
                </small>
              </Button>
              <Button
                variant='ghost'
                aria-label={t('agent.shengTuS2.gongGong.shanChu')}
                onClick={() => setDeleteId(item.id)}
              >
                <Trash2 size={15} />
              </Button>
            </div>
          ))
        ) : (
          <p>{t('sourceImage.emptyHistory')}</p>
        )}
      </Dialog>
      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={(open) => {
          if (!open) setDeleteId(null)
        }}
        title={t('sourceImage.deleteConfirm')}
        desc={t('sourceImage.local')}
        cancelBtnText={t('agent.shengTuS2.gongGong.quXiao')}
        confirmText={t('agent.shengTuS2.gongGong.shanChu')}
        destructive
        handleConfirm={() => {
          if (deleteId) {
            deleteAgentRunWithTasks(deleteId)
            if (deleteId === run?.id) {
              useDemoStore.setState({ activeAgentRunId: null })
            }
          }
          setDeleteId(null)
        }}
      />
      <Dialog
        open={!!preview}
        onOpenChange={(open) => {
          if (!open) setPreview(null)
        }}
        title={t('sourceImage.preview')}
        contentClassName='source-image-preview-dialog'
      >
        {preview ? (
          <ImageResult
            key={preview.url}
            url={preview.url}
            name={preview.name}
          />
        ) : null}
      </Dialog>
      <ReferenceAssetPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        limit={Math.max(0, definition.maxImages - attachments.length)}
        onConfirm={(items) => {
          attachAssets(items)
          setPickerOpen(false)
        }}
      />
    </div>
  )
}

function SourceBackground({ scope }: { scope: string }) {
  const [particles] = useState(() =>
    Array.from({ length: 30 }, () => ({
      x: Math.random() * 100,
      y: Math.random() * 100,
      size: 2 + Math.random() * 3,
      delay: Math.random() * 20,
    }))
  )
  const scoped = { [scope]: '' }
  return (
    <div {...scoped} className='beijing-container' aria-hidden='true'>
      <div {...scoped} className='gradient-flow' />
      <div {...scoped} className='gradient-orb orb-1' />
      <div {...scoped} className='gradient-orb orb-2' />
      <div {...scoped} className='gradient-orb orb-3' />
      <div {...scoped} className='grid-lines' />
      <div {...scoped} className='particles'>
        {particles.map((particle) => (
          <div
            key={`${particle.x}:${particle.y}`}
            {...scoped}
            className='particle'
            style={{
              left: `${particle.x}%`,
              top: `${particle.y}%`,
              width: particle.size,
              height: particle.size,
              animationDelay: `${particle.delay}s`,
            }}
          />
        ))}
      </div>
      <svg
        {...scoped}
        className='connection-lines'
        preserveAspectRatio='none'
        viewBox='0 0 100 100'
      >
        <path {...scoped} className='conn-line' d='M10,90 Q30,40 90,20' />
        <path
          {...scoped}
          className='conn-line delay-1'
          d='M0,50 Q50,30 100,60'
        />
        <path
          {...scoped}
          className='conn-line delay-2'
          d='M20,100 Q60,60 80,10'
        />
      </svg>
    </div>
  )
}

function ImageResult({
  url,
  name,
  onPreview,
}: {
  url: string
  name: string
  onPreview?: () => void
}) {
  const { t } = useT()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  if (failed) {
    return (
      <div role='alert' className='source-image-image-error'>
        <p>{t('sourceImage.imageError')}</p>
        <Button
          variant='outline'
          onClick={() => {
            setAttempt(attempt + 1)
            setFailed(false)
          }}
        >
          {t('sourceImage.retry')}
        </Button>
      </div>
    )
  }
  const image = (
    <img key={attempt} src={url} alt={name} onError={() => setFailed(true)} />
  )
  return onPreview ? (
    <Button
      variant='ghost'
      className='source-image-result-preview'
      aria-label={`${t('sourceImage.preview')}: ${name}`}
      onClick={onPreview}
    >
      {image}
    </Button>
  ) : (
    image
  )
}
