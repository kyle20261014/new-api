import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'

import { MODELS } from '../../data/catalog'
import {
  SOURCE_TEXT_FORMS,
  type SourceTextField,
} from '../../data/source-text-forms'
import {
  DEMO_LANGUAGES,
  translate,
  type DemoLanguage,
} from '../../i18n/messages'
import { loadAssetBlob } from '../../lib/asset-store'
import {
  attachmentFromAsset,
  makeAttachment,
  REUSE_ASSET_EVENT,
} from '../../lib/asset-use'
import { downloadText, fileKind, newId } from '../../lib/format'
import { deleteAgentRunWithTasks as deleteRun } from '../../lib/task-engine'
import { useDemoStore, type AgentRun } from '../../store'
import type { AssetRecord, AttachmentRef } from '../../types'
import { ChannelPicker } from '../ChannelDialog'
import { useT, Switch } from '../common'
import { Dialog } from '../dialog'
import { SourceTextForm, SourceTextHero } from './SourceTextForm'
import {
  canStartText,
  createTextSession,
  emptyTextForm,
  makeTextSample,
  replaceIntentPhrase,
  sourceTextParameters,
  TEXT_CHECKPOINTS,
  textFormSummary,
  textList,
  textValue,
  validTextMaterials,
  type TextForm,
  type TextMaterial,
} from './text-state'

import '../../source-text-original.css'
import '../../source-text-adapter.css'

const templateScope = { 'data-v-73e01336': '' }
const inputScope = { 'data-v-bd07c7ad': '' }
const textareaScope = { 'data-v-a6179c67': '' }

function runMaterials(run: AgentRun): TextMaterial[] {
  const names = textList(run.settings?.form ?? {}, '_materialNames')
  return names.map((name, index) => ({
    id: run.materialIds?.[index] ?? String(index),
    name,
    size: 0,
    kind: fileKind('', name),
  }))
}

export function SourceTextWorkspace(props: {
  agentId: string
  onOpenAssets: () => void
}): ReactNode {
  if (!Object.hasOwn(SOURCE_TEXT_FORMS, props.agentId)) return null
  // Keying the session makes agent changes an unmount boundary for uploads and timers.
  return (
    <TextWorkspaceSession
      key={props.agentId}
      agentId={props.agentId}
      onOpenAssets={props.onOpenAssets}
    />
  )
}

