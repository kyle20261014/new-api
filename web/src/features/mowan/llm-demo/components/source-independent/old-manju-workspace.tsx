import { useEffect, useRef, useState, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog as DialogRoot,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import { MODELS } from '../../data/catalog'
import type {
  IndependentNode,
  SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import { OLD_MANJU_KEYS as K } from '../../i18n/source-old-manju-messages'
import { newId } from '../../lib/format'
import { useDemoStore } from '../../store'
import { useT } from '../common'
import {
  OLD_MANJU_SCOPES as S,
  oldScope,
  oldProjects,
  oldRuns,
  oldShots,
  oldAssetIds,
  oldDuration,
  newOldProject,
  newOldChapter,
  newOldShot,
  oldProjectValid,
  oldChapterValid,
  saveOldRun,
  selectOldRun,
  deleteOldGroup,
  type OldManjuProject,
} from './old-manju-helper'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

import '../../source-old-manju-source.css'
import '../../source-old-manju-local.css'

export interface OldManjuWorkspaceProps extends IndependentFamilyProps {
  onOpenUpload?: () => void
  onOpenAssets?: () => void
  onNewTask?: () => void
  isUploading?: boolean
}
function Icon(props: {
  kind?: 'plus' | 'edit' | 'delete' | 'arrow' | 'asset' | 'engine'
  size?: number
}) {
  const paths = {
    plus: 'M12 5V19M5 12H19',
    edit: 'M11 4H4V20H20V13M18.5 2.5L21.5 5.5L12 15L9 16L10 13L18.5 2.5Z',
    delete:
      'M3 6H21M8 6V4C8 3.5 8.5 3 10 3H14C15.5 3 16 3.5 16 4V6M19 6V20C19 20.5 18.5 21 17 21H7C5.5 21 5 20.5 5 20V6',
    arrow: 'M9 18L15 12L9 6',
    asset:
      'M19 3H5C3.89543 3 3 3.89543 3 5V19C3 20.1046 3.89543 21 5 21H19C20.1046 21 21 20.1046 21 19V5C21 3.89543 20.1046 3 19 3ZM3 15L8 10L13 15M13 13L16 10L21 15',
    engine: 'M12 2L2 7L12 12L22 7L12 2ZM2 17L12 22L22 17M2 12L12 17L22 12',
  }
  return (
    <svg
      aria-hidden='true'
      width={props.size ?? 14}
      height={props.size ?? 14}
      viewBox='0 0 24 24'
      fill='none'
    >
      <path
        d={paths[props.kind ?? 'plus']}
        stroke='currentColor'
        strokeWidth='1.5'
        strokeLinecap='round'
        strokeLinejoin='round'
      />
    </svg>
  )
}
function Popup(props: {
  open: boolean
  onClose: () => void
  title: string
  scope: string
  className: string
  children: ReactNode
  footer?: ReactNode
}) {
  const { t } = useT()
  const s = oldScope(props.scope)
  // The shared business wrapper cannot pass Source scope attributes to its content slot.
  return (
    <DialogRoot
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
    >
      <DialogContent
        className={`old-manju-popup ${props.className}`}
        showCloseButton={false}
        {...s}
      >
        <DialogHeader className='modal-header' {...s}>
          <DialogTitle className='header-title' {...s}>
            <span>{props.title}</span>
          </DialogTitle>
          <DialogClose
            className='close-btn'
            aria-label={t('common.close')}
            {...s}
          >
            ×
          </DialogClose>
        </DialogHeader>
        <div className='modal-content' {...s}>
          {props.children}
        </div>
        {props.footer && (
          <div className='modal-footer' {...s}>
            {props.footer}
          </div>
        )}
      </DialogContent>
    </DialogRoot>
  )
}
function Welcome(props: { onCreate: () => void; onHelp: () => void }) {
  const { t } = useT()
  const s = oldScope(S.welcome)
  const [feature, setFeature] = useState(0)
  const features = [
    K.roleFeature,
    K.sceneFeature,
    K.styleFeature,
    K.plotFeature,
    K.summaryFeature,
    K.shotFeature,
  ]
  const descriptions = [
    K.roleDesc,
    K.sceneDesc,
    K.styleDesc,
    K.plotDesc,
    K.summaryDesc,
    K.shotDesc,
  ]
  const description = t(descriptions[feature])
  const [phase, setPhase] = useState('fly-in')
  const [characters, setCharacters] = useState(0)
  useEffect(() => {
    // Source sequence: 600ms entrance, 40ms per character, 1000ms hold, 600ms exit.
    setPhase('fly-in')
    setCharacters(0)
    let typing: number | undefined
    let hold: number | undefined
    let exit: number | undefined
    const entrance = window.setTimeout(() => {
      setPhase('showing')
      let count = 0
      typing = window.setInterval(() => {
        if (count < description.length) {
          count += 1
          setCharacters(count)
          return
        }
        window.clearInterval(typing)
        hold = window.setTimeout(() => {
          setPhase('fly-out')
          exit = window.setTimeout(
            () => setFeature((value) => (value + 1) % 6),
            600
          )
        }, 1000)
      }, 40)
    }, 600)
    return () => {
      window.clearTimeout(entrance)
      window.clearInterval(typing)
      window.clearTimeout(hold)
      window.clearTimeout(exit)
    }
  }, [feature, description])
  return (
    <div className='chushi-container' {...s}>
      <div className='bg-effects' {...s}>
        {[
          'gradient-flow',
          'gradient-orb orb-1',
          'gradient-orb orb-2',
          'gradient-orb orb-3',
          'gradient-orb orb-4',
          'grid-lines',
          'scan-line',
        ].map((name) => (
          <div key={name} className={name} {...s} />
        ))}
        <svg
          className='connection-lines'
          viewBox='0 0 100 100'
          preserveAspectRatio='none'
          aria-hidden='true'
          {...s}
        >
          <path className='conn-line' d='M10,90 Q30,50 50,60 T90,20' {...s} />
          <path
            className='conn-line delay-1'
            d='M0,50 Q25,30 50,40 T100,10'
            {...s}
          />
          <path
            className='conn-line delay-2'
            d='M20,100 Q40,70 60,75 T100,40'
            {...s}
          />
        </svg>
      </div>
      <Button className='tutorial-float-btn' onClick={props.onHelp} {...s}>
        <span className='tutorial-pulse' {...s} />
        <span className='tutorial-icon' {...s}>
          ▷
        </span>
        <span className='tutorial-text' {...s}>
          {t(K.tutorial)}
        </span>
      </Button>
      <div className='content-wrapper' {...s}>
        <div className='hero-section' {...s}>
          <div className='logo-container' {...s}>
            <div className='logo-rings' {...s}>
              <div className='ring ring-1' {...s} />
              <div className='ring ring-2' {...s} />
            </div>
            <div className='logo-core' {...s}>
              <svg viewBox='0 0 48 48' fill='none' aria-hidden='true' {...s}>
                <path
                  d='M24 4L6 14V34L24 44L42 34V14L24 4Z'
                  stroke='url(#oldManjuLogoGrad)'
                  strokeWidth='2'
                />
                <path
                  d='M24 4V44M6 14L42 34M42 14L6 34'
                  stroke='url(#oldManjuLogoGrad)'
                  strokeWidth='1.5'
                  opacity='.5'
                />
                <circle
                  cx='24'
                  cy='24'
                  r='6'
                  fill='url(#oldManjuLogoGrad)'
                  opacity='.3'
                />
                <circle cx='24' cy='24' r='3' fill='url(#oldManjuLogoGrad)' />
                <defs>
                  <linearGradient
                    id='oldManjuLogoGrad'
                    x1='0%'
                    y1='0%'
                    x2='100%'
                    y2='100%'
                  >
                    <stop offset='0%' stopColor='#00CAE0' />
                    <stop offset='100%' stopColor='#00E5A0' />
                  </linearGradient>
                </defs>
              </svg>
            </div>
          </div>
          <div className='title-area' {...s}>
            <div className='title-badge' {...s}>
              <span className='badge-dot' {...s} />
              <span>{t(K.aiDriven)}</span>
            </div>
            <h1 className='hero-title' {...s}>
              {t(K.heroTitle)}
            </h1>
            <p className='hero-desc' {...s}>
              {t(K.heroDesc)}
            </p>
          </div>
          <Button className='cta-btn' onClick={props.onCreate} {...s}>
            <span className='cta-bg' {...s} />
            <span className='cta-content' {...s}>
              <Icon size={18} />
              <span>{t(K.start)}</span>
            </span>
            <span className='cta-shine' {...s} />
          </Button>
        </div>
        <div className='features-section' {...s}>
          <div className='showcase-area' {...s}>
            <div className={`showcase-card color-${feature} ${phase}`} {...s}>
              <div className={`card-glow glow-${feature}`} {...s} />
              <div className={`card-border border-${feature}`} {...s} />
              <div className='showcase-inner' {...s}>
                <div className='feature-icon-area' {...s}>
                  <div className={`icon-bg bg-${feature}`} {...s} />
                  <div className={`feature-icon icon-${feature}`} {...s}>
                    <FeatureIcon index={feature} />
                  </div>
                </div>
                <div className='feature-info' {...s}>
                  <h3 {...s}>{t(features[feature])}</h3>
                  <p className='feature-desc' {...s}>
                    <span className='typing-desc' {...s}>
                      {description.slice(0, characters)}
                    </span>
                  </p>
                </div>
              </div>
              <div className={`feature-number num-${feature}`} {...s}>
                {String(feature + 1).padStart(2, '0')}
              </div>
            </div>
          </div>
          <div className='features-grid' {...s}>
            {features.map((key, index) => (
              <div
                key={key}
                className={`feature-card color-${index} ${feature === index ? 'hidden-card' : ''}`}
                {...s}
              >
                <div className={`card-border border-${index}`} {...s} />
                <div className='mini-icon-area' {...s}>
                  <div className={`icon-bg bg-${index}`} {...s} />
                  <div className={`feature-icon icon-${index}`} {...s}>
                    <FeatureIcon index={index} />
                  </div>
                </div>
                <span className='card-title' {...s}>
                  {t(key)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      {['top-right', 'bottom-left', 'bottom-right'].map((corner, index) => (
        <div className={`corner-decor ${corner}`} key={corner} {...s}>
          <svg viewBox='0 0 100 100' aria-hidden='true' {...s}>
            <path
              d={
                [
                  'M70 0 L100 0 L100 30',
                  'M0 70 L0 100 L30 100',
                  'M100 70 L100 100 L70 100',
                ][index]
              }
              stroke='currentColor'
              fill='none'
              strokeWidth='1'
            />
          </svg>
        </div>
      ))}
    </div>
  )
}
function FeatureIcon(props: { index: number }) {
  const paths = [
    'M6 21V19C6 16.79 7.79 15 10 15H14C16.21 15 18 16.79 18 19V21M16 3.13C17.8 3.57 19.1 5.13 19.1 7C19.1 8.87 17.8 10.43 16 10.87',
    'M21 15L16 10L11 15M14 18L10 14L3 21',
    'M12 1V3M12 21V23M4.22 4.22L5.64 5.64M18.36 18.36L19.78 19.78M1 12H3M21 12H23M4.22 19.78L5.64 18.36M18.36 5.64L19.78 4.22',
    'M14 2H6C4.89 2 4 2.89 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2ZM14 2V8H20M8 13H16M8 17H13',
    'M21 8V16C21 18.76 18.76 21 16 21H8C5.24 21 3 18.76 3 16V8C3 5.24 5.24 3 8 3H16C18.76 3 21 5.24 21 8ZM7 14L10 11L13 14L17 10',
    '',
  ]
  return (
    <svg viewBox='0 0 24 24' fill='none' aria-hidden='true'>
      <path
        d={paths[props.index]}
        stroke='currentColor'
        strokeWidth='1.5'
        strokeLinecap='round'
        strokeLinejoin='round'
      />
      {props.index === 0 && (
        <circle cx='12' cy='8' r='4' stroke='currentColor' strokeWidth='1.5' />
      )}
      {props.index === 1 && (
        <>
          <rect
            x='3'
            y='3'
            width='18'
            height='18'
            rx='2'
            stroke='currentColor'
            strokeWidth='1.5'
          />
          <circle cx='8.5' cy='8.5' r='1.5' fill='currentColor' />
        </>
      )}
      {props.index === 2 && (
        <circle cx='12' cy='12' r='3' stroke='currentColor' strokeWidth='1.5' />
      )}
      {props.index === 4 && (
        <circle cx='17' cy='10' r='1.5' fill='currentColor' />
      )}
      {props.index === 5 && (
        <>
          {[
            [3, 3, 7, 7],
            [14, 3, 7, 4],
            [14, 10, 7, 11],
            [3, 13, 7, 8],
          ].map(([x, y, width, height]) => (
            <rect
              key={`${x}-${y}`}
              x={x}
              y={y}
              width={width}
              height={height}
              rx='1'
              stroke='currentColor'
              strokeWidth='1.5'
            />
          ))}
        </>
      )}
    </svg>
  )
}

export function OldManjuWorkspace(props: OldManjuWorkspaceProps) {
  const { t, n } = useT()
  const runs = useDemoStore((store) => store.agentRuns)
  const activeId = useDemoStore((store) => store.activeAgentRunId)
  const assets = useDemoStore((store) => store.assets)
  const projects = oldProjects(props.id, runs)
  const [expanded, setExpanded] = useState('')
  const [projectForm, setProjectForm] =
    useState<SourceIndependentSnapshot | null>(null)
  const [chapterForm, setChapterForm] = useState<{
    project: OldManjuProject
    previous?: SourceIndependentSnapshot
    number: number
    title: string
  } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{
    projectId: string
    chapterId?: string
    shotId?: string
  } | null>(null)
  const [detail, setDetail] = useState<string | null>(null)
  const [shotDraft, setShotDraft] = useState<IndependentNode | null>(null)
  const [prompt, setPrompt] = useState('')
  const [narration, setNarration] = useState('')
  const [message, setMessage] = useState('')
  const [help, setHelp] = useState(false)
  const [history, setHistory] = useState(false)
  const [resource, setResource] = useState<
    'assets' | 'style' | 'engine' | null
  >(null)
  const [error, setError] = useState(false)
  const projectId = String(props.state.form.projectId ?? '')
  const chapterId = String(props.state.form.chapterId ?? '')
  const selectedProject = projects.find((item) => item.id === projectId)
  const shots = oldShots(props.state)
  const currentShot = shots.find((item) => item.id === detail)
  const busy = props.runStatus === 'pending'
  const mode = props.id === 'manju-jieshuo'
  const directory = oldScope(S.directory),
    root = oldScope(S.root),
    workspace = oldScope(S.workspace),
    chat = oldScope(S.chat),
    input = oldScope(S.input),
    shotScope = oldScope(S.shots),
    audio = oldScope(S.audio)
  const previous = useRef(activeId)
  useEffect(() => {
    if (previous.current !== activeId) {
      setDetail(null)
      setShotDraft(null)
      setProjectForm(null)
      setChapterForm(null)
      setMessage('')
      setError(false)
      previous.current = activeId
    }
    if (projectId) setExpanded(projectId)
  }, [activeId, projectId])
  const openProject = (project?: OldManjuProject) => {
    setProjectForm(
      structuredClone(project?.snapshot ?? newOldProject(props.id))
    )
    setError(false)
  }
  const editProjectField = (key: string, value: string | number | boolean) =>
    setProjectForm((current) =>
      current ? { ...current, form: { ...current.form, [key]: value } } : null
    )
  const openChapter = (
    project: OldManjuProject,
    chapter?: SourceIndependentSnapshot
  ) => {
    setChapterForm({
      project,
      previous: chapter,
      number: chapter
        ? Number(chapter.form.chapter)
        : Math.max(
            0,
            ...project.chapters.map(
              (item) => Number(item.independent.form.chapter) || 0
            )
          ) + 1,
      title: String(chapter?.form.title ?? ''),
    })
    setError(false)
  }
  const saveProject = () => {
    if (!projectForm || !oldProjectValid(projectForm.form)) {
      setError(true)
      return
    }
    const selectedCover = props.materials.find(
      (item) =>
        item.kind === 'image' &&
        item.assetId === projectForm.form.oldManjuCoverAssetId
    )
    const saved = saveOldRun(props.id, {
      ...projectForm,
      materials:
        selectedCover &&
        !projectForm.materials.some(
          (item) => item.assetId === selectedCover.assetId
        )
          ? [...projectForm.materials, selectedCover]
          : projectForm.materials,
      form: {
        ...projectForm.form,
        chapterId: '',
        title: '',
        project: String(projectForm.form.project).trim(),
      },
      nodes: [],
      edges: [],
      outputs: [],
    })
    if (saved) setProjectForm(null)
  }
  const saveChapter = () => {
    if (
      !chapterForm ||
      !oldChapterValid(chapterForm.number, chapterForm.title)
    ) {
      setError(true)
      return
    }
    const snapshot =
      chapterForm.previous ??
      newOldChapter(chapterForm.project, chapterForm.number, chapterForm.title)
    const saved = saveOldRun(props.id, {
      ...snapshot,
      form: {
        ...snapshot.form,
        chapter: chapterForm.number,
        title: chapterForm.title.trim(),
      },
    })
    if (saved) setChapterForm(null)
  }
  const patchShot = (id: string, change: Partial<IndependentNode>) => {
    if (busy) return
    props.patch({
      nodes: props.state.nodes.map((node) =>
        node.id === id ? { ...node, ...change, id: node.id } : node
      ),
    })
  }
  const openDetail = (node: IndependentNode) => {
    setDetail(node.id)
    setPrompt(node.params?.visual ?? node.text)
    setNarration(node.params?.narration ?? '')
  }
  const generate = (
    kind: 'video' | 'audio',
    node?: IndependentNode,
    all = false
  ) => {
    if (busy || props.isUploading) return
    props.field('oldManjuGenerateAll', all)
    props.field('activeStage', node?.id ?? '')
    props.field(
      'prompt',
      node?.params?.visual ??
        node?.text ??
        String(props.state.form.prompt ?? '')
    )
    if (node && oldDuration(node) !== undefined) {
      props.field('duration', oldDuration(node) ?? 8)
    }
    if (kind === 'audio') {
      props.field(
        'voice',
        String(props.state.form.oldManjuVoice ?? 'local-sample')
      )
      props.field(
        'prompt',
        shots
          .map((shot) => shot.params?.narration ?? '')
          .filter(Boolean)
          .join('\n')
      )
    }
    props.onRequestGenerate(kind)
  }
  const send = () => {
    if (busy || !message.trim()) return
    const node: IndependentNode = {
      id: newId('message'),
      kind: 'text',
      stage: 'old-manju-message',
      text: message.trim(),
      x: 0,
      y: 0,
      params: { role: 'user' },
    }
    props.patch({ nodes: [...props.state.nodes, node] })
    props.field('prompt', node.text)
    props.field('activeStage', node.id)
    props.field('oldManjuGenerateAll', false)
    props.onRequestGenerate()
    setMessage('')
  }
  const saveShot = () => {
    if (!shotDraft?.text.trim() || busy) return
    props.patch({
      nodes: [
        ...props.state.nodes,
        {
          ...shotDraft,
          text: shotDraft.text.trim(),
          params: { ...shotDraft.params, visual: shotDraft.text.trim() },
        },
      ],
    })
    setShotDraft(null)
  }
  const remove = () => {
    if (!deleteTarget) return
    if (deleteTarget.shotId) {
      if (busy) return
      const id = deleteTarget.shotId
      props.patch({
        nodes: props.state.nodes.filter((node) => node.id !== id),
        edges: props.state.edges.filter(
          (edge) => edge.from !== id && edge.to !== id
        ),
        outputs: props.state.outputs.filter((output) => output.nodeId !== id),
      })
      setDetail(null)
    } else {
      deleteOldGroup(props.id, deleteTarget.projectId, deleteTarget.chapterId)
    }
    setDeleteTarget(null)
  }
  const rebuild = () => {
    if (busy) return
    const node = newOldShot(t(K.localShot), mode ? t(K.localNarration) : '')
    const removed = new Set(shots.map((shot) => shot.id))
    props.patch({
      nodes: [
        ...props.state.nodes.filter((item) => !removed.has(item.id)),
        node,
      ],
      outputs: props.state.outputs.filter(
        (output) => !output.nodeId || !removed.has(output.nodeId)
      ),
    })
    setResource(null)
  }
  const outputVideos = props.state.outputs.filter(
    (output) => output.kind === 'video' && output.url
  )
  const upload = () => props.onOpenUpload?.()
  const coverId = String(projectForm?.form.oldManjuCoverAssetId ?? '')
  const cover = assets.find(
    (item) => item.id === coverId && item.kind === 'image'
  )
  const metadataName = String(
    selectedProject?.snapshot.form.project ?? props.state.form.project ?? ''
  )
  return (
    <div
      className='source-agent-host manju-container old-manju-local'
      {...root}
    >
      <aside className='left-panel' {...root}>
        <div className='xiangmu-container' {...directory}>
          <div className='header' {...directory}>
            <Button
              className='new-btn'
              onClick={() => openProject()}
              {...directory}
            >
              <Icon />
              <span>{t(K.newProject)}</span>
            </Button>
          </div>
          <div className='list-wrapper' {...directory}>
            {!projects.length && (
              <div className='empty-state' {...directory}>
                <div className='empty-icon' {...directory}>
                  <Icon kind='asset' size={48} />
                </div>
                <span className='empty-text' {...directory}>
                  {t(K.emptyProject)}
                </span>
              </div>
            )}
            {projects.map((project) => {
              const f = project.snapshot.form
              const image = assets.find(
                (item) =>
                  item.id === f.oldManjuCoverAssetId && item.kind === 'image'
              )
              return (
                <div
                  className={`project-card ${expanded === project.id ? 'expanded' : ''}`}
                  key={project.id}
                  {...directory}
                >
                  <div className='card-header' {...directory}>
                    <Button
                      variant='ghost'
                      className='old-manju-project-toggle'
                      aria-expanded={expanded === project.id}
                      onClick={() => {
                        setExpanded((value) =>
                          value === project.id ? '' : project.id
                        )
                        if (project.id !== projectId) {
                          selectOldRun(props.id, project.runId)
                        }
                      }}
                      {...directory}
                    >
                      <span
                        className={`expand-arrow ${expanded === project.id ? 'rotated' : ''}`}
                        {...directory}
                      >
                        <Icon kind='arrow' size={12} />
                      </span>
                      <span className='card-cover' {...directory}>
                        {image ? (
                          <img src={image.url} alt='' />
                        ) : (
                          <span
                            className='cover-placeholder-char'
                            {...directory}
                          >
                            {String(f.project).charAt(0)}
                          </span>
                        )}
                      </span>
                      <span className='card-info' {...directory}>
                        <span className='card-title' {...directory}>
                          {String(f.project || t(K.untitled))}
                        </span>
                        <span className='card-meta' {...directory}>
                          <span
                            className={`chapter-count ${!project.chapters.length ? 'zero' : ''}`}
                            {...directory}
                          >
                            {t(K.chapterCount, {
                              count: project.chapters.length,
                            })}
                          </span>
                        </span>
                      </span>
                    </Button>
                    <div className='card-actions' {...directory}>
                      <Button
                        variant='ghost'
                        className='action-btn'
                        aria-label={t(K.edit)}
                        onClick={() => openProject(project)}
                        {...directory}
                      >
                        <Icon kind='edit' />
                      </Button>
                      <Button
                        variant='ghost'
                        className='action-btn delete'
                        aria-label={t(K.delete)}
                        onClick={() =>
                          setDeleteTarget({ projectId: project.id })
                        }
                        {...directory}
                      >
                        <Icon kind='delete' />
                      </Button>
                    </div>
                  </div>
                  {expanded === project.id && (
                    <div className='expanded-content' {...directory}>
                      {!!f.projectDescription && (
                        <div className='card-desc' {...directory}>
                          {String(f.projectDescription)}
                        </div>
                      )}
                      <div className='resource-grid two-col' {...directory}>
                        <Button
                          variant='ghost'
                          className='resource-card asset'
                          onClick={() => {
                            selectOldRun(props.id, project.runId)
                            setResource('assets')
                          }}
                          {...directory}
                        >
                          <span className='resource-icon' {...directory}>
                            <Icon kind='asset' size={18} />
                          </span>
                          <span className='resource-label' {...directory}>
                            {t(K.assets)}
                          </span>
                          <span className='resource-value asset' {...directory}>
                            {t(K.assetCount, {
                              count: project.snapshot.materials.length,
                            })}
                          </span>
                        </Button>
                        <Button
                          variant='ghost'
                          className='resource-card style'
                          onClick={() => openProject(project)}
                          {...directory}
                        >
                          <span className='resource-icon' {...directory}>
                            ☆
                          </span>
                          <span className='resource-label' {...directory}>
                            {t(K.style)}
                          </span>
                          <span className='resource-value style' {...directory}>
                            {f.style ? t(K.localStyle) : t(K.notSet)}
                          </span>
                        </Button>
                      </div>
                      <div className='chapters-section' {...directory}>
                        <div className='chapters-header' {...directory}>
                          <span>{t(K.chapters)}</span>
                          <Button
                            variant='ghost'
                            className='add-chapter-btn'
                            aria-label={t(K.newChapter)}
                            onClick={() => openChapter(project)}
                            {...directory}
                          >
                            <Icon size={12} />
                          </Button>
                        </div>
                        <div className='chapters-list' {...directory}>
                          {!project.chapters.length && (
                            <div className='no-chapters-guide' {...directory}>
                              <div className='guide-content' {...directory}>
                                <span className='guide-text' {...directory}>
                                  {t(K.firstChapter)}
                                </span>
                                <div className='guide-arrow' {...directory}>
                                  <svg
                                    className='arrow-svg'
                                    viewBox='0 0 50 36'
                                    fill='none'
                                    aria-hidden='true'
                                    {...directory}
                                  >
                                    <path
                                      className='arrow-path'
                                      d='M2 28 Q 20 28, 35 20 Q 42 16, 42 8'
                                      stroke='currentColor'
                                      strokeWidth='2.5'
                                      {...directory}
                                    />
                                    <path
                                      className='arrow-head'
                                      d='M36 12 L42 4 L48 12'
                                      stroke='currentColor'
                                      strokeWidth='2.5'
                                      {...directory}
                                    />
                                  </svg>
                                </div>
                              </div>
                            </div>
                          )}
                          {project.chapters.map((chapter) => (
                            <div
                              key={String(chapter.independent.form.chapterId)}
                              className={`chapter-item ${chapter.independent.form.chapterId === chapterId ? 'active' : ''}`}
                              {...directory}
                            >
                              <Button
                                variant='ghost'
                                className='chapter-content'
                                aria-pressed={
                                  chapter.independent.form.chapterId ===
                                  chapterId
                                }
                                onClick={() =>
                                  selectOldRun(props.id, chapter.id)
                                }
                                {...directory}
                              >
                                <span className='chapter-number' {...directory}>
                                  {t(K.chapterLabel, {
                                    number: Number(
                                      chapter.independent.form.chapter
                                    ),
                                  })}
                                </span>
                                <span className='chapter-title' {...directory}>
                                  {String(chapter.independent.form.title)}
                                </span>
                              </Button>
                              <div className='chapter-actions' {...directory}>
                                <Button
                                  variant='ghost'
                                  className='chapter-edit'
                                  aria-label={t(K.edit)}
                                  onClick={() =>
                                    openChapter(project, chapter.independent)
                                  }
                                  {...directory}
                                >
                                  <Icon kind='edit' size={12} />
                                </Button>
                                <Button
                                  variant='ghost'
                                  className='chapter-delete'
                                  aria-label={t(K.delete)}
                                  onClick={() =>
                                    setDeleteTarget({
                                      projectId: project.id,
                                      chapterId: String(
                                        chapter.independent.form.chapterId
                                      ),
                                    })
                                  }
                                  {...directory}
                                >
                                  ×
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <div className='footer-section' {...directory}>
            <Button
              className='engine-btn'
              onClick={() => setResource('engine')}
              {...directory}
            >
              <span className='engine-bg-glow' {...directory} />
              <span className='engine-shine' {...directory} />
              <span className='engine-border' {...directory} />
              <span className='engine-content' {...directory}>
                <span className='engine-text' {...directory}>
                  <span className='engine-icon' {...directory}>
                    <Icon kind='engine' size={18} />
                  </span>
                  <span className='engine-label' {...directory}>
                    {t(K.engine)}
                  </span>
                </span>
                <span className='engine-arrow' {...directory}>
                  <Icon kind='arrow' />
                </span>
              </span>
              <span className='engine-particles' {...directory}>
                <span />
                <span />
                <span />
              </span>
            </Button>
          </div>
        </div>
      </aside>
      <main className='main-content' {...root}>
        {!chapterId ? (
          <Welcome
            onCreate={() => openProject()}
            onHelp={() => setHelp(true)}
          />
        ) : (
          <div className='workspace' {...root}>
            <div className='workspace-header' {...root}>
              <div className='breadcrumb' {...root}>
                <span className='project-name' {...root}>
                  {metadataName}
                </span>
                <Icon kind='arrow' />
                <span className='chapter-name' {...root}>
                  {String(props.state.form.title)}
                </span>
                <div className='old-manju-header-actions'>
                  <Button variant='ghost' onClick={() => setHistory(true)}>
                    {t(K.history)}
                  </Button>
                  <Button
                    variant='ghost'
                    onClick={() =>
                      props.onNewTask
                        ? props.onNewTask()
                        : useDemoStore.setState({ activeAgentRunId: null })
                    }
                  >
                    {t(K.newTask)}
                  </Button>
                  <Button variant='ghost' onClick={() => setHelp(true)}>
                    {t(K.help)}
                  </Button>
                </div>
              </div>
            </div>
            <div className='workspace-body' {...root}>
              <div className='gongzuoliu-container' {...workspace}>
                <div className='main-layout' {...workspace}>
                  <section className='left-panel' {...workspace}>
                    <div className='panel-content' {...workspace}>
                      <div className='zuo-container' {...chat}>
                        <div className='chat-area' {...chat}>
                          {!props.state.nodes.some(
                            (node) => node.stage === 'old-manju-message'
                          ) ? (
                            <div className='empty-state' {...chat}>
                              <div className='empty-icon' {...chat}>
                                <Icon kind='engine' size={56} />
                              </div>
                              <div className='empty-title' {...chat}>
                                {t(K.chatTitle)}
                              </div>
                              <div className='empty-desc' {...chat}>
                                {t(K.chatDesc)}
                              </div>
                              <div className='input-types' {...chat}>
                                {[
                                  [K.vague, K.derive],
                                  [K.novel, K.disassemble],
                                  [K.script, K.matchAssets],
                                ].map(([a, b]) => (
                                  <div className='type-item' key={a} {...chat}>
                                    <span className='type-tag' {...chat}>
                                      {t(a)}
                                    </span>
                                    <span className='type-arrow' {...chat}>
                                      →
                                    </span>
                                    <span className='type-result' {...chat}>
                                      {t(b)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                              <p className='tip-box' {...chat}>
                                {t(K.localBoundary)}
                              </p>
                            </div>
                          ) : (
                            <div className='conversation-list' {...chat}>
                              {props.state.nodes
                                .filter(
                                  (node) => node.stage === 'old-manju-message'
                                )
                                .map((node) => (
                                  <article
                                    key={node.id}
                                    className='old-manju-conversation'
                                  >
                                    <p>{node.text}</p>
                                    <p className='old-manju-sample-reply'>
                                      {t(K.sampleReply)}
                                    </p>
                                    {props.state.outputs
                                      .filter(
                                        (output) =>
                                          output.nodeId === node.id &&
                                          output.kind === 'text'
                                      )
                                      .map((output) => (
                                        <p key={output.id}>{output.text}</p>
                                      ))}
                                  </article>
                                ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className='input-wrapper' {...workspace}>
                      <div className='bottom-container' {...input}>
                        <div className='top-section' {...input}>
                          <div className='input-section' {...input}>
                            <Textarea
                              aria-label={t(K.inputPlaceholder)}
                              placeholder={t(K.inputPlaceholder)}
                              value={message}
                              disabled={busy}
                              onChange={(event) =>
                                setMessage(event.target.value)
                              }
                              {...input}
                            />
                          </div>
                        </div>
                        <div className='bottom-section' {...input}>
                          <Button
                            className='send-button'
                            aria-label={t(K.send)}
                            disabled={busy || !message.trim()}
                            onClick={send}
                            {...input}
                          >
                            {busy ? (
                              <span className='send-spinner' {...input} />
                            ) : (
                              <span className='send-icon' {...input}>
                                ➤
                              </span>
                            )}
                          </Button>
                        </div>
                      </div>
                    </div>
                  </section>
                  <section className='right-panel' {...workspace}>
                    <div
                      className='panel-content old-manju-results'
                      {...workspace}
                    >
                      <div className='you-container' data-v-ad8eba8b=''>
                        <div className='asset-panel' {...oldScope('06fcc2d4')}>
                          <div
                            className='asset-block'
                            {...oldScope('06fcc2d4')}
                          >
                            <div
                              className='block-header'
                              {...oldScope('06fcc2d4')}
                            >
                              <div
                                className='block-title'
                                {...oldScope('06fcc2d4')}
                              >
                                <Icon kind='asset' size={16} />
                                <span>{t(K.assets)}</span>
                                <span
                                  className='block-count'
                                  {...oldScope('06fcc2d4')}
                                >
                                  {n(props.materials.length)}
                                </span>
                              </div>
                              <div
                                className='header-actions'
                                {...oldScope('06fcc2d4')}
                              >
                                <Button
                                  className='manage-btn library'
                                  onClick={() => setResource('assets')}
                                  {...oldScope('06fcc2d4')}
                                >
                                  {t(K.material)}
                                </Button>
                                <Button
                                  className='manage-btn'
                                  disabled={busy || props.isUploading}
                                  onClick={upload}
                                  {...oldScope('06fcc2d4')}
                                >
                                  {t(K.upload)}
                                </Button>
                              </div>
                            </div>
                            <div
                              className='asset-section'
                              {...oldScope('06fcc2d4')}
                            >
                              <div
                                className='asset-grid'
                                {...oldScope('06fcc2d4')}
                              >
                                {props.materials.map((material) => (
                                  <article
                                    className='asset-item is-completed'
                                    key={material.id}
                                    {...oldScope('06fcc2d4')}
                                  >
                                    <div
                                      className='item-preview'
                                      {...oldScope('06fcc2d4')}
                                    >
                                      {material.kind === 'image' && (
                                        <img
                                          src={material.url}
                                          alt={material.name}
                                          {...oldScope('06fcc2d4')}
                                        />
                                      )}{' '}
                                      {material.kind === 'video' && (
                                        <video
                                          controls
                                          src={material.url}
                                          aria-label={material.name}
                                        />
                                      )}{' '}
                                      {material.kind === 'audio' && (
                                        <audio
                                          controls
                                          src={material.url}
                                          aria-label={material.name}
                                        />
                                      )}
                                    </div>
                                    <div
                                      className='item-info'
                                      {...oldScope('06fcc2d4')}
                                    >
                                      <span
                                        className='item-name'
                                        {...oldScope('06fcc2d4')}
                                      >
                                        {material.name}
                                      </span>
                                      <a href={material.url} download>
                                        {t(K.download)}
                                      </a>
                                    </div>
                                  </article>
                                ))}
                              </div>
                              {!props.materials.length && (
                                <p
                                  className='empty-tip'
                                  {...oldScope('06fcc2d4')}
                                >
                                  {t(K.localBoundary)}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className='fenjing-panel' {...shotScope}>
                          <div className='fenjing-header' {...shotScope}>
                            <div className='fenjing-title-row' {...shotScope}>
                              <div className='fenjing-left' {...shotScope}>
                                <div className='fenjing-title' {...shotScope}>
                                  <Icon kind='asset' size={16} />
                                  <span>
                                    {t(K.shots, { count: shots.length })}
                                  </span>
                                </div>
                                <Button
                                  className='rebuild-btn'
                                  disabled={busy}
                                  onClick={() => setResource('style')}
                                  {...shotScope}
                                >
                                  {t(K.rebuild)}
                                </Button>
                                <Button
                                  className='expand-btn'
                                  disabled={busy}
                                  onClick={() => setShotDraft(newOldShot(''))}
                                  {...shotScope}
                                >
                                  {t(K.expand)}
                                </Button>
                              </div>
                              <div className='header-actions' {...shotScope}>
                                <Button
                                  disabled={
                                    busy ||
                                    !shots.length ||
                                    shots.some((shot) => !shot.text.trim())
                                  }
                                  className='generate-all-btn'
                                  onClick={() =>
                                    generate('video', undefined, true)
                                  }
                                  {...shotScope}
                                >
                                  {busy ? t(K.pending) : t(K.generateAll)}
                                </Button>
                                <Button
                                  variant='ghost'
                                  className='clear-failed-btn'
                                  onClick={() =>
                                    props.patch({
                                      outputs: props.state.outputs.filter(
                                        (output) =>
                                          output.kind === 'text' || !!output.url
                                      ),
                                    })
                                  }
                                  disabled={busy}
                                  {...shotScope}
                                >
                                  {t(K.clearFailed)}
                                </Button>
                                <Button
                                  variant='ghost'
                                  className='download-all-btn'
                                  onClick={() => setResource('assets')}
                                  {...shotScope}
                                >
                                  {t(K.download)}
                                </Button>
                              </div>
                            </div>
                          </div>
                          <div className='fenjing-grid' {...shotScope}>
                            {shots.map((shot, index) => {
                              const videos = props.state.outputs.filter(
                                (output) =>
                                  output.nodeId === shot.id &&
                                  output.kind === 'video' &&
                                  output.url
                              )
                              const references = oldAssetIds(shot)
                              const duration = oldDuration(shot)
                              return (
                                <article
                                  key={shot.id}
                                  className='fenjing-card'
                                  {...shotScope}
                                >
                                  <div className='card-header' {...shotScope}>
                                    <span
                                      className='card-number'
                                      {...shotScope}
                                    >
                                      {n(index + 1)}
                                    </span>
                                    <div className='card-info' {...shotScope}>
                                      <span
                                        className='card-duration'
                                        {...shotScope}
                                      >
                                        {duration === undefined
                                          ? t(K.unknownDuration)
                                          : t(K.seconds, { count: duration })}
                                      </span>
                                    </div>
                                    <div
                                      className='card-actions'
                                      {...shotScope}
                                    >
                                      <Button
                                        variant='ghost'
                                        className='generate-btn'
                                        disabled={busy || !shot.text.trim()}
                                        aria-label={`${t(K.generate)} ${n(index + 1)}`}
                                        onClick={() => generate('video', shot)}
                                        {...shotScope}
                                      >
                                        ▷
                                      </Button>
                                      <Button
                                        variant='ghost'
                                        className='delete-btn'
                                        disabled={busy}
                                        aria-label={`${t(K.delete)} ${n(index + 1)}`}
                                        onClick={() =>
                                          setDeleteTarget({
                                            projectId,
                                            chapterId,
                                            shotId: shot.id,
                                          })
                                        }
                                        {...shotScope}
                                      >
                                        ×
                                      </Button>
                                    </div>
                                  </div>
                                  <Button
                                    variant='ghost'
                                    className='card-prompt old-manju-shot-open'
                                    aria-label={`${t(mode ? K.visual : K.prompt)} ${n(index + 1)}`}
                                    onClick={() => openDetail(shot)}
                                    {...shotScope}
                                  >
                                    {mode && (
                                      <span
                                        className='prompt-label'
                                        {...shotScope}
                                      >
                                        {t(K.visual)}
                                      </span>
                                    )}
                                    {shot.params?.visual ?? shot.text}
                                  </Button>
                                  {mode && !!shot.params?.narration && (
                                    <div
                                      className='card-narration'
                                      {...shotScope}
                                    >
                                      <span
                                        className='narration-text'
                                        {...shotScope}
                                      >
                                        {shot.params.narration}
                                      </span>
                                    </div>
                                  )}
                                  {references.length > 0 && (
                                    <div className='card-tags' {...shotScope}>
                                      {references.slice(0, 6).map((id) => (
                                        <span
                                          className='asset-tag'
                                          key={id}
                                          {...shotScope}
                                        >
                                          {props.materials.find(
                                            (item) =>
                                              item.assetId === id ||
                                              item.id === id
                                          )?.name ?? `#${id}`}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  <div
                                    className='card-video-stats'
                                    {...shotScope}
                                  >
                                    <span
                                      className={`video-stat ${!videos.length ? 'empty' : ''}`}
                                      {...shotScope}
                                    >
                                      {videos.length
                                        ? t(K.videos, { count: videos.length })
                                        : t(K.waiting)}
                                    </span>
                                    <Button
                                      variant='ghost'
                                      onClick={() => openDetail(shot)}
                                      {...shotScope}
                                    >
                                      {t(K.choose)}
                                    </Button>
                                  </div>
                                </article>
                              )
                            })}
                            <Button
                              variant='ghost'
                              className='fenjing-card add-card'
                              disabled={busy}
                              onClick={() => setShotDraft(newOldShot(''))}
                              {...shotScope}
                            >
                              <span className='add-card-content' {...shotScope}>
                                <Icon size={24} />
                                <span className='add-text' {...shotScope}>
                                  {t(K.addShot)}
                                </span>
                              </span>
                            </Button>
                          </div>
                        </div>
                        {mode && shots.length > 0 && (
                          <section className='yinpin-mianban' {...audio}>
                            <div className='yinpin-header' {...audio}>
                              <div className='header-left' {...audio}>
                                <span className='header-title' {...audio}>
                                  {t(K.chapterAudio)}
                                </span>
                              </div>
                              <div className='header-right' {...audio}>
                                <Button
                                  variant='ghost'
                                  disabled={busy}
                                  aria-pressed={
                                    props.state.form.oldManjuVoice ===
                                    'local-sample'
                                  }
                                  onClick={() =>
                                    props.field('oldManjuVoice', 'local-sample')
                                  }
                                  {...audio}
                                >
                                  {t(K.sampleVoice)}
                                </Button>
                                <Button
                                  disabled={
                                    busy ||
                                    !shots.some((shot) =>
                                      shot.params?.narration?.trim()
                                    )
                                  }
                                  onClick={() => generate('audio')}
                                  {...audio}
                                >
                                  {t(K.generate)}
                                </Button>
                              </div>
                            </div>
                            {!shots.some((shot) =>
                              shot.params?.narration?.trim()
                            ) && (
                              <p className='empty-tip' {...audio}>
                                {t(K.audioNeedNarration)}
                              </p>
                            )}
                            <div className='yinpin-list' {...audio}>
                              {props.state.outputs
                                .filter(
                                  (output) =>
                                    output.kind === 'audio' && output.url
                                )
                                .map((output) => (
                                  <div
                                    key={output.id}
                                    className='yinpin-item'
                                    {...audio}
                                  >
                                    <audio
                                      controls
                                      src={output.url}
                                      aria-label={t(K.chapterAudio)}
                                    />
                                    <a href={output.url} download>
                                      {t(K.download)}
                                    </a>
                                  </div>
                                ))}
                            </div>
                          </section>
                        )}
                      </div>
                    </div>
                  </section>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
      <Popup
        open={!!projectForm}
        onClose={() => setProjectForm(null)}
        title={t(K.newProject)}
        scope={S.project}
        className='xiangmu-modal'
        footer={
          <>
            <Button variant='outline' onClick={() => setProjectForm(null)}>
              {t(K.cancel)}
            </Button>
            <Button onClick={saveProject}>{t(K.save)}</Button>
          </>
        }
      >
        {projectForm && (
          <div {...oldScope(S.project)}>
            <label className='form-item cover-item' {...oldScope(S.project)}>
              <span className='form-label' {...oldScope(S.project)}>
                {t(K.cover)}
              </span>
              <div className='cover-upload' {...oldScope(S.project)}>
                {cover && <img src={cover.url} alt={t(K.cover)} />}
                <div className='old-manju-cover-choices'>
                  {props.materials
                    .filter((item) => item.kind === 'image' && item.assetId)
                    .map((item) => (
                      <Button
                        key={item.id}
                        variant='ghost'
                        aria-pressed={coverId === item.assetId}
                        onClick={() =>
                          editProjectField(
                            'oldManjuCoverAssetId',
                            item.assetId ?? ''
                          )
                        }
                      >
                        <img src={item.url} alt={item.name} />
                      </Button>
                    ))}
                  <Button disabled={props.isUploading} onClick={upload}>
                    {t(K.upload)}
                  </Button>
                </div>
              </div>
            </label>
            <label className='form-item' {...oldScope(S.project)}>
              <span className='form-label' {...oldScope(S.project)}>
                {t(K.projectName)} *
              </span>
              <Input
                className='form-input'
                maxLength={100}
                value={String(projectForm.form.project)}
                onChange={(event) =>
                  editProjectField('project', event.target.value)
                }
                {...oldScope(S.project)}
              />
              <span className='input-counter' {...oldScope(S.project)}>
                {n(String(projectForm.form.project).length)}/100
              </span>
            </label>
            <label className='form-item' {...oldScope(S.project)}>
              <span className='form-label' {...oldScope(S.project)}>
                {t(K.projectDescription)}
              </span>
              <Textarea
                className='form-textarea'
                maxLength={500}
                value={String(projectForm.form.projectDescription)}
                onChange={(event) =>
                  editProjectField('projectDescription', event.target.value)
                }
                {...oldScope(S.project)}
              />
              <span className='input-counter' {...oldScope(S.project)}>
                {n(String(projectForm.form.projectDescription).length)}/500
              </span>
            </label>
            <fieldset className='form-item' {...oldScope(S.project)}>
              <legend className='form-label' {...oldScope(S.project)}>
                {t(K.orientation)}
              </legend>
              <div className='orientation-selector' {...oldScope(S.project)}>
                {(['16:9', '9:16'] as const).map((value) => (
                  <Button
                    className={`orientation-btn ${projectForm.form.ratio === value ? 'active' : ''}`}
                    key={value}
                    aria-pressed={projectForm.form.ratio === value}
                    onClick={() => editProjectField('ratio', value)}
                    {...oldScope(S.project)}
                  >
                    {t(value === '16:9' ? K.landscape : K.portrait)}
                  </Button>
                ))}
              </div>
            </fieldset>
            <fieldset className='form-item' {...oldScope(S.project)}>
              <legend className='form-label' {...oldScope(S.project)}>
                {t(K.style)} *
              </legend>
              <Button
                className='style-btn'
                aria-pressed={projectForm.form.style === 'local-sample'}
                onClick={() => editProjectField('style', 'local-sample')}
                {...oldScope(S.project)}
              >
                {t(K.localStyle)}
              </Button>
            </fieldset>
            <fieldset className='form-item' {...oldScope(S.project)}>
              <legend className='form-label' {...oldScope(S.project)}>
                {t(K.videoModel)} *
              </legend>
              <div className='old-manju-options'>
                {MODELS.filter((model) => model.category === 'video').map(
                  (model) => (
                    <Button
                      variant='outline'
                      key={model.id}
                      aria-pressed={
                        projectForm.form['model.video'] === model.id
                      }
                      onClick={() => editProjectField('model.video', model.id)}
                    >
                      {model.name}
                    </Button>
                  )
                )}
              </div>
            </fieldset>
            <fieldset className='form-item' {...oldScope(S.project)}>
              <legend className='form-label' {...oldScope(S.project)}>
                {t(K.chatModel)}
              </legend>
              <div className='old-manju-options'>
                {MODELS.filter((model) => model.category === 'chat')
                  .slice(0, 4)
                  .map((model) => (
                    <Button
                      variant='outline'
                      key={model.id}
                      aria-pressed={projectForm.form['model.text'] === model.id}
                      onClick={() => editProjectField('model.text', model.id)}
                    >
                      {model.name}
                    </Button>
                  ))}
              </div>
            </fieldset>
            <label className='form-item' {...oldScope(S.project)}>
              <span className='form-label' {...oldScope(S.project)}>
                {t(K.videoCount)}
              </span>
              <Input
                type='number'
                className='form-input'
                min={1}
                max={10}
                value={Number(projectForm.form.oldManjuVideoCount)}
                onChange={(event) =>
                  editProjectField(
                    'oldManjuVideoCount',
                    Number.isFinite(event.target.valueAsNumber)
                      ? event.target.valueAsNumber
                      : 0
                  )
                }
                {...oldScope(S.project)}
              />
            </label>
            <fieldset className='form-item' {...oldScope(S.project)}>
              <legend className='form-label' {...oldScope(S.project)}>
                {t(K.policy)}
              </legend>
              <div className='old-manju-options'>
                {(
                  [
                    'smart_best',
                    'success_first',
                    'speed_first',
                    'price_first',
                  ] as const
                ).map((value) => (
                  <Button
                    variant='outline'
                    key={value}
                    aria-pressed={projectForm.form.channelPolicy === value}
                    onClick={() => editProjectField('channelPolicy', value)}
                  >
                    {t(K[value])}
                  </Button>
                ))}
              </div>
            </fieldset>
            <p>{t(K.localBoundary)}</p>
            {error && <p role='alert'>{t(K.invalid)}</p>}
          </div>
        )}
      </Popup>
      <Popup
        open={!!chapterForm}
        onClose={() => setChapterForm(null)}
        title={t(K.newChapter)}
        scope={S.chapter}
        className='zhangjie-modal'
        footer={
          <>
            <Button variant='outline' onClick={() => setChapterForm(null)}>
              {t(K.cancel)}
            </Button>
            <Button onClick={saveChapter}>{t(K.save)}</Button>
          </>
        }
      >
        {chapterForm && (
          <>
            <label className='form-item' {...oldScope(S.chapter)}>
              <span className='form-label' {...oldScope(S.chapter)}>
                {t(K.chapterNumber)} *
              </span>
              <Input
                className='form-input'
                type='number'
                min={1}
                value={chapterForm.number}
                onChange={(event) =>
                  setChapterForm({
                    ...chapterForm,
                    number: event.target.valueAsNumber,
                  })
                }
                {...oldScope(S.chapter)}
              />
            </label>
            <label className='form-item' {...oldScope(S.chapter)}>
              <span className='form-label' {...oldScope(S.chapter)}>
                {t(K.chapterTitle)} *
              </span>
              <Input
                className='form-input'
                maxLength={100}
                value={chapterForm.title}
                onChange={(event) =>
                  setChapterForm({ ...chapterForm, title: event.target.value })
                }
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    saveChapter()
                  }
                }}
                {...oldScope(S.chapter)}
              />
              <span className='input-counter' {...oldScope(S.chapter)}>
                {n(chapterForm.title.length)}/100
              </span>
            </label>
            {error && <p role='alert'>{t(K.invalid)}</p>}
          </>
        )}
      </Popup>
      <Popup
        open={!!shotDraft}
        onClose={() => setShotDraft(null)}
        title={t(K.addShot)}
        scope='613c287b'
        className='xinzeng-fenjing-modal'
        footer={
          <>
            <Button variant='outline' onClick={() => setShotDraft(null)}>
              {t(K.cancel)}
            </Button>
            <Button
              disabled={busy || !shotDraft?.text.trim()}
              onClick={saveShot}
            >
              {t(K.save)}
            </Button>
          </>
        }
      >
        <label>
          {t(mode ? K.visual : K.prompt)}
          <Textarea
            value={shotDraft?.text ?? ''}
            onChange={(event) =>
              setShotDraft((current) =>
                current ? { ...current, text: event.target.value } : null
              )
            }
          />
        </label>
        <p>{t(K.seconds, { count: 8 })}</p>
        <p>{t(K.localBoundary)}</p>
      </Popup>
      <Popup
        open={!!currentShot}
        onClose={() => setDetail(null)}
        title={`${t(K.shots, { count: shots.findIndex((shot) => shot.id === detail) + 1 })}`}
        scope={S.detail}
        className='fenjing-modal'
      >
        {currentShot && (
          <>
            <div className='modal-prompt' {...oldScope(S.detail)}>
              <div className='prompt-header' {...oldScope(S.detail)}>
                <label
                  className='prompt-label'
                  htmlFor='old-manju-shot-prompt'
                  {...oldScope(S.detail)}
                >
                  {t(mode ? K.visual : K.prompt)}
                </label>
                <Button
                  className='save-prompt-btn'
                  disabled={busy || !prompt.trim()}
                  onClick={() =>
                    patchShot(currentShot.id, {
                      text: prompt,
                      params: { ...currentShot.params, visual: prompt },
                    })
                  }
                  {...oldScope(S.detail)}
                >
                  {t(K.save)}
                </Button>
              </div>
              <Textarea
                id='old-manju-shot-prompt'
                className='prompt-textarea'
                disabled={busy}
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                {...oldScope(S.detail)}
              />
            </div>
            {mode && (
              <div className='modal-narration' {...oldScope(S.detail)}>
                <div className='narration-header' {...oldScope(S.detail)}>
                  <label
                    className='narration-label'
                    htmlFor='old-manju-narration'
                    {...oldScope(S.detail)}
                  >
                    {t(K.narration)}
                  </label>
                  <Button
                    className='save-narration-btn'
                    disabled={busy}
                    onClick={() =>
                      patchShot(currentShot.id, {
                        params: { ...currentShot.params, narration },
                      })
                    }
                    {...oldScope(S.detail)}
                  >
                    {t(K.save)}
                  </Button>
                </div>
                <Textarea
                  id='old-manju-narration'
                  className='narration-textarea'
                  disabled={busy}
                  value={narration}
                  onChange={(event) => setNarration(event.target.value)}
                  {...oldScope(S.detail)}
                />
              </div>
            )}
            <div className='modal-assets' {...oldScope(S.detail)}>
              <span className='assets-label' {...oldScope(S.detail)}>
                {t(K.assets)}
              </span>
              <div className='assets-tags' {...oldScope(S.detail)}>
                {props.materials.map((material) => {
                  const id = material.assetId ?? material.id
                  const selected = oldAssetIds(currentShot).includes(id)
                  return (
                    <Button
                      key={id}
                      variant='outline'
                      disabled={busy}
                      aria-pressed={selected}
                      onClick={() =>
                        patchShot(currentShot.id, {
                          params: {
                            ...currentShot.params,
                            assetIdsJSON: JSON.stringify(
                              selected
                                ? oldAssetIds(currentShot).filter(
                                    (value) => value !== id
                                  )
                                : [...oldAssetIds(currentShot), id]
                            ),
                          },
                        })
                      }
                    >
                      {material.name}
                    </Button>
                  )
                })}
              </div>
              <Button
                className='edit-assets-btn'
                onClick={props.onOpenAssets}
                {...oldScope(S.detail)}
              >
                {t(K.material)}
              </Button>
            </div>
            <div className='modal-videos' {...oldScope(S.detail)}>
              <div className='videos-header' {...oldScope(S.detail)}>
                <span className='videos-label' {...oldScope(S.detail)}>
                  {t(K.videos, {
                    count: props.state.outputs.filter(
                      (output) =>
                        output.nodeId === currentShot.id &&
                        output.kind === 'video'
                    ).length,
                  })}
                </span>
                <Button
                  disabled={busy || !currentShot.text.trim()}
                  onClick={() => generate('video', currentShot)}
                >
                  {t(K.generate)}
                </Button>
              </div>
              <div className='videos-grid' {...oldScope(S.detail)}>
                {props.state.outputs
                  .filter(
                    (output) =>
                      output.nodeId === currentShot.id &&
                      output.kind === 'video' &&
                      output.url
                  )
                  .map((output) => (
                    <div
                      className='video-card'
                      key={output.id}
                      {...oldScope(S.detail)}
                    >
                      <video
                        src={output.url}
                        controls
                        playsInline
                        aria-label={t(K.videos, { count: 1 })}
                      />
                      <a href={output.url} download>
                        {t(K.download)}
                      </a>
                      <Button
                        variant='ghost'
                        disabled={busy}
                        onClick={() =>
                          props.patch({
                            outputs: props.state.outputs.filter(
                              (item) => item.id !== output.id
                            ),
                          })
                        }
                      >
                        {t(K.delete)}
                      </Button>
                    </div>
                  ))}
              </div>
            </div>
          </>
        )}
      </Popup>
      <Popup
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={t(K.delete)}
        scope={S.chapter}
        className='zhangjie-modal'
        footer={
          <>
            <Button variant='outline' onClick={() => setDeleteTarget(null)}>
              {t(K.cancel)}
            </Button>
            <Button variant='destructive' onClick={remove}>
              {t(K.delete)}
            </Button>
          </>
        }
      >
        <p>{t(K.confirmDelete)}</p>
      </Popup>
      <Popup
        open={help}
        onClose={() => setHelp(false)}
        title={t(K.help)}
        scope={S.chapter}
        className='zhangjie-modal'
      >
        <p>{t(K.localBoundary)}</p>
      </Popup>
      <Popup
        open={history}
        onClose={() => setHistory(false)}
        title={t(K.history)}
        scope={S.chapter}
        className='zhangjie-modal'
      >
        <div className='old-manju-options'>
          {oldRuns(props.id, runs)
            .filter(
              (run) =>
                run.independent.form.projectId === projectId &&
                run.independent.form.chapterId === chapterId
            )
            .map((run) => (
              <Button
                key={run.id}
                variant='outline'
                aria-pressed={run.id === activeId}
                onClick={() => {
                  selectOldRun(props.id, run.id)
                  setHistory(false)
                }}
              >
                {String(run.independent.form.project)} /{' '}
                {String(run.independent.form.title)} / {n(run.createdAt)}
              </Button>
            ))}
        </div>
      </Popup>
      <Popup
        open={!!resource}
        onClose={() => setResource(null)}
        title={t(resource === 'engine' ? K.engine : K.assets)}
        scope={S.chapter}
        className='zhangjie-modal'
      >
        <p>{t(K.localBoundary)}</p>
        {resource === 'style' ? (
          <>
            <p>{t(K.rebuildHint)}</p>
            <Button disabled={busy} onClick={rebuild}>
              {t(K.rebuild)}
            </Button>
          </>
        ) : (
          <>
            <div className='old-manju-options'>
              <Button disabled={props.isUploading || busy} onClick={upload}>
                {t(K.upload)}
              </Button>
              <Button onClick={props.onOpenAssets}>{t(K.material)}</Button>
            </div>
            <div className='old-manju-cover-choices'>
              {props.materials.map((item) => (
                <figure key={item.id}>
                  {item.kind === 'image' && (
                    <img src={item.url} alt={item.name} />
                  )}
                  <figcaption>{item.name}</figcaption>
                  <a href={item.url} download>
                    {t(K.download)}
                  </a>
                </figure>
              ))}
            </div>
            {outputVideos.map((output) => (
              <p key={output.id}>
                <a href={output.url} download>
                  {t(K.download)} {output.mime}
                </a>
              </p>
            ))}
            {resource === 'engine' && (
              <p>
                {t(K.policy)}: {t(K.smart_best)}
              </p>
            )}
          </>
        )}
      </Popup>
    </div>
  )
}
