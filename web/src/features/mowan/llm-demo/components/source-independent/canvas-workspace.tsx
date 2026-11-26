import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import { Switch as BaseSwitch } from '@base-ui/react/switch'
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Download,
  Expand,
  FileText,
  FolderOpen,
  Grid3X3,
  History,
  Image,
  Layers,
  Maximize,
  Minus,
  Pencil,
  Play,
  Plus,
  Redo2,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Video,
  WandSparkles,
  Workflow,
  X,
  Zap,
} from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  createElement,
  type CSSProperties,
  type ElementType,
  type HTMLAttributes,
  type ReactNode,
} from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useTheme } from '@/context/theme-provider'
import { toIntlLocale } from '@/i18n/languages'

import { MODELS } from '../../data/catalog'
import type {
  IndependentNode,
  SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import {
  CANVAS_KEYS,
  type CanvasMessageKey,
} from '../../i18n/source-canvas-messages'
import { downloadText, newId } from '../../lib/format'
import { useDemoStore } from '../../store'
import { useT } from '../common'
import { Dialog } from '../dialog'
import {
  CANVAS_LOCAL_LIMITS,
  canvasConnectionAllowed,
  canvasLocalJSON,
  parseCanvasLocalJSON,
  type CanvasGraph,
} from './canvas-local'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

import '../../source-canvas-original.css'
import '../../source-canvas-adapter.css'

export interface CanvasDirectoryEntry {
  id: string
  name: string
  createdAt: number
  folder?: string
}
export interface CanvasSourceProps extends IndependentFamilyProps {
  onOpenUpload: () => void
  onOpenAssets: () => void
  onOpenSourceImport?: () => void
  canvases: CanvasDirectoryEntry[]
  activeCanvasId?: string
  onCreateCanvas: (
    name: string,
    initial: {
      nodes: IndependentNode[]
      edges: SourceIndependentSnapshot['edges']
    }
  ) => void
  onSelectCanvas: (id: string) => void
  onRenameCanvas: (id: string, name: string) => void
  onDeleteCanvas: (id: string) => void
  canvasHistory?: CanvasDirectoryEntry[]
  activeHistoryId?: string
  onSelectCanvasHistory?: (runId: string) => void
  onMoveCanvas?: (canvasId: string, folder: string) => void
  renderNodeBody?: (
    node: IndependentNode,
    edit: (
      changes: Partial<
        Pick<IndependentNode, 'text' | 'params' | 'stage' | 'status'>
      >
    ) => void
  ) => ReactNode
}
const features = [
  [
    'heroInfiniteExtensionFreeCanvas',
    'heroUnlimitedScalingFreeArrangementBorderlessCreatio',
    'heroGetRidOfTheLimitationsOfTraditionalCanvasSizeAnd',
    Expand,
  ],
  [
    'heroAiNativeIntelligentCreationEngine',
    'heroVincentTuTuShengVideoIntelligentEditing',
    'heroDeeplyIntegrateAllAiLargeModelCapabilitiesAndDir',
    WandSparkles,
  ],
  [
    'heroNodeConnectionVisualWorkflow',
    'heroDragAndDropNodesWireArrangementAutomaticExecutio',
    'heroDragAndDropToAddAiDialoguePictureGenerationVideo',
    Workflow,
  ],
  [
    'heroMultiModalArtboardEverythingCanBePutOnTheCanvas',
    'heroPicturesVideoTextFreeMix',
    'heroSupportsFreeMixingOfTextPicturesVideosAndOtherMe',
    Grid3X3,
  ],
] as const
const kinds = ['text', 'image', 'video', 'audio'] as const
const featureTags = [
  ['infiniteZoom', 'freeLayout', 'infiniteSpace', 'globalView'],
  ['textToImage', 'imageToVideo', 'aiChat', 'oneClickRun'],
  ['nodes', 'connections', 'topologyExecution', 'batchProcessing'],
  ['image', 'video', 'text', 'mixedLayout'],
] as const
const nodeIcons = {
  text: FileText,
  image: Image,
  video: Video,
  audio: AudioLines,
}
const inputLabels = {
  text: 'graphInputText',
  image: 'graphImageUpload',
  video: 'graphVideoInput',
  audio: 'graphAudioInput',
} as const
const outputLabels = {
  text: 'textGeneration',
  image: 'graphDefaultImageGenerationName',
  video: 'graphDefaultVideoGenerationName',
  audio: 'graphDefaultAudioGenerationName',
} as const
const inputScopes = {
  text: 'c88326f6',
  image: 'e664ef6e',
  video: 'da484526',
  audio: '514e4fbd',
}
const outputScopes = {
  text: 'd184443f',
  image: '1b39368d',
  video: 'cf9d6496',
  audio: 'b3228d74',
}
const oldInputScopes = {
  text: 'dcb5cb28',
  image: '3a3d3f20',
  video: 'f7fa2f48',
  audio: '2de0e1d3',
}
const oldOutputScopes = {
  text: '29660a96',
  image: 'ad6d35a3',
  video: '7b3fbe5a',
  audio: '3ac38ba1',
}
type Alias = keyof typeof CANVAS_KEYS
const scoped = (id: string) => ({ [`data-v-${id}`]: '' })
type SourceScopeProps = HTMLAttributes<HTMLElement> & { as?: ElementType }
function OldCanvasScope({ as = 'div', ...rest }: SourceScopeProps) {
  return createElement(as, { ...scoped('8319af76'), ...rest })
}
function NewCanvasScope({ as = 'div', ...rest }: SourceScopeProps) {
  return createElement(as, { ...scoped('4cef6ef4'), ...rest })
}

export function CanvasSourceWorkspace(props: CanvasSourceProps) {
  // Agent/run ownership and persistence stay in the existing parent. A key clears view-only state on agent changes.
  return <CanvasSession key={props.id} {...props} />
}
function CanvasSession(props: CanvasSourceProps) {
  const { id, state, materials } = props
  const pendingRun = useDemoStore((store) =>
    store.agentRuns.some(
      (run) =>
        run.id === props.activeHistoryId &&
        run.agentId === id &&
        run.status === 'pending'
    )
  )
  const { t, language } = useT()
  const { theme, setTheme } = useTheme()
  const label = (key: Alias) => t(CANVAS_KEYS[key])
  const old = id === 'wuxianhuabu'
  const graphScope = scoped(old ? 'c3a1c444' : '3b0aeb2a')
  const scope = scoped(old ? '8319af76' : '4cef6ef4')
  const ds = scoped(old ? 'd09dfda8' : '742329d1')
  const cs = scoped(old ? '12a35f85' : '81f34043')
  const ps = scoped(old ? '9ebd5583' : '5f9383c3')
  const ms = scoped('fd273388')
  const S = old ? OldCanvasScope : NewCanvasScope
  const [creating, setCreating] = useState(false)
  const [view, setView] = useState<'home' | 'canvas'>(
    props.activeCanvasId ? 'canvas' : 'home'
  )
  const [history, setHistory] = useState(false)
  const [search, setSearch] = useState('')
  const [name, setName] = useState('')
  const [template, setTemplate] = useState<
    'blank' | 'image' | 'video' | 'audio'
  >('blank')
  const [createType, setCreateType] = useState<'blank' | 'template'>('blank')
  const [rename, setRename] = useState<CanvasDirectoryEntry | null>(null)
  const [remove, setRemove] = useState<CanvasDirectoryEntry | null>(null)
  const [config, setConfig] = useState(false)
  const [configForm, setConfigForm] = useState<
    SourceIndependentSnapshot['form']
  >({})
  const [showVersions, setShowVersions] = useState(false)
  const [move, setMove] = useState<CanvasDirectoryEntry | null>(null)
  const [folder, setFolder] = useState('')
  const [folderAction, setFolderAction] = useState<{
    name: string
    remove: boolean
  } | null>(null)
  const [folderFilter, setFolderFilter] = useState<string | null>(null)
  const [pendingImport, setPendingImport] = useState<{
    graph: CanvasGraph
    append: boolean
    owner: string
  } | null>(null)
  const [reading, setReading] = useState(false)
  const [, setEditRevision] = useState(0)
  // ponytail: 20 transient edits per mounted run; use bounded patches if larger undo history is needed; persisted versions stay in the parent.
  const edits = useRef<{
    past: Pick<SourceIndependentSnapshot, 'nodes' | 'edges' | 'outputs'>[]
    future: Pick<SourceIndependentSnapshot, 'nodes' | 'edges' | 'outputs'>[]
  }>({ past: [], future: [] })
  const [help, setHelp] = useState(false)
  const [notice, setNotice] = useState('')
  const [nodeMenu, setNodeMenu] = useState<'input' | 'generate' | null>(null)
  const [feature, setFeature] = useState(0)
  const [typed, setTyped] = useState(0)
  const [phase, setPhase] = useState<
    'fly-in' | 'typing' | 'holding' | 'fly-out'
  >('fly-in')
  const [paused, setPaused] = useState(false)
  const [reduced, setReduced] = useState(false)
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const drag = useRef<{
    id: string
    x: number
    y: number
    clientX: number
    clientY: number
    canvasId?: string
  } | null>(null)
  const panDrag = useRef<{
    x: number
    y: number
    clientX: number
    clientY: number
    owner: string
  } | null>(null)
  const spaceDown = useRef(false)
  const importSeq = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const clipboardMemory = useRef<CanvasGraph | null>(null)
  const pasteCount = useRef(0)
  const viewport = useRef<{
    zoom: number
    panX: number
    panY: number
    selected: string
  } | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const epoch = useDemoStore((store) => store.epoch)
  const latest = useRef(props)
  latest.current = props
  const writable = () => {
    const current = latest.current,
      store = useDemoStore.getState()
    return (
      (!current.activeHistoryId ||
        store.activeAgentRunId === current.activeHistoryId) &&
      !store.agentRuns.some(
        (run) =>
          run.id === current.activeHistoryId &&
          run.agentId === current.id &&
          run.status === 'pending'
      )
    )
  }
  const localView = (value: Partial<NonNullable<typeof viewport.current>>) => {
    const form = latest.current.state.form
    viewport.current = {
      zoom: Number(form.zoom) || 100,
      panX: Number(form.canvasPanX) || 0,
      panY: Number(form.canvasPanY) || 0,
      selected: String(form.selectedNode || ''),
      ...viewport.current,
      ...value,
    }
    setEditRevision((value) => value + 1)
  }
  const patch: CanvasSourceProps['patch'] = (value) => {
    if (writable()) latest.current.patch(value)
  }
  const field: CanvasSourceProps['field'] = (key, value) => {
    if (key === 'zoom' && (!writable() || viewport.current)) {
      localView({ zoom: Math.max(25, Math.min(200, Number(value) || 100)) })
    } else if (key === 'selectedNode' && (!writable() || viewport.current)) {
      localView({ selected: String(value) })
    }
    if (writable()) latest.current.field(key, value)
  }
  const panTo = (x: number, y: number) => {
    if (!writable() || viewport.current) localView({ panX: x, panY: y })
    if (writable()) {
      latest.current.patch({
        form: { ...latest.current.state.form, canvasPanX: x, canvasPanY: y },
      })
    }
  }
  const zoom = Math.max(
    25,
    Math.min(200, viewport.current?.zoom ?? (Number(state.form.zoom) || 100))
  )
  const panX = viewport.current?.panX ?? (Number(state.form.canvasPanX) || 0),
    panY = viewport.current?.panY ?? (Number(state.form.canvasPanY) || 0)
  const zoomStep = Math.max(
    1,
    Math.min(50, Math.round(Number(state.form.canvasZoomStep) || 5))
  )
  const fontSizes = [
    10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48,
  ]
  const fontSize = fontSizes.includes(Number(state.form.canvasFont))
    ? Number(state.form.canvasFont)
    : 14
  const owner = () =>
    JSON.stringify([
      latest.current.id,
      latest.current.activeCanvasId,
      latest.current.activeHistoryId,
      useDemoStore.getState().activeAgentRunId,
      useDemoStore.getState().epoch,
    ])
  const selected =
    viewport.current?.selected ?? String(state.form.selectedNode || '')
  const linkFrom = String(state.form.linkFrom || '')
  const activeNode = state.nodes.find((n) => n.id === selected)
  const graphWidth = Math.max(8000, ...state.nodes.map((node) => node.x + 440)),
    graphHeight = Math.max(6000, ...state.nodes.map((node) => node.y + 440))
  const [titleKey, , descKey, FeatureIcon] = features[feature]
  const description = label(descKey)
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    if (view !== 'home' || creating || paused || reduced) return
    const delay = { 'fly-in': 500, typing: 30, holding: 1800, 'fly-out': 500 }[
      phase
    ]
    const timer = setTimeout(() => {
      if (phase === 'fly-in') setPhase('typing')
      else if (phase === 'typing') {
        if (typed < description.length) setTyped((v) => v + 1)
        else setPhase('holding')
      } else if (phase === 'holding') setPhase('fly-out')
      else {
        setFeature((v) => (v + 1) % 4)
        setTyped(0)
        setPhase('fly-in')
      }
    }, delay)
    return () => clearTimeout(timer)
  }, [view, creating, paused, reduced, phase, typed, description])
  useEffect(
    () => () => {
      importSeq.current++
      if (hoverTimer.current) clearTimeout(hoverTimer.current)
    },
    []
  )
  useEffect(() => {
    viewport.current = null
  }, [props.activeCanvasId, props.activeHistoryId, epoch])
  useEffect(() => {
    drag.current = null
    panDrag.current = null
    spaceDown.current = false
    importSeq.current++
    edits.current = { past: [], future: [] }
    setReading(false)
    setPendingImport(null)
    setNotice('')
    setNodeMenu(null)
    setShowVersions(false)
    setConfig(false)
    setRename(null)
    setRemove(null)
    setMove(null)
    setFolderAction(null)
    if (props.activeCanvasId) setView('canvas')
  }, [props.activeCanvasId, props.activeHistoryId, epoch, pendingRun])
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const wheel = (event: WheelEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest('input,textarea,select')
      ) {
        return
      }
      const current = latest.current,
        form = current.state.form
      const z = Math.max(
          25,
          Math.min(200, viewport.current?.zoom ?? (Number(form.zoom) || 100))
        ),
        step = Math.max(
          1,
          Math.min(50, Math.round(Number(form.canvasZoomStep) || 5))
        )
      if (
        event.ctrlKey ||
        event.metaKey ||
        (!form.canvasWheelPan && form.canvasZoomRequiresCtrl === false)
      ) {
        event.preventDefault()
        field(
          'zoom',
          Math.max(25, Math.min(200, z + (event.deltaY > 0 ? -step : step)))
        )
      } else if (form.canvasWheelPan) {
        event.preventDefault()
        panTo(
          (viewport.current?.panX ?? (Number(form.canvasPanX) || 0)) -
            (event.shiftKey ? event.deltaY : event.deltaX),
          (viewport.current?.panY ?? (Number(form.canvasPanY) || 0)) -
            (event.shiftKey ? 0 : event.deltaY)
        )
      }
    }
    stage.addEventListener('wheel', wheel, { passive: false })
    return () => stage.removeEventListener('wheel', wheel)
  }, [view, props.activeCanvasId])
  const chooseFeature = (index: number) => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current)
    hoverTimer.current = setTimeout(() => {
      setFeature(index)
      setTyped(0)
      setPhase('fly-in')
    }, 300)
  }
  const openCreate = () => {
    const date = new Date(),
      part = (n: number) => String(n).padStart(2, '0')
    setName(
      `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())} ${part(date.getHours())}:${part(date.getMinutes())}`
    )
    setTemplate('blank')
    setCreateType('blank')
    setCreating(true)
  }
  const create = (chosen = template) => {
    const title = name.trim().slice(0, 100)
    if (!title) return
    const nodes: IndependentNode[] = []
    const edges: SourceIndependentSnapshot['edges'] = []
    if (chosen !== 'blank') {
      const first = newId('canvas-node'),
        second = newId('canvas-node'),
        kind = chosen === 'video' ? 'image' : 'text'
      nodes.push(
        {
          id: first,
          kind,
          text: '',
          x: 80,
          y: 100,
          stage: 'input',
          status: 'waiting',
        },
        {
          id: second,
          kind: chosen,
          text: '',
          x: 470,
          y: 100,
          stage: 'generate',
          status: 'waiting',
        }
      )
      edges.push({ from: first, to: second })
    }
    props.onCreateCanvas(title, { nodes, edges })
    setCreating(false)
    setView('canvas')
  }
  const select = (canvasId: string) => {
    props.onSelectCanvas(canvasId)
    setView('canvas')
    setCreating(false)
  }
  const graphSnapshot = () => {
    const current = latest.current.state
    return structuredClone({
      nodes: current.nodes,
      edges: current.edges,
      outputs: current.outputs,
    })
  }
  const remember = () => {
    edits.current.past = [...edits.current.past.slice(-19), graphSnapshot()]
    edits.current.future = []
    setEditRevision((value) => value + 1)
  }
  const restoreEdit = (direction: 'past' | 'future') => {
    if (!writable()) return
    const stack = edits.current[direction],
      saved = stack.pop()
    if (!saved) return
    edits.current[direction === 'past' ? 'future' : 'past'].push(
      graphSnapshot()
    )
    patch(saved)
    setEditRevision((value) => value + 1)
  }
  const addNode = (
    kind: IndependentNode['kind'],
    stage: 'input' | 'generate'
  ) => {
    remember()
    const node: IndependentNode = {
      id: newId('canvas-node'),
      kind,
      text: '',
      x: 80 + (state.nodes.length % 3) * 330,
      y: 100 + Math.floor(state.nodes.length / 3) * 260,
      stage,
      status: 'waiting',
    }
    patch({
      nodes: [...state.nodes, node],
      form: { ...state.form, selectedNode: node.id },
    })
    setNodeMenu(null)
  }
  const connect = (to: string) => {
    if (!linkFrom) return
    if (!canvasConnectionAllowed(state.nodes, state.edges, linkFrom, to)) {
      setNotice(label('graphConnectWouldCreateCycle'))
      field('linkFrom', '')
      return
    }
    remember()
    patch({
      edges: [...state.edges, { from: linkFrom, to }],
      form: { ...state.form, linkFrom: '' },
    })
    setNotice('')
  }
  const editNode = (nodeId: string, changes: Partial<IndependentNode>) => {
    if (!writable()) return
    remember()
    patch({
      nodes: state.nodes.map((node) =>
        node.id === nodeId ? { ...node, ...changes } : node
      ),
    })
  }
  const removeNode = (nodeId: string) => {
    remember()
    patch({
      nodes: state.nodes.filter((node) => node.id !== nodeId),
      edges: state.edges.filter(
        (edge) => edge.from !== nodeId && edge.to !== nodeId
      ),
      outputs: state.outputs.filter((output) => output.nodeId !== nodeId),
      form: { ...state.form, selectedNode: '', linkFrom: '' },
    })
  }
  const nodeLabel = (node: IndependentNode) =>
    node.params?.title ||
    label(
      node.stage === 'generate'
        ? outputLabels[node.kind]
        : inputLabels[node.kind]
    )
  const save = () => {
    patch({ form: { ...state.form } })
    setNotice(label('localSaved'))
  }
  const runNode = (node: IndependentNode) => {
    if (!writable()) return
    patch({
      form: {
        ...state.form,
        selectedNode: node.id,
        activeStage: node.id,
        prompt: node.text,
      },
    })
    props.onRequestGenerate(node.kind === 'text' ? undefined : node.kind)
  }
  const fit = () => {
    const width = state.nodes.length
      ? Math.max(...state.nodes.map((node) => node.x + 340))
      : 800
    const height = state.nodes.length
      ? Math.max(...state.nodes.map((node) => node.y + 280))
      : 600
    const stage = fileInput.current?.parentElement?.querySelector(
      '.canvas-native-stage'
    )
    const bounds = stage?.getBoundingClientRect()
    patch({
      form: {
        ...state.form,
        zoom: Math.max(
          25,
          Math.min(
            200,
            Math.round(
              Math.min(
                (bounds?.width || 800) / width,
                (bounds?.height || 600) / height
              ) * 90
            )
          )
        ),
        canvasPanX: 0,
        canvasPanY: 0,
      },
    })
  }
  const readGraph = async (read: () => Promise<string>, append: boolean) => {
    if (!writable()) return
    const sequence = ++importSeq.current,
      captured = owner()
    let received = false
    setReading(true)
    try {
      const text = await read()
      received = true
      if (sequence !== importSeq.current || captured !== owner()) return
      const graph = parseCanvasLocalJSON(text, latest.current.materials)
      setPendingImport({ graph, append, owner: captured })
    } catch {
      if (sequence === importSeq.current && captured === owner()) {
        setNotice(
          label(!received && append ? 'clipboardUnavailable' : 'invalidJson')
        )
      }
    } finally {
      if (sequence === importSeq.current && captured === owner()) {
        setReading(false)
      }
    }
  }
  const applyImport = () => {
    if (!pendingImport || pendingImport.owner !== owner()) {
      setPendingImport(null)
      return
    }
    const current = latest.current
    const ids = new Map(
      pendingImport.graph.nodes.map((node) => [node.id, newId('canvas-node')])
    )
    const mappedId = (id: string) => {
      const mapped = ids.get(id)
      if (!mapped) {
        throw new Error('Missing validated Canvas node mapping')
      }
      return mapped
    }
    const offset = pendingImport.append ? 44 * (pasteCount.current + 1) : 0
    const nodes = pendingImport.graph.nodes.map((node) => ({
      ...node,
      id: mappedId(node.id),
      x: Math.min(CANVAS_LOCAL_LIMITS.coordinate, node.x + offset),
      y: Math.min(CANVAS_LOCAL_LIMITS.coordinate, node.y + offset),
    }))
    const edges = pendingImport.graph.edges.map((edge) => ({
      from: mappedId(edge.from),
      to: mappedId(edge.to),
    }))
    if (
      (pendingImport.append ? current.state.nodes.length : 0) + nodes.length >
        CANVAS_LOCAL_LIMITS.nodes ||
      (pendingImport.append ? current.state.edges.length : 0) + edges.length >
        CANVAS_LOCAL_LIMITS.edges
    ) {
      setNotice(label('invalidJson'))
      setPendingImport(null)
      return
    }
    if (!writable()) return
    remember()
    patch({
      nodes: pendingImport.append ? [...current.state.nodes, ...nodes] : nodes,
      edges: pendingImport.append ? [...current.state.edges, ...edges] : edges,
      outputs: pendingImport.append ? current.state.outputs : [],
      form: {
        ...current.state.form,
        selectedNode: nodes[0]?.id || '',
        linkFrom: '',
      },
    })
    if (pendingImport.append) pasteCount.current++
    setPendingImport(null)
    setNotice(label('localSaved'))
  }
  const copyNode = async () => {
    if (!activeNode) return
    const captured = owner()
    clipboardMemory.current = structuredClone({
      nodes: [activeNode],
      edges: [],
    })
    pasteCount.current = 0
    try {
      await navigator.clipboard.writeText('[lingke-canvas-nodes]')
      if (captured === owner()) setNotice(label('copied'))
    } catch {
      if (captured === owner()) setNotice(label('clipboardUnavailable'))
    }
  }
  const pasteNodes = () =>
    readGraph(
      () =>
        clipboardMemory.current
          ? Promise.resolve(canvasLocalJSON(clipboardMemory.current))
          : navigator.clipboard.readText(),
      true
    )
  const settings = [
    ['canvasSnap', 'settingsSnapNodesToGrid', false],
    ['canvasWheelPan', 'settingsWheelPanCanvas', false],
    ['canvasSpaceDrag', 'settingsSpaceToDragCanvas', false],
    ['canvasZoomRequiresCtrl', 'settingsZoomRequiresCtrl', true],
    ['canvasDoubleClickFit', 'settingsDoubleClickBlankToFit', true],
    ['canvasTutorialTips', 'settingsShowTutorialTips', true],
    ...(old
      ? [
          [
            'canvasReduceEffects',
            'settingsDisableVisualEffects',
            false,
          ] as const,
        ]
      : []),
  ] as const
  const folders = [
    ...new Set(
      props.canvases.map((canvas) => canvas.folder || '').filter(Boolean)
    ),
  ]
  const visibleCanvases = props.canvases.filter(
    (canvas) =>
      (folderFilter === null || (canvas.folder || '') === folderFilter) &&
      canvas.name
        .toLocaleLowerCase(toIntlLocale(language))
        .includes(search.toLocaleLowerCase(toIntlLocale(language)))
  )
  const openConfig = () => {
    setConfigForm({ ...state.form, canvasTheme: theme })
    setConfig(true)
  }
  const templates: ('image' | 'video' | 'audio')[] = ['image', 'video', 'audio']
  const sourceButton = (
    text: string,
    action: () => void,
    className: string,
    icon?: ReactNode,
    attrs: HTMLAttributes<HTMLButtonElement> = {}
  ) => (
    <Button
      type='button'
      className={`canvas-source-button ${className}`}
      {...scope}
      {...attrs}
      onClick={action}
    >
      {icon}
      {text}
    </Button>
  )
  const directory = (
    <div className='renwu-panel' {...ds}>
      <Button
        type='button'
        className='canvas-source-button new-task-btn'
        {...ds}
        onClick={openCreate}
      >
        <Plus size={16} />
        <span {...ds}>{label('directoryNewCanvas')}</span>
      </Button>
      <div className={`history-trigger ${history ? 'expanded' : ''}`} {...ds}>
        <Button
          type='button'
          className='canvas-source-button trigger-bar'
          {...ds}
          aria-expanded={history}
          onClick={() => setHistory(!history)}
        >
          <FolderOpen size={16} />
          <span {...ds}>{label('directoryHistory')}</span>
          <ChevronDown className='trigger-arrow' {...ds} size={14} />
        </Button>
        {history && (
          <>
            <div className='history-search' {...ds}>
              <Search className='search-icon' size={14} />
              <Input
                className='search-input'
                {...ds}
                aria-label={label('directorySearchCanvasPlaceholder')}
                placeholder={label('directorySearchCanvasPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <Button
                  className='canvas-source-button clear-btn'
                  aria-label={label('directoryClearSearch')}
                  onClick={() => setSearch('')}
                >
                  <X size={12} />
                </Button>
              )}
            </div>
            <select
              className='canvas-folder-filter'
              aria-label={label('allFolders')}
              value={
                folderFilter === null ? '__all__' : `folder:${folderFilter}`
              }
              onChange={(event) =>
                setFolderFilter(
                  event.target.value === '__all__'
                    ? null
                    : event.target.value.slice(7)
                )
              }
            >
              <option value='__all__'>{label('allFolders')}</option>
              <option value='folder:'>{label('unfiled')}</option>
              {folders.map((name) => (
                <option key={name} value={`folder:${name}`}>
                  {name}
                </option>
              ))}
            </select>
            {old &&
              props.onMoveCanvas &&
              folders.map((name) => (
                <div
                  key={name}
                  className={`mulu-item ${folderFilter === name ? 'expanded' : ''}`}
                  {...ms}
                >
                  <div className='mulu-head' {...ms}>
                    <Button
                      className='canvas-source-button'
                      aria-expanded={folderFilter === name}
                      onClick={() =>
                        setFolderFilter(folderFilter === name ? null : name)
                      }
                    >
                      <ChevronDown className='mulu-arrow' {...ms} size={12} />
                      <FolderOpen className='mulu-icon' {...ms} size={14} />
                      <span className='mulu-name-wrap' {...ms}>
                        <span className='mulu-name' {...ms}>
                          {name}
                        </span>
                        <span className='mulu-count' {...ms}>
                          {
                            props.canvases.filter(
                              (canvas) => canvas.folder === name
                            ).length
                          }
                        </span>
                      </span>
                    </Button>
                    <div className='mulu-actions' {...ms}>
                      <Button
                        className='canvas-source-button act-btn'
                        {...ms}
                        aria-label={`${label('directoryRenameFolder')}: ${name}`}
                        onClick={() => {
                          setFolderAction({ name, remove: false })
                          setFolder(name)
                        }}
                      >
                        <Pencil size={12} />
                      </Button>
                      <Button
                        className='canvas-source-button act-btn del-btn'
                        {...ms}
                        aria-label={`${label('directoryDeleteFolder')}: ${name}`}
                        onClick={() => {
                          setFolderAction({ name, remove: true })
                          setFolder('')
                        }}
                      >
                        <Trash2 size={12} />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            <div className='history-list-wrapper' {...ds}>
              {visibleCanvases.map((canvas) => (
                <div
                  key={canvas.id}
                  className={`task-item ${props.activeCanvasId === canvas.id ? 'active' : ''}`}
                  {...ds}
                >
                  <Button
                    type='button'
                    className='canvas-source-button canvas-directory-open'
                    aria-label={canvas.name}
                    onClick={() => select(canvas.id)}
                  >
                    <span className='item-cover-frame empty' {...ds}>
                      <Grid3X3 className='item-cover' size={20} />
                    </span>
                    <span className='item-info' {...ds}>
                      <span className='item-name' {...ds}>
                        {canvas.name}
                      </span>
                      <span className='item-time' {...ds}>
                        {new Date(canvas.createdAt).toLocaleString(
                          toIntlLocale(language)
                        )}
                      </span>
                    </span>
                  </Button>
                  <div className='item-actions' {...ds}>
                    {props.onMoveCanvas && (
                      <Button
                        size='icon'
                        className='canvas-source-button'
                        aria-label={`${label('moveFolder')}: ${canvas.name}`}
                        onClick={() => {
                          setMove(canvas)
                          setFolder(canvas.folder || '')
                        }}
                      >
                        <FolderOpen size={13} />
                      </Button>
                    )}
                    <Button
                      size='icon'
                      className='canvas-source-button'
                      title={label('directoryRename')}
                      aria-label={`${label('directoryRename')}: ${canvas.name}`}
                      onClick={() => {
                        setRename(canvas)
                        setName(canvas.name)
                      }}
                    >
                      <Pencil size={13} />
                    </Button>
                    <Button
                      size='icon'
                      className='canvas-source-button'
                      title={label('directoryDeleteCanvas')}
                      aria-label={`${label('directoryDeleteCanvas')}: ${canvas.name}`}
                      onClick={() => setRemove(canvas)}
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>
                </div>
              ))}
              {!visibleCanvases.length && (
                <p {...ds}>
                  {label(
                    search
                      ? 'directoryNoSearchResults'
                      : 'directoryNoCanvasesYet'
                  )}
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
  const nameInput = (
    <label className='canvas-name-field' {...cs}>
      {label('createCanvasName')}
      <div className='name-input-wrapper' {...cs}>
        <Input
          className='name-input'
          {...cs}
          maxLength={100}
          aria-label={label('createCanvasName')}
          placeholder={label('createEnterCanvasName')}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <span className='name-count' {...cs}>
          {name.length}/100
        </span>
      </div>
    </label>
  )
  const templateList = (
    <div className='template-list' {...cs}>
      <p {...cs}>{label('localTemplates')}</p>
      {templates.map((kind) => (
        <Button
          type='button'
          key={kind}
          {...cs}
          className={`canvas-source-button template-item ${template === kind ? 'selected' : ''}`}
          aria-pressed={template === kind}
          onClick={() => setTemplate(kind)}
        >
          {createElement(nodeIcons[kind], { size: 20 })}
          <span {...cs}>{label(`${kind}Template`)}</span>
          {template === kind && <Check size={16} />}
        </Button>
      ))}
    </div>
  )
  const oldCreate = (
    <section className='create-page' {...cs}>
      <div className='create-page-shell' {...cs}>
        <Button
          type='button'
          {...cs}
          className='canvas-source-button page-back'
          onClick={() => setCreating(false)}
        >
          <ArrowLeft size={18} />
          {label('cancel')}
        </Button>
        <div className='create-home' {...cs}>
          <div className='create-hero' {...cs}>
            <div className='create-hero-mark' {...cs}>
              <Sparkles />
            </div>
            <h1 className='create-hero-title' {...cs}>
              {label('createStartCreating')}
            </h1>
            <p className='create-hero-desc' {...cs}>
              {label('heroOpenUpYourUnlimitedCreativeSpace')}
            </p>
          </div>
          {nameInput}
          <section className='starting-section' {...cs}>
            <div className='starting-grid' {...cs}>
              {(['blank', ...templates] as const).map((kind) => (
                <Button
                  key={kind}
                  type='button'
                  {...cs}
                  className='canvas-source-button starting-card'
                  disabled={!name.trim()}
                  onClick={() => create(kind)}
                >
                  <div className='starting-card-cover' {...cs}>
                    <div className='starting-card-placeholder' {...cs}>
                      {kind === 'blank' ? (
                        <Plus size={32} />
                      ) : (
                        createElement(nodeIcons[kind], { size: 32 })
                      )}
                    </div>
                  </div>
                  <span className='starting-card-title' {...cs}>
                    {label(
                      kind === 'blank' ? 'createBlankCanvas' : `${kind}Template`
                    )}
                  </span>
                  {kind !== 'blank' && (
                    <span className='starting-card-tag' {...cs}>
                      {label('localTemplates')}
                    </span>
                  )}
                </Button>
              ))}
            </div>
          </section>
          <section className='works-section' {...cs}>
            <div className='works-section-heading' {...cs}>
              <h2 {...cs}>{label('createCommunityWorks')}</h2>
              <p {...cs}>{label('createCommunityWorksDesc')}</p>
            </div>
            <p {...cs}>{label('emptyCommunity')}</p>
          </section>
        </div>
      </div>
    </section>
  )
  const graph = (
    <div className={old ? 'huabu-root' : 'canvas-graph-root'} {...graphScope}>
      <div
        className='huabu-container canvas-native-graph'
        {...graphScope}
        style={
          {
            fontSize: `${fontSize}px`,
            '--canvas-base-font': `${fontSize}px`,
          } as CSSProperties
        }
      >
        <input
          ref={fileInput}
          type='file'
          accept='.json,application/json'
          hidden
          aria-label={label('localImport')}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            if (
              !/\.json$/i.test(file.name) ||
              (file.type &&
                !['application/json', 'text/json', 'text/plain'].includes(
                  file.type
                )) ||
              file.size > CANVAS_LOCAL_LIMITS.bytes
            ) {
              setNotice(label('invalidJson'))
              return
            }
            void readGraph(() => file.text(), false)
          }}
        />
        <div className='top-title-bar' {...graphScope}>
          <Button
            className='canvas-source-button'
            aria-label={label('graphClose')}
            onClick={() => {
              setView('home')
              drag.current = null
            }}
          >
            <ArrowLeft size={16} />
          </Button>
          <Input
            {...graphScope}
            disabled={pendingRun}
            aria-label={label('createCanvasName')}
            value={String(state.form.title || '')}
            maxLength={100}
            placeholder={label('graphUntitledCanvas')}
            onChange={(e) => {
              field('title', e.target.value)
              if (props.activeCanvasId) {
                props.onRenameCanvas(props.activeCanvasId, e.target.value)
              }
            }}
          />
        </div>
        <div
          ref={stageRef}
          className='vue-flow canvas-native-stage'
          onContextMenu={(event) => {
            event.preventDefault()
            setNodeMenu('input')
          }}
          role='region'
          aria-label={label('heroInfiniteCanvas')}
          tabIndex={0}
          onDoubleClick={(event) => {
            if (
              state.form.canvasDoubleClickFit !== false &&
              event.target instanceof Element &&
              !event.target.closest('.vue-flow__node')
            ) {
              fit()
            }
          }}
          onKeyUp={(event) => {
            if (event.key === ' ') spaceDown.current = false
          }}
          onBlur={() => {
            spaceDown.current = false
          }}
          onPointerDown={(event) => {
            if (
              event.button !== 0 ||
              (event.target instanceof Element &&
                event.target.closest(
                  '.vue-flow__node,input,textarea,button,select'
                )) ||
              (state.form.canvasSpaceDrag && !spaceDown.current)
            ) {
              return
            }
            panDrag.current = {
              x: panX,
              y: panY,
              clientX: event.clientX,
              clientY: event.clientY,
              owner: owner(),
            }
            event.currentTarget.setPointerCapture?.(event.pointerId)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              field('linkFrom', '')
              drag.current = null
              setNodeMenu(null)
              return
            }
            if (
              event.target instanceof HTMLElement &&
              event.target.closest('input,textarea,select,button')
            ) {
              return
            }
            if (event.key === ' ') {
              event.preventDefault()
              spaceDown.current = true
              return
            }
            if (event.ctrlKey || event.metaKey) {
              const key = event.key.toLowerCase()
              if (key === 'z' || key === 'y') {
                event.preventDefault()
                restoreEdit(key === 'y' || event.shiftKey ? 'future' : 'past')
                return
              }
              if (key === 'c') {
                event.preventDefault()
                void copyNode()
                return
              }
              if (key === 'v') {
                event.preventDefault()
                void pasteNodes()
                return
              }
            }
            if (
              activeNode &&
              ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(
                event.key
              )
            ) {
              event.preventDefault()
              const deltas: Record<string, { x: number; y: number }> = {
                ArrowRight: { x: 10, y: 0 },
                ArrowLeft: { x: -10, y: 0 },
                ArrowDown: { x: 0, y: 10 },
                ArrowUp: { x: 0, y: -10 },
              }
              const delta = deltas[event.key]
              editNode(activeNode.id, {
                x: Math.max(0, activeNode.x + delta.x),
                y: Math.max(0, activeNode.y + delta.y),
              })
            }
            if (
              activeNode &&
              (event.key === 'Delete' || event.key === 'Backspace')
            ) {
              event.preventDefault()
              removeNode(activeNode.id)
            }
          }}
          onPointerMove={(event) => {
            const panning = panDrag.current,
              current = latest.current
            if (panning && panning.owner === owner()) {
              panTo(
                panning.x + event.clientX - panning.clientX,
                panning.y + event.clientY - panning.clientY
              )
              return
            }
            const moving = drag.current
            if (!moving || moving.canvasId !== current.activeCanvasId) return
            const position = (value: number) =>
              Math.max(
                0,
                Math.min(
                  CANVAS_LOCAL_LIMITS.coordinate,
                  current.state.form.canvasSnap
                    ? Math.round(value / 20) * 20
                    : value
                )
              )
            patch({
              nodes: current.state.nodes.map((node) =>
                node.id === moving.id
                  ? {
                      ...node,
                      x: position(
                        moving.x +
                          (event.clientX - moving.clientX) / (zoom / 100)
                      ),
                      y: position(
                        moving.y +
                          (event.clientY - moving.clientY) / (zoom / 100)
                      ),
                    }
                  : node
              ),
            })
          }}
          onPointerUp={() => {
            drag.current = null
            panDrag.current = null
          }}
          onPointerCancel={() => {
            drag.current = null
            panDrag.current = null
          }}
        >
          <div
            className='vue-flow__viewport canvas-native-viewport'
            style={{
              width: graphWidth,
              height: graphHeight,
              transform: `translate(${panX}px,${panY}px) scale(${zoom / 100})`,
            }}
          >
            <svg
              className='vue-flow__edges canvas-native-edges'
              style={{
                width: graphWidth,
                height: graphHeight,
                overflow: 'visible',
              }}
              aria-label={label('heroWorkflowOrchestration')}
              width={graphWidth}
              height={graphHeight}
            >
              {state.edges.map((edge) => {
                const from = state.nodes.find((n) => n.id === edge.from),
                  to = state.nodes.find((n) => n.id === edge.to)
                if (!from || !to) return null
                return (
                  <path
                    key={`${edge.from}-${edge.to}`}
                    className='vue-flow__edge-path'
                    data-from={edge.from}
                    data-to={edge.to}
                    d={`M${from.x + 300},${from.y + 80} C${from.x + 380},${from.y + 80} ${to.x - 80},${to.y + 80} ${to.x},${to.y + 80}`}
                    fill='none'
                    stroke='currentColor'
                    strokeWidth='2'
                  />
                )
              })}
            </svg>
            {state.nodes.map((node) => {
              const Icon = nodeIcons[node.kind]
              let nodeScopes =
                node.stage === 'generate' ? outputScopes : inputScopes
              if (old) {
                nodeScopes =
                  node.stage === 'generate' ? oldOutputScopes : oldInputScopes
              }
              const outerNodeScope =
                node.stage === 'generate' ? '7f2f76b3' : '1a16ba41'
              const ns = {
                  ...scoped(nodeScopes[node.kind]),
                  ...(old ? scoped(outerNodeScope) : {}),
                },
                material = materials.find(
                  (item) =>
                    item.assetId === node.params?.assetId ||
                    item.id === node.params?.assetId
                )
              return (
                <div
                  key={node.id}
                  className={`vue-flow__node ${selected === node.id ? 'selected' : ''}`}
                  data-node-id={node.id}
                  style={{ transform: `translate(${node.x}px,${node.y}px)` }}
                >
                  <div
                    className={`node-shell canvas-native-node ${node.kind}-node`}
                    {...ns}
                  >
                    <Button
                      type='button'
                      className={`canvas-source-button vue-flow__handle handle-in ${linkFrom ? 'connecting' : ''}`}
                      {...ns}
                      aria-label={`${label('inputPort')}: ${nodeLabel(node)}`}
                      onClick={() => connect(node.id)}
                    />
                    <div
                      className='node-header'
                      {...ns}
                      tabIndex={0}
                      role='button'
                      aria-pressed={selected === node.id}
                      aria-label={`${label('nodeName')}: ${nodeLabel(node)}`}
                      onFocus={() => field('selectedNode', node.id)}
                      onClick={() => field('selectedNode', node.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          field('selectedNode', node.id)
                        }
                      }}
                      onPointerDown={(event) => {
                        if (pendingRun || event.button !== 0) return
                        remember()
                        field('selectedNode', node.id)
                        drag.current = {
                          id: node.id,
                          x: node.x,
                          y: node.y,
                          clientX: event.clientX,
                          clientY: event.clientY,
                          canvasId: props.activeCanvasId,
                        }
                        event.currentTarget.setPointerCapture?.(event.pointerId)
                      }}
                    >
                      <Icon size={16} />
                      <span {...ns}>{nodeLabel(node)}</span>
                    </div>
                    <div className='node-body' {...ns}>
                      {props.renderNodeBody ? (
                        props.renderNodeBody(node, (changes) =>
                          editNode(node.id, changes)
                        )
                      ) : (
                        <>
                          {node.kind === 'text' ? (
                            <Textarea
                              readOnly={pendingRun}
                              {...ns}
                              className='node-textarea'
                              aria-label={`${label('nodeContent')}: ${nodeLabel(node)}`}
                              value={node.text}
                              onChange={(event) =>
                                editNode(node.id, { text: event.target.value })
                              }
                            />
                          ) : (
                            <>
                              <select
                                disabled={pendingRun}
                                aria-label={`${label('selectMaterial')}: ${nodeLabel(node)}`}
                                value={node.params?.assetId || ''}
                                onChange={(event) =>
                                  editNode(node.id, {
                                    params: {
                                      ...node.params,
                                      assetId: event.target.value,
                                    },
                                  })
                                }
                              >
                                <option value=''>{label('noMaterial')}</option>
                                {materials
                                  .filter((item) => item.kind === node.kind)
                                  .map((item) => (
                                    <option
                                      key={item.id}
                                      value={item.assetId || item.id}
                                    >
                                      {item.name}
                                    </option>
                                  ))}
                              </select>
                              {material?.url && node.kind === 'image' && (
                                <img src={material.url} alt={material.name} />
                              )}
                              {material?.url && node.kind === 'video' && (
                                <video controls src={material.url} />
                              )}
                              {material?.url && node.kind === 'audio' && (
                                <audio controls src={material.url} />
                              )}
                              <Textarea
                                readOnly={pendingRun}
                                {...ns}
                                aria-label={`${label('nodeContent')}: ${nodeLabel(node)}`}
                                value={node.text}
                                onChange={(event) =>
                                  editNode(node.id, {
                                    text: event.target.value,
                                  })
                                }
                              />
                            </>
                          )}
                          {state.outputs
                            .filter((output) => output.nodeId === node.id)
                            .map((output) => (
                              <div
                                className='canvas-node-result'
                                key={output.id}
                              >
                                {output.kind === 'text' && (
                                  <pre>{output.text}</pre>
                                )}
                                {output.kind === 'image' && (
                                  <img
                                    src={output.url}
                                    alt={label('localBoundary')}
                                  />
                                )}
                                {output.kind === 'video' && (
                                  <video controls src={output.url} />
                                )}
                                {output.kind === 'audio' && (
                                  <audio controls src={output.url} />
                                )}
                                {!['text', 'image', 'video', 'audio'].includes(
                                  output.kind
                                ) && <p>{output.text}</p>}
                              </div>
                            ))}
                        </>
                      )}
                      <div className='canvas-node-actions'>
                        {!props.renderNodeBody && (
                          <Button
                            disabled={pendingRun}
                            className='canvas-source-button'
                            onClick={() => runNode(node)}
                          >
                            <Play size={14} />
                            {label('graphRun')}
                          </Button>
                        )}
                        <Button
                          disabled={pendingRun}
                          className='canvas-source-button'
                          aria-label={`${label('graphDelete')}: ${nodeLabel(node)}`}
                          onClick={() => removeNode(node.id)}
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </div>
                    <Button
                      type='button'
                      className={`canvas-source-button vue-flow__handle handle-out ${linkFrom === node.id ? 'selected' : ''}`}
                      {...ns}
                      aria-label={`${label('outputPort')}: ${nodeLabel(node)}`}
                      aria-pressed={linkFrom === node.id}
                      onClick={() =>
                        field('linkFrom', linkFrom === node.id ? '' : node.id)
                      }
                    />
                  </div>
                </div>
              )
            })}
          </div>
          {!state.nodes.length && (
            <div className='canvas-empty' {...graphScope}>
              <Grid3X3 size={48} />
              <h2 {...graphScope}>{label('graphCanvasEmpty')}</h2>
              <p {...graphScope}>{label('graphEmptyCanvasHint')}</p>
            </div>
          )}
        </div>
        <div className='bottom-dock' {...graphScope}>
          <div className='bottom-bar' {...graphScope}>
            <Button
              className='canvas-source-button bar-btn'
              {...graphScope}
              aria-expanded={nodeMenu === 'input'}
              onClick={() => setNodeMenu(nodeMenu === 'input' ? null : 'input')}
            >
              <Plus size={16} />
              <span {...graphScope}>{label('graphInputModule')}</span>
            </Button>
            <Button
              className='canvas-source-button bar-btn'
              {...graphScope}
              aria-expanded={nodeMenu === 'generate'}
              onClick={() =>
                setNodeMenu(nodeMenu === 'generate' ? null : 'generate')
              }
            >
              <WandSparkles size={16} />
              <span {...graphScope}>{label('graphOutputModule')}</span>
            </Button>
            <Button
              className='canvas-source-button bar-btn'
              {...graphScope}
              onClick={props.onOpenUpload}
            >
              <Upload size={16} />
              <span {...graphScope}>{label('graphUpload')}</span>
            </Button>
            <Button
              className='canvas-source-button bar-btn'
              {...graphScope}
              onClick={props.onOpenAssets}
            >
              <FolderOpen size={16} />
              <span {...graphScope}>{label('graphAssets')}</span>
            </Button>
            <Button
              className='canvas-source-button bar-btn'
              {...graphScope}
              onClick={() => {
                patch({
                  nodes: state.nodes.map((node, index) => ({
                    ...node,
                    x: 80 + (index % 3) * 360,
                    y: 100 + Math.floor(index / 3) * 300,
                  })),
                })
              }}
            >
              <Grid3X3 size={16} />
              <span {...graphScope}>{label('graphAutoArrange')}</span>
            </Button>
            <div
              className={old ? 'bar-section zoom-control' : 'zoom-controls'}
              {...graphScope}
            >
              <Button
                className='canvas-source-button'
                aria-label={label('graphZoomOut')}
                onClick={() => field('zoom', Math.max(25, zoom - zoomStep))}
              >
                <Minus size={16} />
              </Button>
              <span className={old ? 'zoom-pct' : undefined} {...graphScope}>
                {zoom}%
              </span>
              <Button
                className='canvas-source-button'
                aria-label={label('graphZoomIn')}
                onClick={() => field('zoom', Math.min(200, zoom + zoomStep))}
              >
                <Plus size={16} />
              </Button>
              <Button
                className='canvas-source-button'
                aria-label={label('graphAdaptive')}
                onClick={fit}
              >
                <Maximize size={16} />
              </Button>
            </div>
            <Button
              className='canvas-source-button bar-btn'
              {...graphScope}
              disabled={pendingRun || !props.onOpenSourceImport}
              onClick={props.onOpenSourceImport}
            >
              <Upload size={16} />
              <span {...graphScope}>
                {t('agent.canvas.huaBu.huaBu.importCanvas')}
              </span>
            </Button>
            <Button
              className='canvas-source-button bar-btn'
              {...graphScope}
              disabled={reading || pendingRun}
              aria-label={label('localImport')}
              onClick={() => fileInput.current?.click()}
            >
              <Upload size={16} />
              <span {...graphScope}>{label('localImport')}</span>
            </Button>
            <Button
              className='canvas-source-button bar-btn'
              {...graphScope}
              aria-label={label('localExport')}
              onClick={() => {
                try {
                  const text = canvasLocalJSON(state)
                  parseCanvasLocalJSON(text, materials)
                  downloadText(text, 'canvas-local.json', 'application/json')
                } catch {
                  setNotice(label('invalidJson'))
                }
              }}
            >
              <Download size={16} />
              <span {...graphScope}>{label('localExport')}</span>
            </Button>
            <Button
              className='canvas-source-button bar-btn'
              {...graphScope}
              aria-label={label('localCopy')}
              disabled={!activeNode}
              onClick={() => void copyNode()}
            >
              <Copy size={16} />
              <span {...graphScope}>{label('localCopy')}</span>
            </Button>
            <Button
              className='canvas-source-button bar-btn'
              {...graphScope}
              aria-label={label('localPaste')}
              disabled={reading || pendingRun}
              onClick={() => void pasteNodes()}
            >
              <ClipboardPaste size={16} />
              <span {...graphScope}>{label('localPaste')}</span>
            </Button>
            {props.onSelectCanvasHistory && (
              <Button
                className='canvas-source-button bar-btn'
                {...graphScope}
                aria-label={label('localVersions')}
                onClick={() => setShowVersions(true)}
              >
                <History size={16} />
                <span {...graphScope}>{label('localVersions')}</span>
              </Button>
            )}
            <Button
              className='canvas-source-button bar-btn'
              {...graphScope}
              aria-label={label('settingsGlobalModelConfiguration')}
              onClick={openConfig}
            >
              <Settings2 size={16} />
            </Button>
            <div className='bar-section history-section' {...graphScope}>
              <Button
                className='canvas-source-button bar-btn history-btn'
                {...graphScope}
                aria-label={label('graphUndoTitle')}
                disabled={!edits.current.past.length}
                onClick={() => restoreEdit('past')}
              >
                <Undo2 size={15} />
              </Button>
              <Button
                className='canvas-source-button bar-btn history-btn'
                {...graphScope}
                aria-label={label('graphRedoTitle')}
                disabled={!edits.current.future.length}
                onClick={() => restoreEdit('future')}
              >
                <Redo2 size={15} />
              </Button>
            </div>
            <Button
              className='canvas-source-button bar-btn save-btn'
              {...graphScope}
              onClick={save}
            >
              <Check size={16} />
              <span {...graphScope}>{label('graphSaveCanvas')}</span>
            </Button>
          </div>
          {nodeMenu && (
            <div
              className='canvas-node-menu'
              role='menu'
              aria-label={label('addNode')}
            >
              {kinds.map((kind) => (
                <Button
                  type='button'
                  role='menuitem'
                  className='canvas-source-button'
                  key={kind}
                  onClick={() => addNode(kind, nodeMenu)}
                >
                  {createElement(nodeIcons[kind], { size: 16 })}
                  {label(
                    nodeMenu === 'generate'
                      ? outputLabels[kind]
                      : inputLabels[kind]
                  )}
                </Button>
              ))}
            </div>
          )}
        </div>
        <p className='canvas-local-boundary'>{label('localBoundary')}</p>
        {state.form.canvasTutorialTips !== false && (
          <p className='canvas-graph-help'>{label('graphHelp')}</p>
        )}
        {notice && (
          <p role='status' className='canvas-notice'>
            {notice}
          </p>
        )}
      </div>
    </div>
  )
  const showCreate = old && creating
  const showGraph = !showCreate && view === 'canvas' && !!props.activeCanvasId
  return (
    <div
      className={`canvas-source-host ${state.form.canvasReduceEffects ? 'canvas-reduce-effects' : ''}`}
      data-source-agent={id}
    >
      <S className='canvas-container'>
        <S className='canvas-workspace'>
          {directory}
          {showCreate && oldCreate}
          {showGraph && graph}
          {!showCreate && !showGraph && (
            <>
              <S className='beijing' aria-hidden='true'>
                <S className='gradient-flow' />
                <S className='gradient-orb orb-1' />
                <S className='gradient-orb orb-2' />
                <S className='gradient-orb orb-3' />
                <S className='grid-lines' />
                <S className='particles'>
                  {Array.from({ length: 30 }, (_, i) => (
                    <S
                      key={i}
                      className='particle'
                      style={{
                        left: `${(i * 37 + 7) % 100}%`,
                        top: `${(i * 19 + 11) % 100}%`,
                        width: `${2 + (i % 3)}px`,
                        height: `${2 + (i % 3)}px`,
                        animationDelay: `${i % 20}s`,
                      }}
                    />
                  ))}
                </S>
                <svg
                  className='connection-lines'
                  {...scope}
                  viewBox='0 0 100 100'
                  preserveAspectRatio='none'
                >
                  <path
                    className='conn-line'
                    {...scope}
                    d='M10,90 Q30,40 90,20'
                  />
                  <path
                    className='conn-line delay-1'
                    {...scope}
                    d='M0,50 Q50,30 100,60'
                  />
                  <path
                    className='conn-line delay-2'
                    {...scope}
                    d='M20,100 Q60,60 80,10'
                  />
                </svg>
              </S>
              <S className='content-wrapper'>
                <S className='hero-section'>
                  <S className='hero-top'>
                    <S className='logo-container'>
                      <S className='logo-orbit'>
                        {[1, 2, 3].map((n) => (
                          <S key={n} className={`orbit-dot dot-${n}`} />
                        ))}
                      </S>
                      <S className='logo-glow' />
                      <S className='logo-core'>
                        <img
                          {...scope}
                          src='/llm-demo/source/wuxianhuabu.svg'
                          alt={label('heroInfiniteCanvas')}
                        />
                      </S>
                    </S>
                    <S className='title-area'>
                      <S className='title-badge'>
                        <S as='span' className='badge-dot' />
                        <S as='span'>
                          {label(
                            'heroCreativityHasNoBoundariesAndInspirationIsUnlimit'
                          )}
                        </S>
                      </S>
                      <S as='h1' className='hero-title'>
                        {label('heroInfiniteCanvas')}
                      </S>
                    </S>
                  </S>
                  <S as='p' className='hero-tagline'>
                    {(
                      [
                        ['heroInfiniteSpace', Sparkles],
                        ['heroAiDrivenCreation', Zap],
                        ['heroMultimodalFusion', Layers],
                        ['heroWorkflowOrchestration', Workflow],
                      ] as const
                    ).map(([key, Icon]) => (
                      <S as='span' className='tag-item' key={key}>
                        <S as='span' className='tag-icon'>
                          <Icon size={16} {...scope} />
                        </S>
                        <S as='span'>{label(key)}</S>
                      </S>
                    ))}
                  </S>
                </S>
                <S className='capabilities-section'>
                  <S className='capabilities-inner'>
                    <S className='ability-grid'>
                      {features.map(([key, sub, , Icon], i) => (
                        <Button
                          type='button'
                          key={key}
                          className={`canvas-source-button ability-card color-${i} ${feature === i ? 'active-card' : ''}`}
                          {...scope}
                          aria-pressed={feature === i}
                          onMouseEnter={() => chooseFeature(i)}
                          onFocus={() => chooseFeature(i)}
                          onClick={() => chooseFeature(i)}
                        >
                          <S className={`ability-border border-${i}`} />
                          <S className='ability-icon-wrap'>
                            <S className={`ability-icon-bg bg-${i}`} />
                            <S className={`ability-icon icon-${i}`}>
                              <Icon size={22} {...scope} />
                            </S>
                          </S>
                          <S className='ability-text'>
                            <S as='span' className='ability-title'>
                              {label(key)}
                            </S>
                            <S as='span' className='ability-brief'>
                              {label(sub)}
                            </S>
                          </S>
                          <S
                            className={`ability-arrow ${feature === i ? 'show' : ''}`}
                          >
                            <ArrowRight size={16} {...scope} />
                          </S>
                        </Button>
                      ))}
                    </S>
                    <S className='showcase-area'>
                      <S
                        className={`showcase-card ${phase === 'typing' || phase === 'holding' ? 'showing' : phase}`}
                      >
                        <S className={`card-glow glow-${feature}`} />
                        <S className={`card-border-line border-${feature}`} />
                        <S className='card-top-bar'>
                          <S className={`card-step-badge badge-${feature}`}>
                            <S as='span'>
                              {String(feature + 1).padStart(2, '0')}
                            </S>
                          </S>
                          <S className='card-mode-tag'>
                            <S as='span' className='mode-dot' />
                            {label('heroInfiniteSpace')}
                          </S>
                        </S>
                        <S className='showcase-inner'>
                          <S className={`feature-icon-area area-${feature}`}>
                            <S className={`icon-bg bg-${feature}`} />
                            <S className={`feature-icon icon-${feature}`}>
                              <FeatureIcon size={35} {...scope} />
                            </S>
                          </S>
                          <S className='feature-info'>
                            <S as='h3'>{label(titleKey)}</S>
                            <S
                              as='p'
                              className='feature-desc'
                              aria-hidden='true'
                            >
                              <S as='span' className='typing-desc'>
                                {reduced || paused
                                  ? description
                                  : description.slice(0, typed)}
                                <S as='span' className='desc-cursor'>
                                  |
                                </S>
                              </S>
                            </S>
                            <span className='sr-only'>{description}</span>
                            <S className='feature-tags'>
                              {featureTags[feature].map((tag) => (
                                <S
                                  as='span'
                                  className={`f-tag tag-${feature}`}
                                  key={tag}
                                >
                                  {t(
                                    `agent.canvas.canvas.featureTags.${tag}` as CanvasMessageKey
                                  )}
                                </S>
                              ))}
                            </S>
                          </S>
                        </S>
                      </S>
                      <S className='progress-dots'>
                        {features.map(([title], i) => (
                          <Button
                            key={title}
                            type='button'
                            {...scope}
                            className={`canvas-source-button p-dot dot-color-${i} ${i === feature ? 'active' : ''} ${i < feature ? 'passed' : ''}`}
                            aria-label={label(features[i][0])}
                            aria-pressed={i === feature}
                            onClick={() => chooseFeature(i)}
                          />
                        ))}
                      </S>
                    </S>
                  </S>
                </S>
                <S className='cta-section'>
                  <S className='cta-inner'>
                    <Button
                      type='button'
                      className='canvas-source-button cta-btn cta-btn-active'
                      {...scope}
                      onClick={openCreate}
                    >
                      <S className='cta-btn-glow' />
                      <S className='cta-btn-content'>
                        <S className='cta-btn-icon'>
                          <img
                            src='/llm-demo/source/wuxianhuabu.svg'
                            alt=''
                            {...scope}
                          />
                        </S>
                        <S className='cta-btn-text'>
                          <S as='span' className='cta-btn-main'>
                            {label('heroNewCanvas')}
                          </S>
                          <S as='span' className='cta-btn-sub'>
                            {label('heroOpenUpYourUnlimitedCreativeSpace')}
                          </S>
                        </S>
                        <S className='cta-btn-status cta-btn-status-ready'>
                          <S
                            as='span'
                            className='cta-status-dot cta-dot-ready'
                          />
                          <S as='span'>{label('heroTryItNow')}</S>
                        </S>
                      </S>
                      <S className='cta-btn-shine' />
                    </Button>
                  </S>
                </S>
              </S>
              <div className='canvas-local-boundary'>
                {label('localBoundary')}
              </div>
              <div className='canvas-view-actions'>
                {sourceButton(
                  label(paused ? 'resumeAnimation' : 'pauseAnimation'),
                  () => setPaused(!paused),
                  'canvas-small-control'
                )}
                {sourceButton(
                  label('heroHowToPlay'),
                  () => setHelp(true),
                  'canvas-small-control'
                )}
              </div>
            </>
          )}
          <Button
            type='button'
            className='canvas-source-button global-config-btn'
            {...scope}
            title={label('heroModelConfigurationCommonToAllCanvases')}
            aria-label={label('heroModelConfigurationCommonToAllCanvases')}
            onClick={openConfig}
          >
            <Settings2 size={old ? 15 : 16} />
          </Button>
        </S>
      </S>
      {!old && (
        <BaseDialog.Root open={creating} onOpenChange={setCreating}>
          <BaseDialog.Portal>
            <BaseDialog.Backdrop className='dialog-overlay' {...cs}>
              <BaseDialog.Popup className='dialog-box' {...cs}>
                <div className='dialog-header' {...cs}>
                  <BaseDialog.Title className='dialog-title' {...cs}>
                    {label('createCreateNewCanvas')}
                  </BaseDialog.Title>
                  <BaseDialog.Close
                    render={
                      <Button
                        className='canvas-source-button close-btn'
                        {...cs}
                        aria-label={label('graphClose')}
                      />
                    }
                  >
                    <X size={18} />
                  </BaseDialog.Close>
                </div>
                <div className='dialog-body' {...cs}>
                  {nameInput}
                  <div className='create-type-section' {...cs}>
                    <h3 {...cs}>{label('createCreateType')}</h3>
                    <div className='type-options' {...cs}>
                      {(['blank', 'template'] as const).map((type) => (
                        <Button
                          type='button'
                          key={type}
                          className={`canvas-source-button type-card ${createType === type ? 'selected' : ''}`}
                          {...cs}
                          aria-pressed={createType === type}
                          onClick={() => {
                            setCreateType(type)
                            setTemplate(type === 'blank' ? 'blank' : 'image')
                          }}
                        >
                          {type === 'blank' ? <Plus /> : <Grid3X3 />}
                          <span {...cs}>
                            {label(
                              type === 'blank'
                                ? 'createBlankCanvas'
                                : 'createSystemTemplate'
                            )}
                          </span>
                          <small {...cs}>
                            {label(
                              type === 'blank'
                                ? 'createBlankCanvasDesc'
                                : 'createSystemTemplateDesc'
                            )}
                          </small>
                        </Button>
                      ))}
                    </div>
                  </div>
                  {createType === 'template' && templateList}
                  <p className='canvas-dialog-local'>
                    {label('localBoundary')}
                  </p>
                </div>
                <div className='dialog-footer' {...cs}>
                  <Button
                    type='button'
                    className='canvas-source-button btn-cancel'
                    {...cs}
                    onClick={() => setCreating(false)}
                  >
                    {label('cancel')}
                  </Button>
                  <Button
                    type='button'
                    className='canvas-source-button btn-confirm'
                    {...cs}
                    disabled={!name.trim()}
                    onClick={() => create()}
                  >
                    {label('createConfirmCreate')}
                  </Button>
                </div>
              </BaseDialog.Popup>
            </BaseDialog.Backdrop>
          </BaseDialog.Portal>
        </BaseDialog.Root>
      )}
      <Dialog
        open={!!rename}
        onOpenChange={(open) => {
          if (!open) setRename(null)
        }}
        title={label('rename')}
      >
        <Input
          aria-label={label('createCanvasName')}
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button
          disabled={!name.trim()}
          onClick={() => {
            if (rename) props.onRenameCanvas(rename.id, name.trim())
            setRename(null)
          }}
        >
          {label('save')}
        </Button>
      </Dialog>
      <Dialog
        open={!!remove}
        onOpenChange={(open) => {
          if (!open) setRemove(null)
        }}
        title={label('directoryDeleteCanvas')}
      >
        <p>
          {label('directoryAreYouSureYouWantToDeleteThisCanvasAllAssociated')}
        </p>
        <Button
          onClick={() => {
            if (remove) {
              props.onDeleteCanvas(remove.id)
              if (remove.id === props.activeCanvasId) setView('home')
            }
            setRemove(null)
          }}
        >
          {label('directoryDeleteCanvas')}
        </Button>
        <Button onClick={() => setRemove(null)}>{label('cancel')}</Button>
      </Dialog>
      <Dialog open={help} onOpenChange={setHelp} title={label('heroHowToPlay')}>
        <p>{label('graphHelp')}</p>
        <p>{label('localBoundary')}</p>
      </Dialog>
      <Dialog
        open={!!pendingImport}
        onOpenChange={(open) => {
          if (!open) setPendingImport(null)
        }}
        title={label('applyGraph')}
      >
        <p>{label(pendingImport?.append ? 'appendGraph' : 'replaceGraph')}</p>
        <p>{label('jsonLimits')}</p>
        <Button onClick={applyImport}>{label('applyGraph')}</Button>
        <Button onClick={() => setPendingImport(null)}>
          {label('cancel')}
        </Button>
      </Dialog>
      <Dialog
        open={showVersions}
        onOpenChange={setShowVersions}
        title={label('localVersions')}
      >
        <div className='canvas-version-list'>
          {props.canvasHistory?.length ? (
            props.canvasHistory.map((run) => (
              <Button
                key={run.id}
                className='canvas-version-row'
                aria-pressed={props.activeHistoryId === run.id}
                onClick={() => {
                  props.onSelectCanvasHistory?.(run.id)
                  setShowVersions(false)
                }}
              >
                <span>{run.name}</span>
                <time>
                  {new Date(run.createdAt).toLocaleString(
                    toIntlLocale(language)
                  )}
                </time>
              </Button>
            ))
          ) : (
            <p>{label('emptyVersions')}</p>
          )}
        </div>
      </Dialog>
      <Dialog
        open={!!move}
        onOpenChange={(open) => {
          if (!open) setMove(null)
        }}
        title={label('moveFolder')}
      >
        <label>
          {label('folderName')}
          <Input
            aria-label={label('folderName')}
            maxLength={CANVAS_LOCAL_LIMITS.folder}
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
          />
        </label>
        <Button
          onClick={() => {
            if (move) {
              props.onMoveCanvas?.(
                move.id,
                folder.trim().slice(0, CANVAS_LOCAL_LIMITS.folder)
              )
            }
            setMove(null)
          }}
        >
          {label('save')}
        </Button>
        <Button onClick={() => setMove(null)}>{label('cancel')}</Button>
      </Dialog>
      <Dialog
        open={Boolean(folderAction)}
        title={label(
          folderAction?.remove
            ? 'directoryDeleteFolder'
            : 'directoryRenameFolder'
        )}
        onOpenChange={(open) => {
          if (!open) setFolderAction(null)
        }}
      >
        <p>{label('folderGroupingNote')}</p>
        {!folderAction?.remove && (
          <Input
            aria-label={label('directoryFolderNamePlaceholder')}
            placeholder={label('directoryFolderNamePlaceholder')}
            maxLength={50}
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
          />
        )}
        <Button
          disabled={!folderAction?.remove && !folder.trim()}
          onClick={() => {
            if (!folderAction) return
            const destination = folderAction.remove
              ? ''
              : folder.trim().slice(0, 50)
            for (const canvas of props.canvases) {
              if (canvas.folder === folderAction.name) {
                props.onMoveCanvas?.(canvas.id, destination)
              }
            }
            setFolderFilter(destination || null)
            setFolderAction(null)
          }}
        >
          {label(folderAction?.remove ? 'directoryDeleteFolder' : 'save')}
        </Button>
        <Button variant='ghost' onClick={() => setFolderAction(null)}>
          {label('cancel')}
        </Button>
      </Dialog>
      <BaseDialog.Root open={config} onOpenChange={setConfig}>
        <BaseDialog.Portal>
          <BaseDialog.Backdrop className='pref-overlay' {...ps}>
            <BaseDialog.Popup className='pref-panel' {...ps}>
              <div className='panel-glow' {...ps} />
              <BaseDialog.Close
                render={
                  <Button
                    className='canvas-source-button pref-close'
                    {...ps}
                    aria-label={label('graphClose')}
                  />
                }
              >
                <X size={18} />
              </BaseDialog.Close>
              <div className='pref-header' {...ps}>
                <div className='pref-icon' {...ps}>
                  <Settings2 size={24} />
                </div>
                <div className='pref-title-group' {...ps}>
                  <BaseDialog.Title render={<h3 />}>
                    {label('settingsGlobalModelConfiguration')}
                  </BaseDialog.Title>
                  <p {...ps}>
                    {label('settingsConfigureOnceCommonToAllCanvases')}
                  </p>
                </div>
              </div>
              <div className='pref-body' {...ps}>
                <p {...ps}>{label('settingsLocalNote')}</p>
                <div className='pref-card' {...ps}>
                  <div className='group-label' {...ps}>
                    <Grid3X3 size={16} />
                    <span {...ps}>{label('settingsCanvasBehavior')}</span>
                  </div>
                  {old && (
                    <div className='theme-row' {...ps}>
                      <span className='toggle-label' {...ps}>
                        {label('settingsColorTheme')}
                      </span>
                      <div className='theme-seg' {...ps}>
                        {(['system', 'dark', 'light'] as const).map((value) => (
                          <Button
                            key={value}
                            className={`canvas-source-button theme-seg-item ${theme === value ? 'selected' : ''}`}
                            {...ps}
                            aria-pressed={theme === value}
                            onClick={() => setTheme(value)}
                          >
                            {label(
                              (
                                {
                                  system: 'settingsColorThemeSystem',
                                  dark: 'settingsColorThemeDark',
                                  light: 'settingsColorThemeLight',
                                } as const
                              )[value]
                            )}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}
                  {settings.map(([key, text, initial]) => {
                    let checked = initial
                    if (typeof configForm[key] === 'boolean') {
                      checked = Boolean(configForm[key])
                    }
                    if (
                      key === 'canvasZoomRequiresCtrl' &&
                      configForm.canvasWheelPan
                    ) {
                      checked = true
                    }
                    return (
                      <div
                        key={key}
                        className={`toggle-row ${key === 'canvasZoomRequiresCtrl' && configForm.canvasWheelPan ? 'is-disabled' : ''}`}
                        {...ps}
                      >
                        <span className='toggle-label' {...ps}>
                          {label(text)}
                          {key === 'canvasWheelPan' && (
                            <em className='toggle-hint' {...ps}>
                              {label('settingsWheelPanCanvasHint')}
                            </em>
                          )}
                          {key === 'canvasSpaceDrag' && (
                            <em className='toggle-hint' {...ps}>
                              {label('settingsSpaceToDragCanvasHint')}
                            </em>
                          )}
                        </span>
                        <BaseSwitch.Root
                          className={`toggle-switch ${checked ? 'on' : ''}`}
                          {...ps}
                          aria-label={label(text)}
                          checked={checked}
                          disabled={
                            key === 'canvasZoomRequiresCtrl' &&
                            configForm.canvasWheelPan === true
                          }
                          onCheckedChange={(value) =>
                            setConfigForm((current) => ({
                              ...current,
                              [key]: value,
                            }))
                          }
                        >
                          <BaseSwitch.Thumb className='toggle-knob' {...ps} />
                        </BaseSwitch.Root>
                      </div>
                    )
                  })}
                  <label className='font-row' {...ps}>
                    <span className='toggle-label' {...ps}>
                      {label('settingsMouseWheelZoomRatio')}
                    </span>
                    <div className='number-input-wrap' {...ps}>
                      <Input
                        className='number-input'
                        {...ps}
                        type='number'
                        min={1}
                        max={50}
                        step={1}
                        aria-label={label('settingsMouseWheelZoomRatio')}
                        value={Number(configForm.canvasZoomStep) || 5}
                        onChange={(event) =>
                          setConfigForm((current) => ({
                            ...current,
                            canvasZoomStep: Math.max(
                              1,
                              Math.min(
                                50,
                                Math.round(Number(event.target.value) || 5)
                              )
                            ),
                          }))
                        }
                      />
                      <span className='number-suffix' {...ps}>
                        %
                      </span>
                    </div>
                  </label>
                  <label className='font-row' {...ps}>
                    <span className='toggle-label' {...ps}>
                      {label('settingsBaseFontSize')}
                    </span>
                    <select
                      className='pz-dropdown-trigger'
                      {...ps}
                      aria-label={label('settingsBaseFontSize')}
                      value={
                        fontSizes.includes(Number(configForm.canvasFont))
                          ? Number(configForm.canvasFont)
                          : 14
                      }
                      onChange={(event) =>
                        setConfigForm((current) => ({
                          ...current,
                          canvasFont: Number(event.target.value),
                        }))
                      }
                    >
                      {fontSizes.map((size) => (
                        <option key={size} value={size}>
                          {size}px
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {(['chat', 'image', 'video', 'audio'] as const).map((kind) => (
                  <label className='canvas-model-field' key={kind}>
                    {label(
                      kind === 'chat' ? 'textGeneration' : outputLabels[kind]
                    )}
                    <select
                      aria-label={label(
                        kind === 'chat' ? 'textGeneration' : outputLabels[kind]
                      )}
                      value={String(configForm[`model.${kind}`] || '')}
                      onChange={(event) =>
                        setConfigForm((current) => ({
                          ...current,
                          [`model.${kind}`]: event.target.value,
                        }))
                      }
                    >
                      <option value=''>—</option>
                      {MODELS.filter((model) => model.category === kind).map(
                        (model) => (
                          <option key={model.id} value={model.id}>
                            {model.name}
                          </option>
                        )
                      )}
                    </select>
                  </label>
                ))}
              </div>
              <div className='pref-footer' {...ps}>
                <Button
                  disabled={pendingRun}
                  className='canvas-source-button pref-save'
                  {...ps}
                  onClick={() => {
                    patch({ form: { ...state.form, ...configForm } })
                    setConfig(false)
                    setNotice(label('localSaved'))
                  }}
                >
                  {label('save')}
                </Button>
                <Button
                  className='canvas-source-button'
                  {...ps}
                  onClick={() => setConfig(false)}
                >
                  {label('cancel')}
                </Button>
              </div>
            </BaseDialog.Popup>
          </BaseDialog.Backdrop>
        </BaseDialog.Portal>
      </BaseDialog.Root>
    </div>
  )
}