function TextWorkspaceSession(props: {
  agentId: string
  onOpenAssets: () => void
}): ReactNode {
  const { t, language } = useT()
  const d = SOURCE_TEXT_FORMS[props.agentId]
  const runs = useDemoStore((state) => state.agentRuns)
  const selectedId = useDemoStore((state) => state.activeAgentRunId)
  const addRun = useDemoStore((state) => state.addAgentRun)
  const updateRun = useDemoStore((state) => state.updateAgentRun)
  const session = useRef(createTextSession())
  const busy = useRef(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const composerRef = useRef<HTMLDivElement>(null)
  const [composerHeight, setComposerHeight] = useState(220)
  const [form, setForm] = useState<TextForm>(emptyTextForm)
  const [input, setInput] = useState('')
  const [materials, setMaterials] = useState<AttachmentRef[]>([])
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [novelConfirm, setNovelConfirm] = useState(false)
  const [automatic, setAutomatic] = useState(false)
  const [modelId, setModelId] = useState('chat-002')
  const [outputLanguage, setOutputLanguage] = useState<DemoLanguage | ''>('')
  const [webSearch, setWebSearch] = useState(true)
  const [pageRead, setPageRead] = useState(true)
  const run = runs.find(
    (item) => item.id === selectedId && item.agentId === props.agentId
  )
  const currentRuns = runs.filter((item) => item.agentId === props.agentId)
  const hasSnapshot = run?.settings?.form?._kind === 'source-text'
  const style = {
    '--s2-accent-rgb': d.accent,
    '--qsy-zhuse-rgb': d.accent,
    '--accent-r-g-b': d.accent,
    '--text-composer-height': `${composerHeight}px`,
  } as CSSProperties
  const variantScope = { [d.scope]: '' }
  const valid = canStartText(d, form, input, materials)
  const selectRun = (id: string | null) => {
    session.current.invalidate()
    busy.current = false
    setUploading(false)
    setError('')
    setNovelConfirm(false)
    useDemoStore.setState({ activeAgentRunId: id })
  }
  const newTask = () => {
    selectRun(null)
    setForm(emptyTextForm())
    setInput('')
    setMaterials([])
  }
  useEffect(() => {
    const currentSession = session.current
    return () => currentSession.invalidate()
  }, [])
  useEffect(() => {
    session.current.invalidate()
    busy.current = false
    setUploading(false)
  }, [selectedId])
  useEffect(() => {
    const composer = composerRef.current
    if (!composer || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() =>
      setComposerHeight(composer.getBoundingClientRect().height)
    )
    observer.observe(composer)
    return () => observer.disconnect()
  }, [run?.id])
  useEffect(() => {
    if (run) return
    const reuse = (event: Event) => {
      const asset = (event as CustomEvent<AssetRecord>).detail
      if (!asset?.id) return
      setMaterials((previous) => {
        const next = [
          ...previous.filter((item) => item.assetId !== asset.id),
          attachmentFromAsset(asset),
        ]
        if (validTextMaterials(d, next)) {
          setError('')
          return next
        }
        setError(t('sourceText.invalidMaterials'))
        return previous
      })
    }
    window.addEventListener(REUSE_ASSET_EVENT, reuse)
    return () => window.removeEventListener(REUSE_ASSET_EVENT, reuse)
  }, [d, run, t])

  const changeForm = (
    next: TextForm,
    field?: SourceTextField,
    value?: string
  ) => {
    if (field?.id === 'intent') {
      const oldOption = field.options.find(
        (option) => option.value === form.intent
      )
      const newOption = field.options.find(
        (option) => option.value === value && next.intent === value
      )
      setInput((previous) =>
        replaceIntentPhrase(
          previous,
          oldOption?.phrase ? t(oldOption.phrase) : '',
          newOption?.phrase ? t(newOption.phrase) : ''
        )
      )
    }
    setForm(next)
    setError('')
  }
  const upload = async (files: File[]) => {
    if (!files.length || busy.current) return
    const candidates = files.map((file) => ({
      id: '',
      name: file.name,
      kind: fileKind(file.type, file.name),
      size: file.size,
    }))
    if (!validTextMaterials(d, [...materials, ...candidates])) {
      setError(t('sourceText.invalidMaterials'))
      return
    }
    const token = session.current.capture()
    busy.current = true
    setUploading(true)
    setError('')
    const uploaded: AttachmentRef[] = []
    try {
      for (const file of files) {
        if (!session.current.current(token)) return
        uploaded.push(await makeAttachment(file))
      }
      if (session.current.current(token)) {
        setMaterials((previous) => {
          const next = [...previous, ...uploaded]
          if (!validTextMaterials(d, next)) {
            setError(t('sourceText.invalidMaterials'))
            return previous
          }
          return next
        })
      }
    } catch {
      if (session.current.current(token)) setError(t('sourceText.uploadFailed'))
    } finally {
      if (session.current.current(token)) {
        busy.current = false
        setUploading(false)
      }
    }
  }
  const startRun = async (snapshot = form, requestInput = input) => {
    if (busy.current || !canStartText(d, snapshot, requestInput, materials)) {
      return
    }
    const token = session.current.capture()
    busy.current = true
    const frozen: TextForm = structuredClone(snapshot)
    const frozenMaterials = [...materials]
    const frozenInput = requestInput.trim()
    const frozenLanguage = outputLanguage || language
    const channel = useDemoStore.getState()
    frozen._channelId = channel.channelId ?? ''
    frozen._strategy = channel.channelStrategy
    frozen._webSearch = String(webSearch)
    frozen._pageRead = String(pageRead)
    setUploading(true)
    try {
      const contents: string[] = []
      for (const material of frozenMaterials) {
        if (!session.current.current(token)) return
        if (!/\.(txt|md|csv)$/i.test(material.name) || !material.assetId) {
          continue
        }
        const blob = await loadAssetBlob(material.assetId)
        if (!session.current.current(token)) return
        if (blob) {
          contents.push(
            `${material.name}\n${(await blob.slice(0, 80000).text()).slice(0, 20000)}`
          )
        }
      }
      if (!session.current.current(token)) return
      frozen._kind = 'source-text'
      if (d.variant === 'juben' && frozenMaterials.length && !frozen.intent) {
        frozen.intent = '改编原著'
      }
      frozen._parameters = JSON.stringify(
        sourceTextParameters(props.agentId, frozen)
      )
      frozen._materialNames = frozenMaterials.map((item) => item.name)
      frozen._materialText = contents.join('\n\n')
      const id = newId('text-run')
      const next: AgentRun = {
        id,
        agentId: props.agentId,
        input: frozenInput,
        stage: 0,
        status: 'pending',
        automatic,
        createdAt: Date.now(),
        pages: 1,
        materialIds: frozenMaterials.map((item) => item.assetId ?? item.id),
        settings: {
          modelId,
          outputLanguage: frozenLanguage,
          layout: 'text-local',
          form: frozen,
        },
      }
      addRun(next)
      selectRun(id)
    } catch {
      if (session.current.current(token)) setError(t('sourceText.uploadFailed'))
    } finally {
      if (session.current.current(token)) {
        busy.current = false
        setUploading(false)
      }
    }
  }
  const submit = () => {
    if (
      d.variant === 'xiaoshuo' &&
      form.intent === '从头新写' &&
      materials.length
    ) {
      setNovelConfirm(true)
      return
    }
    void startRun()
  }
  const advance = useCallback(
    (id: string, stage: number) => {
      const state = useDemoStore.getState()
      const saved = state.agentRuns.find(
        (item) => item.id === id && item.agentId === props.agentId
      )
      if (
        state.activeAgentRunId !== id ||
        !saved ||
        saved.stage !== stage ||
        saved.status !== 'pending' ||
        saved.settings?.form?._kind !== 'source-text'
      ) {
        return
      }
      const savedForm = saved.settings.form
      const savedLanguage =
        DEMO_LANGUAGES.find(
          (item) => item.code === saved.settings?.outputLanguage
        )?.code ?? language
      const sample = makeTextSample(
        props.agentId,
        savedForm,
        saved.input,
        runMaterials(saved),
        (key) => translate(key, savedLanguage)
      )
      updateRun(id, {
        stage: Math.min(stage + 1, 2),
        status: stage >= 2 ? 'complete' : 'pending',
        settings: {
          ...saved.settings,
          form: { ...savedForm, _output: sample },
        },
      })
    },
    [props.agentId, language, updateRun]
  )
  useEffect(() => {
    if (
      !run?.automatic ||
      run.status !== 'pending' ||
      !hasSnapshot ||
      historyOpen ||
      settingsOpen ||
      helpOpen
    ) {
      return
    }
    const id = run.id
    const stage = run.stage
    const token = session.current.capture()
    const timer = window.setTimeout(() => {
      if (session.current.current(token)) advance(id, stage)
    }, 600)
    return () => window.clearTimeout(timer)
  }, [run, hasSnapshot, historyOpen, settingsOpen, helpOpen, advance])
  const download = () => {
    const output = textValue(run?.settings?.form ?? {}, '_output')
    if (!output) return
    downloadText(output, `${d.variant}-local-sample.txt`, 'text/plain')
  }
  const actionBar = (
    <div className='source-text-actions'>
      <Button type='button' variant='ghost' onClick={newTask}>
        {t('sourceText.new')}
      </Button>
      <Button
        type='button'
        variant='ghost'
        onClick={() => {
          session.current.invalidate()
          busy.current = false
          setUploading(false)
          setHistoryOpen(true)
        }}
      >
        {t('sourceText.history')}
      </Button>
      <Button type='button' variant='ghost' onClick={() => setHelpOpen(true)}>
        {t('sourceText.help')}
      </Button>
      <Button
        type='button'
        variant='ghost'
        disabled={!!run}
        onClick={() => setSettingsOpen(true)}
      >
        {t('sourceText.settings')}
      </Button>
    </div>
  )

  return (
    <div
      className='source-text-workspace qsy-moban-rongqi'
      style={style}
      {...templateScope}
    >
      {actionBar}
      <div className='content-wrapper' {...templateScope}>
        {!run ? (
          <>
            <div className='hero-section' {...templateScope}>
              <SourceTextHero definition={d} />
            </div>
            <div className='sts2-above-wrapper' {...variantScope}>
              <SourceTextForm
                definition={d}
                form={form}
                onChange={changeForm}
              />
            </div>
          </>
        ) : (
          <section className='source-text-run' aria-live='polite'>
            <h1>{t(d.title)}</h1>
            <p className='source-text-local'>{t('sourceText.local')}</p>
            {!hasSnapshot ? (
              <p>{t('sourceText.unsupportedRun')}</p>
            ) : (
              <>
                <ol className='source-text-checkpoints'>
                  {TEXT_CHECKPOINTS.map((key, index) => (
                    <li
                      key={key}
                      aria-current={run.stage === index ? 'step' : undefined}
                      data-done={run.status === 'complete' || index < run.stage}
                    >
                      {t(key)}
                    </li>
                  ))}
                </ol>
                <p>
                  {t(
                    run.status === 'complete'
                      ? 'sourceText.complete'
                      : 'sourceText.paused'
                  )}
                </p>
                <p>
                  {t(
                    run.stage === 0
                      ? 'sourceText.planBody'
                      : 'sourceText.reviewBody'
                  )}
                </p>
                <pre className='source-text-snapshot'>
                  {`${run.input}\n\n${textFormSummary(
                    props.agentId,
                    run.settings?.form ?? {},
                    t
                  )}`}
                </pre>
                {textList(run.settings?.form ?? {}, '_materialNames').map(
                  (name, index) => (
                    <p key={run.materialIds?.[index] ?? name}>{name}</p>
                  )
                )}
                {run.stage > 0 ? (
                  <pre className='source-text-output'>
                    {textValue(run.settings?.form ?? {}, '_output')}
                  </pre>
                ) : null}
                <div className='source-text-run-buttons'>
                  {run.status === 'pending' ? (
                    <Button
                      type='button'
                      onClick={() => advance(run.id, run.stage)}
                    >
                      {t('sourceText.next')}
                    </Button>
                  ) : null}
                  <Switch
                    label={t('sourceText.automatic')}
                    checked={run.automatic}
                    onChange={(value) =>
                      updateRun(run.id, { automatic: value })
                    }
                  />
                  <span>{t('sourceText.automatic')}</span>
                  {run.status === 'complete' ? (
                    <Button type='button' onClick={download}>
                      {t('sourceText.download')}
                    </Button>
                  ) : null}
                </div>
              </>
            )}
          </section>
        )}
      </div>
      {!run ? (
        <div ref={composerRef} className='bottom-input-wrapper' {...inputScope}>
          <div className='source-text-local' role='status'>
            {t('sourceText.local')}
          </div>
          <div className='bottom-container' {...inputScope}>
            <div className='top-section' {...inputScope}>
              <div className='left-section' {...inputScope}>
                <Button
                  type='button'
                  variant='ghost'
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                  title={t(d.materialHint)}
                  aria-label={t('sourceText.upload')}
                >
                  ＋<span>{t(d.materialLabel)}</span>
                </Button>
              </div>
              <div className='right-section' {...inputScope}>
                <div className='shurukuang-wrapper' {...textareaScope}>
                  <Textarea
                    id='source-text-requirements'
                    aria-label={t('sourceText.requirements')}
                    className='shurukuang-textarea'
                    placeholder={t(d.placeholder)}
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    {...textareaScope}
                  />
                </div>
              </div>
            </div>
            <div className='source-text-materials'>
              {materials.map((item) => (
                <span key={item.id}>
                  {item.name}
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon-xs'
                    aria-label={`${t('sourceText.remove')} ${item.name}`}
                    onClick={() =>
                      setMaterials((previous) =>
                        previous.filter((value) => value.id !== item.id)
                      )
                    }
                  >
                    ×
                  </Button>
                </span>
              ))}
            </div>
            <div className='bottom-section' {...inputScope}>
              <Button
                type='button'
                variant='ghost'
                onClick={props.onOpenAssets}
              >
                {t('sourceText.assets')}
              </Button>
              <div className='spacer' {...inputScope} />
              <Switch
                label={t('sourceText.automatic')}
                checked={automatic}
                onChange={setAutomatic}
              />
              <span>{t('sourceText.automatic')}</span>
              <Button
                type='button'
                className='send-button'
                disabled={!valid || uploading}
                onClick={submit}
                {...inputScope}
              >
                {t(uploading ? 'sourceText.uploading' : 'sourceText.start')}
              </Button>
            </div>
          </div>
          {error ? (
            <p role='alert' className='source-text-error'>
              {error}
            </p>
          ) : null}
          <input
            ref={fileRef}
            type='file'
            hidden
            multiple
            accept={`${d.caps.maxImages ? 'image/*,' : ''}.txt,.md,.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx`}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])]
              event.target.value = ''
              void upload(files)
            }}
          />
        </div>
      ) : null}
      <Dialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title={t('sourceText.history')}
      >
        {currentRuns.length ? (
          currentRuns.map((item) => (
            <div key={item.id} className='source-text-history-row'>
              <div>
                <strong>{item.input || t(d.title)}</strong>
                <small>
                  {new Date(item.createdAt).toLocaleString(
                    toIntlLocale(language)
                  )}
                </small>
              </div>
              <Button
                type='button'
                onClick={() => {
                  selectRun(item.id)
                  setHistoryOpen(false)
                }}
              >
                {t('sourceText.restore')}
              </Button>
              <Button
                type='button'
                variant='ghost'
                onClick={() => {
                  if (item.id === selectedId) selectRun(null)
                  deleteRun(item.id)
                }}
              >
                {t('sourceText.delete')}
              </Button>
            </div>
          ))
        ) : (
          <p>{t('sourceText.emptyHistory')}</p>
        )}
      </Dialog>
      <Dialog
        open={helpOpen}
        onOpenChange={setHelpOpen}
        title={t('sourceText.help')}
      >
        <p>{t('sourceText.local')}</p>
        {d.help.map((key) => (
          <p key={key}>{t(key)}</p>
        ))}
        <p>
          {t('sourceText.limit', {
            images: d.caps.maxImages,
            documents: d.caps.maxDocuments,
            total: d.caps.maxFiles,
          })}
        </p>
        <p>{t(d.materialHint)}</p>
      </Dialog>
      <Dialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        title={t('sourceText.settings')}
      >
        <p>{t('sourceText.local')}</p>
        <fieldset>
          <legend>{t('sourceText.model')}</legend>
          {MODELS.filter((item) => item.category === 'chat').map((item) => (
            <Button
              type='button'
              variant='ghost'
              key={item.id}
              aria-pressed={modelId === item.id}
              onClick={() => setModelId(item.id)}
            >
              {item.name}
            </Button>
          ))}
        </fieldset>
        <fieldset>
          <legend>{t('sourceText.language')}</legend>
          <Button
            type='button'
            variant='ghost'
            aria-pressed={!outputLanguage}
            onClick={() => setOutputLanguage('')}
          >
            {t('sourceText.followLanguage')}
          </Button>
          {DEMO_LANGUAGES.map((item) => (
            <Button
              type='button'
              variant='ghost'
              key={item.code}
              aria-pressed={outputLanguage === item.code}
              onClick={() => setOutputLanguage(item.code)}
            >
              {item.label}
            </Button>
          ))}
        </fieldset>
        <ChannelPicker
          modelId={modelId}
          trigger={
            <Button type='button' variant='outline'>
              {t('channel.title')}
            </Button>
          }
        />
        <div>
          <Switch
            label={t('settings.webSearch')}
            checked={webSearch}
            onChange={setWebSearch}
          />
          <span>{t('settings.webSearch')}</span>
        </div>
        <div>
          <Switch
            label={t('settings.pageRead')}
            checked={pageRead}
            onChange={setPageRead}
          />
          <span>{t('settings.pageRead')}</span>
        </div>
      </Dialog>
      <Dialog
        open={novelConfirm}
        onOpenChange={setNovelConfirm}
        title={t('agent.wenBenS2.xiaoshuo.qiShiYe.congTouXiTiShi.biaoTi')}
        footer={
          <>
            <Button
              type='button'
              onClick={() => {
                setNovelConfirm(false)
                void startRun()
              }}
            >
              {t(
                'agent.wenBenS2.xiaoshuo.qiShiYe.congTouXiTiShi.jiXuChuangZuo'
              )}
            </Button>
            <Button
              type='button'
              onClick={() => {
                setNovelConfirm(false)
                const next = { ...form, intent: '续写旧稿' }
                const request = replaceIntentPhrase(
                  input,
                  t('agent.wenBenS2.xiaoshuo.canShuQu.yiTu.huaShu.congTou'),
                  t('agent.wenBenS2.xiaoshuo.canShuQu.yiTu.huaShu.xuXie')
                )
                setForm(next)
                setInput(request)
                void startRun(next, request)
              }}
            >
              {t('agent.wenBenS2.xiaoshuo.qiShiYe.congTouXiTiShi.gaiWeiXuXie')}
            </Button>
          </>
        }
      >
        <p>{t('agent.wenBenS2.xiaoshuo.qiShiYe.congTouXiTiShi.neiRong')}</p>
      </Dialog>
    </div>
  )
}
