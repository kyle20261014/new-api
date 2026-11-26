import { useEffect, useRef, useState } from 'react'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'

import { FIXTURES } from '../../data/artifacts'
import { MODELS } from '../../data/catalog'
import {
  independentInitial,
  independentError,
  independentTaskResult,
  isSourceIndependentAgentId,
  isSourceIndependentSnapshot,
  runStillOwned,
  type SourceIndependentSnapshot,
  type SourceIndependentAgentId,
  type IndependentOutput,
} from '../../data/source-independent-state'
import { AGENTS, agentText } from '../../data/workspaces'
import { CANVAS_KEYS } from '../../i18n/source-canvas-messages'
import { independentKey } from '../../i18n/source-independent-messages'
import {
  attachmentFromAsset,
  makeAttachment,
  REUSE_ASSET_EVENT,
} from '../../lib/asset-use'
import { newId } from '../../lib/format'
import {
  startMediaTask,
  cancelMediaTask,
  deleteAgentRunWithTasks,
} from '../../lib/task-engine'
import { useDemoStore, type AgentRun } from '../../store'
import type { AssetRecord, AttachmentRef } from '../../types'
import { useT } from '../common'
import { Dialog } from '../dialog'
import {
  avatarMaterialRole,
  avatarUploadSlots,
  withAvatarMaterial,
  type AvatarMaterialRole,
} from './avatar-upload'
import { AvatarWorkspace } from './avatar-workspace'
import { cloneCanvasForImport } from './canvas-import'
import {
  CanvasImportDialog,
  type CanvasImportRequest,
} from './canvas-import-dialog'
import { CanvasNodeControls } from './canvas-node-controls'
import { canvasNodeMediaRequests } from './canvas-node-generation'
import {
  canvasNodeCanGenerate,
  canvasNodeMaterialParams,
  canvasNodeSelectedMaterials,
} from './canvas-node-helpers'
import {
  canvasDirectory,
  canvasGroupId,
  ownedCanvasRuns,
  createCanvasRun,
  selectCanvasRun,
  selectCanvasHistory,
  updateCanvasMetadata,
  deleteCanvasRuns,
} from './canvas-runs'
import { CanvasSourceWorkspace } from './canvas-workspace'
import { ProductionWorkspace } from './families'
import { frameMediaRequests } from './frame-generation'
import { legacyNodeGenerationPlans } from './legacy-node-generation'
import { LegacyNodeWorkspace } from './legacy-node-workspace'
import {
  validateIndependentFile,
  renderIndependentImage,
  textOutputs,
} from './local-results'
import { manjuS2MediaRequests } from './manju-s2-generation'
import { ManjuS2Workspace } from './manju-s2-workspace'
import { MediaEditWorkspace } from './media-edit-workspace'
import { MultiModelWorkspace } from './multi-model-workspace'
import { MultiframeWorkspace } from './multiframe-workspace'
import { MusicWorkspace } from './music-workspace'
import { oldManjuVideoRequests } from './old-manju-generation'
import { OldManjuWorkspace } from './old-manju-workspace'
import { ProductStudioWorkspace } from './product-studio-workspace'
import { ProjectDirectory } from './project-directory'
import {
  remixMediaRequests,
  withRemixMaterial,
  type RemixImportSlot,
} from './remix-generation'
import { remixReference } from './remix-helper'
import { RemixWorkspace } from './remix-workspace'
import { StoryWorkspace } from './story-workspace'
import { videoS2MediaRequests } from './video-s2-generation'
import { VideoS2Workspace } from './video-s2-workspace'

import '../../source-independent-source.css'
import '../../source-independent-workspace.css'

const BROWSER_SESSION = newId('independent-session')
export interface IndependentFamilyProps {
  id: SourceIndependentAgentId
  state: SourceIndependentSnapshot
  patch: (patch: Partial<SourceIndependentSnapshot>) => void
  field: (key: string, value: string | number | boolean) => void
  materials: AttachmentRef[]
  runStatus?: AgentRun['status']
  onRequestGenerate: (kind?: 'image' | 'video' | 'audio') => void
}
function resolveMaterials(
  materials: AttachmentRef[],
  assets: AssetRecord[]
): AttachmentRef[] {
  return materials.flatMap((material) => {
    const asset = assets.find((a) => a.id === material.assetId)
    if (asset?.url) {
      return [
        {
          ...attachmentFromAsset(asset),
          id: material.id,
          duration: material.duration,
        },
      ]
    }
    if (material.url && !material.url.startsWith('blob:')) return [material]
    return []
  })
}
export function SourceIndependentWorkspace(props: {
  agentId: string
  onOpenAssets: () => void
}) {
  if (!isSourceIndependentAgentId(props.agentId)) return null
  return (
    <IndependentSession
      key={props.agentId}
      agentId={props.agentId}
      onOpenAssets={props.onOpenAssets}
    />
  )
}
function IndependentSession(props: {
  agentId: SourceIndependentAgentId
  onOpenAssets: () => void
}) {
  const { t, language } = useT()
  const runs = useDemoStore((s) => s.agentRuns)
  const selectedId = useDemoStore((s) => s.activeAgentRunId)
  const assets = useDemoStore((s) => s.assets)
  const epoch = useDemoStore((s) => s.epoch)
  const selectedRecord = runs.find(
    (r) => r.id === selectedId && r.agentId === props.agentId
  )
  const run =
    selectedRecord && isSourceIndependentSnapshot(selectedRecord.independent)
      ? selectedRecord
      : undefined
  const invalidSnapshot =
    selectedRecord?.independent !== undefined &&
    !isSourceIndependentSnapshot(selectedRecord.independent)
  const [draft, setDraft] = useState(() => independentInitial(props.agentId))
  const [error, setError] = useState('')
  const [history, setHistory] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [sourceImport, setSourceImport] = useState(false)
  const [pendingCanvasImport, setPendingCanvasImport] = useState<{
    ownerKey: string
    graph: ReturnType<typeof cloneCanvasForImport>
  } | null>(null)
  const uploadPending = useRef(false)
  const uploadRole = useRef<AvatarMaterialRole | undefined>(undefined)
  const nodeTransfer = useRef<
    | { nodeId: string; kind: AttachmentRef['kind']; ownerKey: string }
    | undefined
  >(undefined)
  const generation = useRef(0)
  const fileRef = useRef<HTMLInputElement>(null)
  const state = run?.independent ?? draft
  const current = useRef({ state, runId: run?.id, agentId: props.agentId })
  current.current = { state, runId: run?.id, agentId: props.agentId }
  const name = AGENTS.find((a) => a.id === props.agentId)
  const text = name
    ? agentText(name, language)
    : { name: props.agentId, description: '' }
  const materials = resolveMaterials(state.materials, assets)
  const activeCanvasId =
    run && props.agentId.startsWith('wuxianhuabu')
      ? canvasGroupId(run)
      : undefined
  const canvasOwnerKey = JSON.stringify([
    props.agentId,
    activeCanvasId ?? null,
    selectedId,
    epoch,
  ])
  const nodeOwnerKey = JSON.stringify([props.agentId, selectedId, epoch])
  const ownedNode = (key: string, nodeId: string) => {
    const store = useDemoStore.getState()
    const owner = store.agentRuns.find(
      (item) =>
        item.id === store.activeAgentRunId && item.agentId === props.agentId
    )
    return store.activeAgentId === props.agentId &&
      owner?.status !== 'pending' &&
      isSourceIndependentSnapshot(owner?.independent) &&
      key ===
        JSON.stringify([props.agentId, store.activeAgentRunId, store.epoch])
      ? owner.independent.nodes.find((node) => node.id === nodeId)
      : undefined
  }
  const isPendingRun = () =>
    useDemoStore
      .getState()
      .agentRuns.some(
        (item) =>
          item.id === current.current.runId &&
          item.agentId === props.agentId &&
          item.status === 'pending'
      )
  const patch = (value: Partial<SourceIndependentSnapshot>) => {
    // ponytail: submitted snapshots stay read-only; merge per-node edits if concurrent editing is needed.
    if (isPendingRun()) return
    const latest = current.current
    const next = { ...latest.state, ...value }
    current.current = { ...latest, state: next }
    if (latest.runId) {
      const target = useDemoStore
        .getState()
        .agentRuns.find((r) => r.id === latest.runId)
      if (runStillOwned(target, latest.runId, props.agentId)) {
        useDemoStore
          .getState()
          .updateAgentRun(latest.runId, { independent: next })
      }
    } else setDraft(next)
    setError('')
  }
  const field = (key: string, value: string | number | boolean) =>
    patch({ form: { ...current.current.state.form, [key]: value } })
  const transferIsCurrent = (
    token: number,
    selection: string | null,
    epoch: number
  ) => {
    const store = useDemoStore.getState()
    return (
      token === generation.current &&
      store.activeAgentRunId === selection &&
      store.epoch === epoch &&
      store.activeAgentId === props.agentId
    )
  }
  const captureUploadRole = () => {
    uploadRole.current =
      props.agentId === 'shuziren'
        ? avatarMaterialRole(current.current.state.form)
        : undefined
  }
  const openUpload = () => {
    if (uploadPending.current || isPendingRun()) return
    nodeTransfer.current = undefined
    captureUploadRole()
    if (fileRef.current) {
      fileRef.current.accept =
        props.agentId === 'shuziren'
          ? 'image/png,image/jpeg,image/webp'
          : acceptedKinds(props.agentId)
              .map((kind) => `${kind}/*`)
              .join(',')
    }
    fileRef.current?.click()
  }
  const openAssets = () => {
    if (uploadPending.current || isPendingRun()) return
    nodeTransfer.current = undefined
    captureUploadRole()
    props.onOpenAssets()
  }
  const openNodeMaterial = (
    nodeId: string,
    kind: AttachmentRef['kind'],
    picker: 'upload' | 'assets'
  ) => {
    if (uploadPending.current || !ownedNode(nodeOwnerKey, nodeId)) return
    if (picker === 'upload') openUpload()
    else openAssets()
    nodeTransfer.current = { nodeId, kind, ownerKey: nodeOwnerKey }
    if (picker === 'upload' && fileRef.current) {
      fileRef.current.accept =
        kind === 'document' ? '.pdf,.txt,.md,.doc,.docx' : `${kind}/*`
    }
  }
  const attachNodeMaterials = (
    target: NonNullable<typeof nodeTransfer.current>,
    added: AttachmentRef[]
  ) => {
    const node = ownedNode(target.ownerKey, target.nodeId)
    if (!node || added.some((material) => material.kind !== target.kind)) return
    const latest = current.current.state
    const pool = [
      ...new Map(
        [...latest.materials, ...added].map((material) => [
          material.assetId || material.id,
          material,
        ])
      ).values(),
    ]
    const chosen = [
      ...new Map(
        [...canvasNodeSelectedMaterials(node, pool), ...added].map(
          (material) => [material.assetId || material.id, material]
        )
      ).values(),
    ]
    patch({
      materials: pool,
      nodes: latest.nodes.map((item) =>
        item.id === node.id
          ? { ...item, params: canvasNodeMaterialParams(node, chosen) }
          : item
      ),
    })
  }
  const ownsCanvasImport = (ownerKey: string) => {
    const store = useDemoStore.getState()
    const owner = ownedCanvasRuns(props.agentId, store.agentRuns).find(
      (item) => item.id === store.activeAgentRunId
    )
    return (
      !!owner &&
      store.activeAgentId === props.agentId &&
      owner.status !== 'pending' &&
      !uploadPending.current &&
      JSON.stringify([
        props.agentId,
        canvasGroupId(owner) ?? null,
        store.activeAgentRunId,
        store.epoch,
      ]) === ownerKey
    )
  }
  const requestCanvasImport = (request: CanvasImportRequest) => {
    if (!ownsCanvasImport(canvasOwnerKey)) return
    const source =
      request.kind === 'mine' && request.id !== activeCanvasId
        ? ownedCanvasRuns(props.agentId).find(
            (item) => canvasGroupId(item) === request.id
          )
        : undefined
    if (!source) {
      setError(t('sourceCanvasImport.boundary'))
      return
    }
    try {
      setPendingCanvasImport({
        ownerKey: canvasOwnerKey,
        graph: cloneCanvasForImport(source.independent),
      })
    } catch {
      setError(t('ind.invalidSnapshot'))
    }
  }
  const commitCanvasImport = (append: boolean) => {
    if (
      !pendingCanvasImport ||
      !ownsCanvasImport(pendingCanvasImport.ownerKey)
    ) {
      setPendingCanvasImport(null)
      return
    }
    const currentRun = ownedCanvasRuns(props.agentId).find(
      (item) => item.id === useDemoStore.getState().activeAgentRunId
    )
    if (!currentRun) return
    const before = currentRun.independent
    const graph = pendingCanvasImport.graph
    const nodes = append ? [...before.nodes, ...graph.nodes] : graph.nodes
    const edges = append ? [...before.edges, ...graph.edges] : graph.edges
    const available = resolveMaterials(
      graph.materials,
      useDemoStore.getState().assets
    )
    const joined = [...(append ? before.materials : []), ...available]
    const nextMaterials = [
      ...new Map(
        joined.map((material) => [material.assetId || material.id, material])
      ).values(),
    ]
    try {
      cloneCanvasForImport({
        ...before,
        nodes,
        edges,
        materials: nextMaterials,
      })
    } catch {
      setError(t('ind.invalidSnapshot'))
      setPendingCanvasImport(null)
      return
    }
    patch({
      nodes,
      edges,
      materials: nextMaterials,
      outputs: append ? before.outputs : [],
      form: {
        ...before.form,
        activeStage: '',
        requestedKind: '',
        selectedNode: '',
        linkFrom: '',
      },
    })
    setPendingCanvasImport(null)
  }
  useEffect(() => {
    generation.current++
    uploadPending.current = false
    uploadRole.current = undefined
    nodeTransfer.current = undefined
    setUploading(false)
    setError('')
    setSourceImport(false)
    setPendingCanvasImport(null)
  }, [selectedId, epoch])
  useEffect(
    () => () => {
      generation.current++
      uploadPending.current = false
    },
    []
  )
  useEffect(() => {
    const restore = () => {
      const store = useDemoStore.getState()
      for (const pending of store.agentRuns) {
        if (
          pending.agentId !== props.agentId ||
          pending.status !== 'pending' ||
          !isSourceIndependentSnapshot(pending.independent)
        ) {
          continue
        }
        if (
          pending.independent.form.browserSession &&
          pending.independent.form.browserSession !== BROWSER_SESSION &&
          !pending.independent.form.mediaTaskIds
        ) {
          store.updateAgentRun(pending.id, { status: 'error' })
          continue
        }
        if (!pending.independent.form.mediaTaskIds) continue
        const settled = independentTaskResult(
          pending.independent,
          store.tasks,
          FIXTURES,
          { id: pending.id, agentId: pending.agentId }
        )
        if (settled) {
          store.updateAgentRun(pending.id, {
            status: settled.status,
            independent: { ...pending.independent, outputs: settled.outputs },
          })
        }
      }
    }
    restore()
    return useDemoStore.subscribe(restore)
  }, [props.agentId])
  useEffect(() => {
    const receive = async (event: Event) => {
      const asset = (event as CustomEvent<AssetRecord>).detail
      if (!asset || useDemoStore.getState().activeAgentId !== props.agentId) {
        return
      }
      if (props.agentId === 'duomoxing') {
        setError(t('ind.attachmentsUnknown'))
        return
      }
      if (uploadPending.current || isPendingRun()) return
      const role = uploadRole.current
      const target = nodeTransfer.current
      if (
        target &&
        (!ownedNode(target.ownerKey, target.nodeId) ||
          asset.kind !== target.kind)
      ) {
        return
      }
      if (props.agentId === 'shuziren' && !role) return
      const allowed = acceptedKinds(props.agentId)
      if (!allowed.includes(asset.kind)) {
        setError(t('ind.fileType'))
        return
      }
      const attachment = attachmentFromAsset(asset)
      const previous = current.current.state.materials
      if (!role && !target && previous.some((m) => m.assetId === asset.id)) {
        return
      }
      if (
        !role &&
        !previous.some((material) => material.assetId === asset.id) &&
        !canAddMaterial(props.agentId, previous, attachment.kind)
      ) {
        setError(t('ind.inputLimit'))
        return
      }
      const token = ++generation.current
      const { activeAgentRunId: selection, epoch } = useDemoStore.getState()
      uploadPending.current = true
      setUploading(true)
      try {
        const response = await fetch(asset.url ?? '')
        if (!response.ok) throw new Error('ind.assetUnavailable')
        const metadata = await validateIndependentFile(
          props.agentId,
          new File([await response.blob()], asset.name, { type: asset.mime }),
          role === 'product' ? 'product' : role === 'portrait'
        )
        if (!transferIsCurrent(token, selection, epoch)) return
        const latest = current.current.state
        if (target) {
          attachNodeMaterials(target, [
            { ...attachment, duration: metadata.duration },
          ])
          return
        }
        if (props.agentId === 'baokuanfuke') {
          patch(
            withRemixMaterial(latest, {
              ...attachment,
              duration: metadata.duration,
            })
          )
          return
        }
        if (role) {
          patch(
            withAvatarMaterial(
              latest,
              { ...attachment, duration: metadata.duration },
              role
            )
          )
          return
        }
        if (
          latest.materials.some((material) => material.assetId === asset.id)
        ) {
          return
        }
        if (!canAddMaterial(props.agentId, latest.materials, attachment.kind)) {
          setError(t('ind.inputLimit'))
          return
        }
        const form = { ...latest.form }
        if (metadata.duration && props.agentId !== 'gushizhuanshipin') {
          form.duration = metadata.duration
        }
        patch({
          materials: [
            ...latest.materials,
            { ...attachment, duration: metadata.duration },
          ],
          form,
        })
      } catch (reason) {
        if (transferIsCurrent(token, selection, epoch)) {
          setError(
            t(
              independentKey(
                reason instanceof Error ? reason.message : 'ind.uploadFailed'
              )
            )
          )
        }
      } finally {
        if (token === generation.current) {
          uploadPending.current = false
          setUploading(false)
        }
      }
    }
    const listener = (event: Event) => {
      void receive(event)
    }
    window.addEventListener(REUSE_ASSET_EVENT, listener)
    return () => window.removeEventListener(REUSE_ASSET_EVENT, listener)
  })
  const upload = async (files: File[], remixSlot?: RemixImportSlot) => {
    if (uploadPending.current || isPendingRun()) return
    const role = uploadRole.current
    const target = nodeTransfer.current
    if (target && !ownedNode(target.ownerKey, target.nodeId)) return
    if (props.agentId === 'shuziren' && !role) return
    const token = ++generation.current
    const { activeAgentRunId: selection, epoch } = useDemoStore.getState()
    uploadPending.current = true
    setUploading(true)
    try {
      if (
        role &&
        files.length > avatarUploadSlots(current.current.state, role)
      ) {
        throw new Error(
          role === 'product' ? 'ind.avatarProductLimits' : 'ind.inputLimit'
        )
      }
      const added: AttachmentRef[] = []
      for (const file of files) {
        if (
          props.agentId === 'baokuanfuke' &&
          remixSlot === 'remix-screenshot' &&
          file.type !== 'image/png'
        ) {
          throw new Error('ind.fileType')
        }
        const metadata = await validateIndependentFile(
          props.agentId,
          file,
          role === 'product' ? 'product' : role === 'portrait'
        )
        if (!transferIsCurrent(token, selection, epoch)) return
        if (
          target &&
          (!ownedNode(target.ownerKey, target.nodeId) ||
            metadata.kind !== target.kind)
        ) {
          throw new Error('ind.fileType')
        }
        const prior = [...current.current.state.materials, ...added]
        const remixKind = {
          'remix-reference': 'video',
          'remix-audio': 'audio',
          'remix-screenshot': 'image',
        } as const
        if (
          props.agentId === 'baokuanfuke' &&
          remixSlot &&
          metadata.kind !== remixKind[remixSlot]
        ) {
          throw new Error('ind.fileType')
        }
        if (!role && !canAddMaterial(props.agentId, prior, metadata.kind)) {
          throw new Error('ind.inputLimit')
        }
        const attachment = await makeAttachment(file, metadata.duration)
        if (!transferIsCurrent(token, selection, epoch)) return
        added.push(attachment)
        if (
          metadata.duration &&
          !['gushizhuanshipin', 'baokuanfuke'].includes(props.agentId)
        ) {
          field('duration', metadata.duration)
        }
        if (props.agentId === 'imageedit') {
          field('imageWidth', metadata.width ?? 0)
          field('imageHeight', metadata.height ?? 0)
        }
      }
      if (props.agentId === 'baokuanfuke') {
        let latest = current.current.state
        for (const attachment of added) {
          latest = {
            ...latest,
            ...withRemixMaterial(latest, attachment, remixSlot),
          }
        }
        patch({ materials: latest.materials, form: latest.form })
      } else if (target) {
        attachNodeMaterials(target, added)
      } else if (role) {
        let next = current.current.state
        for (const attachment of added) {
          next = { ...next, ...withAvatarMaterial(next, attachment, role) }
        }
        patch({ materials: next.materials, form: next.form })
      } else {
        patch({ materials: [...current.current.state.materials, ...added] })
      }
    } catch (reason) {
      if (transferIsCurrent(token, selection, epoch)) {
        setError(
          t(
            independentKey(
              reason instanceof Error && reason.message.startsWith('ind.')
                ? reason.message
                : 'ind.uploadFailed'
            )
          )
        )
      }
    } finally {
      if (token === generation.current) {
        uploadPending.current = false
        setUploading(false)
      }
    }
  }
  const newTask = () => {
    generation.current++
    uploadPending.current = false
    uploadRole.current = undefined
    nodeTransfer.current = undefined
    const fresh = independentInitial(props.agentId)
    current.current = { state: fresh, runId: undefined, agentId: props.agentId }
    setDraft(fresh)
    useDemoStore.setState({ activeAgentRunId: null })
    setError('')
    setUploading(false)
  }
  const startDraftTask = () => {
    const store = useDemoStore.getState()
    if (
      store.activeAgentId !== props.agentId ||
      uploadPending.current ||
      isPendingRun()
    ) {
      return
    }
    const latest = current.current
    if (
      latest.runId &&
      store.agentRuns.some(
        (item) =>
          item.id === latest.runId &&
          item.agentId === props.agentId &&
          isSourceIndependentSnapshot(item.independent)
      )
    ) {
      return
    }
    const snapshot = {
      ...latest.state,
      materials: resolveMaterials(latest.state.materials, store.assets),
    }
    if (independentError(props.agentId, snapshot)) {
      setError(t('ind.imageRequired'))
      return
    }
    const id = newId('independent-draft')
    current.current = { ...latest, runId: id, state: snapshot }
    store.addAgentRun({
      id,
      agentId: props.agentId,
      input: String(snapshot.form.prompt ?? ''),
      stage: 0,
      status: 'complete',
      automatic: false,
      createdAt: Date.now(),
      pages: 1,
      materialIds: snapshot.materials.flatMap((item) =>
        item.assetId ? [item.assetId] : []
      ),
      independent: snapshot,
    })
    useDemoStore.setState({ activeAgentRunId: id })
  }
  const cancelOwnedTask = () => {
    const store = useDemoStore.getState()
    const owner = store.agentRuns.find(
      (item) =>
        item.id === store.activeAgentRunId && item.agentId === props.agentId
    )
    if (
      store.activeAgentId !== props.agentId ||
      !owner ||
      owner.status !== 'pending' ||
      !isSourceIndependentSnapshot(owner.independent)
    ) {
      return
    }
    let ids: unknown
    try {
      ids = JSON.parse(String(owner.independent.form.mediaTaskIds ?? '[]'))
    } catch {
      return
    }
    if (!Array.isArray(ids)) return
    for (const id of ids) {
      const task = store.tasks.find(
        (item) =>
          item.id === id &&
          item.params.sourceAgent === props.agentId &&
          item.params.sourceRunId === owner.id
      )
      if (task && (task.status === 'running' || task.status === 'queued')) {
        cancelMediaTask(task.id)
      }
    }
  }
  const generate = async () => {
    if (uploadPending.current) return
    const liveStore = useDemoStore.getState()
    if (
      liveStore.agentRuns.some(
        (item) =>
          item.id === liveStore.activeAgentRunId &&
          item.agentId === props.agentId &&
          item.status === 'pending' &&
          isSourceIndependentSnapshot(item.independent)
      )
    ) {
      return
    }
    const submitted: SourceIndependentSnapshot = {
      ...current.current.state,
      form: {
        ...current.current.state.form,
        mediaTaskIds: '',
        browserSession: BROWSER_SESSION,
        outputLanguage: language,
      },
      materials,
    }
    if (
      props.agentId.startsWith('wuxianhuabu') &&
      (typeof submitted.form.canvasId !== 'string' ||
        !submitted.form.canvasId.trim())
    ) {
      submitted.form.canvasId = run
        ? (canvasGroupId(run) ?? newId('canvas'))
        : newId('canvas')
    }
    if (props.agentId === 'baokuanfuke') {
      const reference = remixReference(submitted)
      if (reference) {
        submitted.materials = [
          reference,
          ...submitted.materials.filter((item) => item !== reference),
        ]
      }
    }
    const problem = independentError(props.agentId, submitted)
    if (problem) {
      setConfirm(false)
      setError(t(independentKey(problem)))
      return
    }
    setConfirm(false)
    const id = newId('independent')
    const input = String(submitted.form.prompt)
    const now = Date.now()
    const words = textOutputs(props.agentId, submitted, t)
    const activeStage = submitted.nodes.find(
      (node) => node.id === submitted.form.activeStage
    )
    const startingOutputs = [
      ...words,
      ...submitted.outputs.filter(
        (output) =>
          (output.nodeId ||
            (['manju', 'manju-jieshuo'].includes(props.agentId) &&
              output.kind !== 'text')) &&
          (output.kind !== 'text' ||
            (!!activeStage && output.nodeId !== activeStage.id))
      ),
    ]
    const initial: AgentRun = {
      id,
      agentId: props.agentId,
      input,
      stage: 0,
      status: 'pending',
      automatic: false,
      createdAt: now,
      pages: Number(submitted.form.count) || 1,
      materialIds: materials.flatMap((m) => (m.assetId ? [m.assetId] : [])),
      independent: { ...submitted, outputs: startingOutputs },
    }
    useDemoStore.getState().addAgentRun(initial)
    useDemoStore.setState({ activeAgentRunId: id })
    const ownsRun = () => {
      const store = useDemoStore.getState()
      return (
        store.epoch === liveStore.epoch &&
        runStillOwned(
          store.agentRuns.find((r) => r.id === id),
          id,
          props.agentId
        )
      )
    }
    const update = (
      outputs: IndependentOutput[],
      status: AgentRun['status'] = 'complete'
    ) => {
      const store = useDemoStore.getState()
      const owner = store.agentRuns.find((r) => r.id === id)
      if (!ownsRun() || !owner?.independent) return
      store.updateAgentRun(id, {
        status,
        independent: {
          ...owner.independent,
          outputs: outputs.map((output) => ({
            ...output,
            language: output.language ?? language,
          })),
        },
      })
    }
    try {
      if (
        props.agentId === 'duomoxing' ||
        activeStage?.kind === 'text' ||
        (props.agentId.startsWith('wuxianhuabu') &&
          !submitted.nodes.some((n) => n.kind !== 'text'))
      ) {
        update(startingOutputs)
        return
      }
      if (
        props.agentId === 'imageedit' ||
        props.agentId === 'shangpintugongfang'
      ) {
        const outputs = await renderIndependentImage(
          props.agentId,
          submitted,
          ownsRun
        )
        update([...words, ...outputs])
        return
      }
      const categories = new Set<'image' | 'video' | 'audio'>()
      const requestedKind = submitted.form.requestedKind
      if (
        requestedKind === 'image' ||
        requestedKind === 'video' ||
        requestedKind === 'audio'
      ) {
        categories.add(requestedKind)
      } else if (activeStage) {
        categories.add(activeStage.kind)
      } else if (props.agentId.startsWith('wuxianhuabu')) {
        for (const node of submitted.nodes) {
          if (node.kind !== 'text') categories.add(node.kind)
        }
      } else {
        categories.add(
          ['dianshang', 'tongyongyijianshengtu'].includes(props.agentId)
            ? 'image'
            : 'video'
        )
      }
      const taskIds: string[] = []
      if (props.agentId.startsWith('wuxianhuabu')) {
        const nodes = activeStage
          ? [activeStage]
          : submitted.nodes.filter(
              (node) => node.stage === 'generate' && node.kind !== 'text'
            )
        for (const node of nodes) {
          const requests = canvasNodeMediaRequests(node, materials)
          if (!requests) throw new Error('ind.invalidSnapshot')
          for (const request of requests) {
            taskIds.push(
              startMediaTask({
                ...request,
                params: {
                  ...request.params,
                  sourceAgent: props.agentId,
                  sourceRunId: id,
                  sourceNodeId: node.id,
                },
              })
            )
          }
        }
      } else if (
        ['dianshang', 'dianshangshipin', 'tongyongyijianshengtu'].includes(
          props.agentId
        )
      ) {
        const requests = legacyNodeGenerationPlans(props.agentId, submitted)
        if (!requests) throw new Error('ind.invalidSnapshot')
        for (const request of requests) {
          taskIds.push(
            startMediaTask({
              ...request.input,
              params: {
                ...request.input.params,
                sourceAgent: props.agentId,
                sourceRunId: id,
                sourceNodeId: request.nodeId,
              },
            })
          )
        }
      } else if (props.agentId === 'manju-s2') {
        const requests = manjuS2MediaRequests(submitted)
        if (!requests) throw new Error('ind.invalidSnapshot')
        for (const request of requests) {
          taskIds.push(
            startMediaTask({
              ...request.input,
              params: {
                ...request.input.params,
                sourceAgent: props.agentId,
                sourceRunId: id,
                sourceNodeId: request.nodeId,
              },
            })
          )
        }
      } else if (
        props.agentId === 'gushizhuanshipin' ||
        props.agentId === 'zhineng-duozhen'
      ) {
        const requests = frameMediaRequests(props.agentId, submitted)
        if (!requests) throw new Error('ind.invalidSnapshot')
        for (const request of requests) {
          taskIds.push(
            startMediaTask({
              ...request.input,
              params: {
                ...request.input.params,
                sourceAgent: props.agentId,
                sourceRunId: id,
                sourceNodeId: request.nodeId,
              },
            })
          )
        }
      } else if (props.agentId === 'baokuanfuke') {
        const requests = remixMediaRequests(submitted)
        if (!requests) throw new Error('ind.invalidSnapshot')
        for (const request of requests) {
          taskIds.push(
            startMediaTask({
              ...request.input,
              params: {
                ...request.input.params,
                sourceAgent: props.agentId,
                sourceRunId: id,
                sourceNodeId: request.nodeId,
              },
            })
          )
        }
      } else if (props.agentId === 'dianshangshipins2') {
        const requests = videoS2MediaRequests(submitted)
        if (!requests) throw new Error('ind.invalidSnapshot')
        for (const request of requests) {
          taskIds.push(
            startMediaTask({
              ...request.input,
              params: {
                ...request.input.params,
                sourceAgent: props.agentId,
                sourceRunId: id,
                sourceNodeId: request.nodeId,
              },
            })
          )
        }
      } else if (
        ['manju', 'manju-jieshuo'].includes(props.agentId) &&
        categories.has('video')
      ) {
        const requests = oldManjuVideoRequests(submitted)
        if (!requests) throw new Error('ind.inputLimit')
        for (const request of requests) {
          taskIds.push(
            startMediaTask({
              ...request.input,
              params: {
                ...request.input.params,
                sourceAgent: props.agentId,
                sourceRunId: id,
                sourceNodeId: request.nodeId,
              },
            })
          )
        }
      } else {
        for (const category of categories) {
          const model =
            MODELS.find(
              (m) =>
                m.category === category &&
                m.id ===
                  (activeStage?.params?.modelId ??
                    submitted.form[`model.${category}`])
            ) ?? MODELS.find((m) => m.category === category)
          if (!model) throw new Error('ind.noModel')
          taskIds.push(
            startMediaTask({
              category,
              modelId: model.id,
              prompt:
                activeStage?.params?.visual ||
                activeStage?.text ||
                input ||
                submitted.nodes.map((node) => node.text).join('\n'),
              params: {
                ratio: String(submitted.form.ratio),
                aspect: String(submitted.form.ratio),
                duration: String(submitted.form.duration),
                style: String(submitted.form.style),
                ...Object.fromEntries(
                  Object.entries(submitted.form).map(([k, v]) => [k, String(v)])
                ),
                sourceAgent: props.agentId,
                sourceRunId: id,
                sourceNodeId: activeStage?.id ?? '',
              },
              materials,
            })
          )
        }
      }
      useDemoStore.getState().updateAgentRun(id, {
        independent: {
          ...submitted,
          form: { ...submitted.form, mediaTaskIds: JSON.stringify(taskIds) },
          outputs: startingOutputs,
        },
      })
      let unsubscribe = () => {}
      const settle = () => {
        const store = useDemoStore.getState()
        const owner = store.agentRuns.find((r) => r.id === id)
        if (!owner?.independent) {
          unsubscribe()
          return
        }
        const settled = independentTaskResult(
          owner.independent,
          store.tasks,
          FIXTURES,
          { id, agentId: props.agentId }
        )
        if (!settled) return
        unsubscribe()
        update(settled.outputs, settled.status)
      }
      unsubscribe = useDemoStore.subscribe(settle)
      settle()
    } catch (reason) {
      update(
        [
          {
            id: newId('failure'),
            kind: 'text',
            text:
              t('ind.generationFailed') +
              (reason instanceof Error ? ` (${reason.message})` : ''),
          },
        ],
        'error'
      )
    }
  }
  const family: IndependentFamilyProps = {
    id: props.agentId,
    state,
    patch,
    field,
    materials,
    runStatus: run?.status,
    onRequestGenerate: (kind) => {
      if (uploadPending.current || isPendingRun()) return
      field('requestedKind', kind ?? '')
      setConfirm(true)
    },
  }
  const busy = uploading || run?.status === 'pending'
  const ownsWorkspaceControls = [
    'shuziren',
    'duomoxing',
    'yinyuemv',
    'wuxianhuabu',
    'wuxianhuabu1',
    'imageedit',
    'videoerase',
    'shangpintugongfang',
    'manju',
    'manju-jieshuo',
    'dianshangshipins2',
    'baokuanfuke',
    'gushizhuanshipin',
    'zhineng-duozhen',
    'manju-s2',
    'dianshang',
    'dianshangshipin',
    'tongyongyijianshengtu',
  ].includes(props.agentId)
  let body
  if (props.agentId === 'duomoxing') {
    body = (
      <MultiModelWorkspace
        {...family}
        isUploading={uploading}
        onOpenHistory={() => setHistory(true)}
      />
    )
  } else if (props.agentId === 'yinyuemv') {
    body = (
      <MusicWorkspace
        {...family}
        onOpenUpload={openUpload}
        onOpenAssets={openAssets}
        onNewTask={newTask}
      />
    )
  } else if (props.agentId === 'shuziren') {
    body = (
      <AvatarWorkspace
        {...family}
        onOpenUpload={openUpload}
        onOpenAssets={openAssets}
        isUploading={uploading}
      />
    )
  } else if (props.agentId.startsWith('wuxianhuabu')) {
    const canvasId = run ? canvasGroupId(run) : undefined
    const canvasRuns = ownedCanvasRuns(props.agentId, runs)
    const untitled = t(CANVAS_KEYS.graphUntitledCanvas)
    body = (
      <CanvasSourceWorkspace
        {...family}
        onOpenSourceImport={() => {
          if (ownsCanvasImport(canvasOwnerKey)) setSourceImport(true)
        }}
        field={(key, value) => {
          if (key === 'title' && canvasId) {
            updateCanvasMetadata(props.agentId, canvasId, {
              title: String(value),
            })
          } else field(key, value)
        }}
        onOpenUpload={openUpload}
        onOpenAssets={openAssets}
        canvases={canvasDirectory(props.agentId, runs, untitled)}
        activeCanvasId={canvasId}
        activeHistoryId={run?.id}
        canvasHistory={canvasRuns
          .filter((item) => canvasGroupId(item) === canvasId)
          .map((item) => ({
            id: item.id,
            name: String(item.independent.form.title || untitled),
            createdAt: item.createdAt,
          }))}
        onCreateCanvas={(name, graph) =>
          createCanvasRun(props.agentId, name, graph)
        }
        onSelectCanvas={(id) => selectCanvasRun(props.agentId, id)}
        onSelectCanvasHistory={(id) =>
          selectCanvasHistory(props.agentId, canvasId, id)
        }
        onRenameCanvas={(id, name) =>
          updateCanvasMetadata(props.agentId, id, { title: name })
        }
        onMoveCanvas={(id, folder) =>
          updateCanvasMetadata(props.agentId, id, { canvasFolder: folder })
        }
        renderNodeBody={(node, edit) => (
          <CanvasNodeControls
            agentId={
              props.agentId === 'wuxianhuabu1' ? 'wuxianhuabu1' : 'wuxianhuabu'
            }
            node={node}
            materials={materials}
            outputs={state.outputs}
            ownerKey={nodeOwnerKey}
            readOnly={busy || uploadPending.current}
            isGenerating={
              run?.status === 'pending' && state.form.activeStage === node.id
            }
            onPatchNode={(id, changes) => {
              if (
                id === node.id &&
                ownedNode(nodeOwnerKey, id) &&
                !uploadPending.current
              ) {
                edit(changes)
              }
            }}
            onNodeGenerate={(id) => {
              const latest = ownedNode(nodeOwnerKey, id)
              if (
                !latest ||
                uploadPending.current ||
                !canvasNodeCanGenerate(
                  latest,
                  resolveMaterials(
                    current.current.state.materials,
                    useDemoStore.getState().assets
                  )
                )
              ) {
                return
              }
              field('activeStage', id)
              family.onRequestGenerate(
                latest.kind === 'text' ? undefined : latest.kind
              )
            }}
            onRequestUpload={(id, kind) =>
              openNodeMaterial(
                id,
                kind === 'text' ? 'document' : kind,
                'upload'
              )
            }
            onOpenAssets={(id, kind) =>
              openNodeMaterial(
                id,
                kind === 'text' ? 'document' : kind,
                'assets'
              )
            }
            supportedResultActions={['delete-result']}
            onResultAction={(request) => {
              if (
                request.action !== 'delete-result' ||
                !ownedNode(nodeOwnerKey, request.nodeId) ||
                uploadPending.current
              ) {
                return
              }
              const latest = current.current.state
              const output = latest.outputs.find(
                (item) =>
                  item.id === request.outputId && item.nodeId === request.nodeId
              )
              if (output) {
                patch({
                  outputs: latest.outputs.filter(
                    (item) => item.id !== output.id
                  ),
                })
              }
            }}
          />
        )}
        onDeleteCanvas={(id) => deleteCanvasRuns(props.agentId, id)}
      />
    )
  } else if (['imageedit', 'videoerase'].includes(props.agentId)) {
    body = (
      <MediaEditWorkspace
        {...family}
        readOnly={busy || uploadPending.current}
        onUpload={openUpload}
        onOpenAssets={openAssets}
      />
    )
  } else if (props.agentId === 'shangpintugongfang') {
    body = (
      <ProductStudioWorkspace
        {...family}
        isUploading={uploading}
        onOpenUpload={openUpload}
        onOpenAssets={openAssets}
        onOpenHistory={() => setHistory(true)}
      />
    )
  } else if (props.agentId === 'baokuanfuke') {
    body = (
      <RemixWorkspace
        {...family}
        ownerKey={nodeOwnerKey}
        isUploading={uploading}
        onOpenUpload={openUpload}
        onOpenAssets={openAssets}
        onOpenHistory={() => setHistory(true)}
        onNewTask={newTask}
        onImportFile={(file, slot) => void upload([file], slot)}
      />
    )
  } else if (props.agentId === 'dianshangshipins2') {
    body = (
      <VideoS2Workspace
        {...family}
        ownerKey={nodeOwnerKey}
        isUploading={uploading}
        onOpenUpload={openUpload}
        onOpenAssets={openAssets}
        onOpenHistory={() => setHistory(true)}
        onStartTask={startDraftTask}
        onNewTask={newTask}
        onCancelTask={cancelOwnedTask}
      />
    )
  } else if (props.agentId === 'manju' || props.agentId === 'manju-jieshuo') {
    body = (
      <OldManjuWorkspace
        {...family}
        isUploading={uploading}
        onOpenUpload={openUpload}
        onOpenAssets={openAssets}
        onNewTask={newTask}
      />
    )
  } else if (
    ['dianshang', 'dianshangshipin', 'tongyongyijianshengtu'].includes(
      props.agentId
    )
  ) {
    body = (
      <LegacyNodeWorkspace
        {...family}
        ownerKey={nodeOwnerKey}
        isUploading={uploading}
        onOpenUpload={openUpload}
        onOpenAssets={openAssets}
        onOpenHistory={() => setHistory(true)}
        onNewTask={newTask}
        supportsBatchGeneration
      />
    )
  } else if (props.agentId === 'manju-s2') {
    body = (
      <ManjuS2Workspace
        {...family}
        projectDirectory={<ProjectDirectory {...family} />}
        ownerKey={nodeOwnerKey}
        isUploading={uploading}
        onOpenUpload={openUpload}
        onOpenAssets={openAssets}
        onOpenHistory={() => setHistory(true)}
        onNewTask={newTask}
        supportsBatchGeneration
      />
    )
  } else if (props.agentId === 'gushizhuanshipin') {
    body = (
      <StoryWorkspace
        {...family}
        ownerKey={nodeOwnerKey}
        isUploading={uploading}
        onOpenUpload={openUpload}
        onOpenAssets={openAssets}
        onOpenHistory={() => setHistory(true)}
        supportsBatchGeneration
      />
    )
  } else if (props.agentId === 'zhineng-duozhen') {
    body = (
      <MultiframeWorkspace
        {...family}
        ownerKey={nodeOwnerKey}
        isUploading={uploading}
        onOpenUpload={openUpload}
        onOpenAssets={openAssets}
        onOpenHistory={() => setHistory(true)}
        onStartTask={startDraftTask}
        supportsBatchGeneration
      />
    )
  } else body = <ProductionWorkspace {...family} />
  return (
    <section
      className={`source-independent independent-${props.agentId}`}
      aria-label={text.name}
    >
      <header className='independent-header'>
        <div>
          <h1>{text.name}</h1>
          <p>{t('ind.localBoundary')}</p>
        </div>
        <div className='independent-actions'>
          <Button variant='outline' onClick={newTask}>
            {t('ind.new')}
          </Button>
          <Button variant='outline' onClick={() => setHistory(true)}>
            {t('ind.history')}
          </Button>
          <Button variant='outline' disabled={uploading} onClick={openAssets}>
            {t('ind.assets')}
          </Button>
        </div>
      </header>
      <div
        className='independent-scroll'
        aria-busy={busy}
        style={
          ['imageedit', 'videoerase'].includes(props.agentId)
            ? { display: 'flex', flexDirection: 'column' }
            : undefined
        }
      >
        {body}
        <section
          className='independent-materials'
          style={ownsWorkspaceControls ? { display: 'none' } : undefined}
        >
          <h2>{t('ind.materials')}</h2>
          {props.agentId === 'duomoxing' ? (
            <p>{t('ind.attachmentsUnknown')}</p>
          ) : (
            <>
              <input
                ref={fileRef}
                hidden
                type='file'
                accept={
                  props.agentId === 'shuziren'
                    ? 'image/png,image/jpeg,image/webp'
                    : acceptedKinds(props.agentId)
                        .map((k) => `${k}/*`)
                        .join(',')
                }
                multiple={
                  props.agentId === 'shuziren'
                    ? state.form.avatar === 'product'
                    : canAddMaterial(props.agentId, materials, 'image') &&
                      ![
                        'imageedit',
                        'videoerase',
                        'baokuanfuke',
                        'yinyuemv',
                      ].includes(props.agentId)
                }
                onChange={(event) => {
                  const files = [...(event.target.files ?? [])]
                  event.target.value = ''
                  void upload(files)
                }}
              />
              <Button
                variant='outline'
                disabled={uploading}
                onClick={openUpload}
              >
                {t('ind.upload')}
              </Button>
            </>
          )}
          <div className='independent-thumbnails'>
            {materials.map((material) => (
              <figure key={material.id}>
                {material.kind === 'image' && (
                  <img src={material.url} alt={material.name} />
                )}
                <figcaption>{material.name}</figcaption>
                <Button
                  variant='ghost'
                  onClick={() =>
                    patch({
                      materials: state.materials.filter(
                        (m) => m.id !== material.id
                      ),
                    })
                  }
                >
                  {t('ind.remove')}
                </Button>
              </figure>
            ))}
          </div>
        </section>
        {invalidSnapshot && (
          <p role='alert' className='independent-error'>
            {t('ind.invalidSnapshot')}
          </p>
        )}
        {error && (
          <p role='alert' className='independent-error'>
            {error}
          </p>
        )}
        <div
          className='independent-submit'
          style={ownsWorkspaceControls ? { display: 'none' } : undefined}
        >
          <Button
            disabled={busy}
            onClick={() => {
              const next = {
                ...state,
                form: { ...state.form, activeStage: '', requestedKind: '' },
                materials,
              }
              const problem = independentError(props.agentId, next)
              if (problem) setError(t(independentKey(problem)))
              else {
                patch({ form: next.form })
                setConfirm(true)
              }
            }}
          >
            {t(busy ? 'ind.processing' : 'ind.generate')}
          </Button>
        </div>
        {!ownsWorkspaceControls && state.outputs.length > 0 && (
          <section className='independent-results' aria-live='polite'>
            <h2>{t('ind.results')}</h2>
            <p>{t('ind.localSample')}</p>
            {state.outputs.map((output) => (
              <Output key={output.id} output={output} />
            ))}
          </section>
        )}
        {run?.status === 'error' && (
          <p role='alert'>{t('ind.generationFailed')}</p>
        )}
      </div>
      {props.agentId.startsWith('wuxianhuabu') && (
        <>
          <CanvasImportDialog
            open={sourceImport}
            onOpenChange={setSourceImport}
            ownerKey={canvasOwnerKey}
            currentCanvasId={activeCanvasId}
            disabled={busy || !run}
            mine={canvasDirectory(
              props.agentId,
              runs,
              t(CANVAS_KEYS.graphUntitledCanvas)
            )
              .filter((item) => item.id !== activeCanvasId)
              .map((item) => ({
                ...item,
                updatedAt: new Date(item.createdAt).toLocaleString(
                  toIntlLocale(language)
                ),
              }))}
            sourceTemplates={[]}
            onImport={requestCanvasImport}
          />
          <Dialog
            open={!!pendingCanvasImport}
            onOpenChange={(open) => {
              if (!open) setPendingCanvasImport(null)
            }}
            title={t(CANVAS_KEYS.applyGraph)}
          >
            <Button disabled={busy} onClick={() => commitCanvasImport(false)}>
              {t(CANVAS_KEYS.replaceGraph)}
            </Button>
            <Button disabled={busy} onClick={() => commitCanvasImport(true)}>
              {t(CANVAS_KEYS.appendGraph)}
            </Button>
            <Button
              variant='ghost'
              onClick={() => setPendingCanvasImport(null)}
            >
              {t(CANVAS_KEYS.cancel)}
            </Button>
          </Dialog>
        </>
      )}
      <Dialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('ind.confirm')}
        footer={
          <Button onClick={() => void generate()}>
            {t('ind.confirmGenerate')}
          </Button>
        }
      >
        <p>{t('ind.localBoundary')}</p>
        <dl className='independent-summary'>
          <dt>{t('ind.question')}</dt>
          <dd>{String(state.form.prompt ?? '')}</dd>
          <dt>{t('ind.ratio')}</dt>
          <dd>{String(state.form.ratio)}</dd>
          <dt>{t('ind.duration')}</dt>
          <dd>{String(state.form.duration)}</dd>
          <dt>{t('ind.materials')}</dt>
          <dd>{materials.map((material) => material.name).join(', ')}</dd>
          {props.agentId === 'duomoxing' && (
            <>
              <dt>{t('ind.answerModels')}</dt>
              <dd>
                {state.models
                  .map(
                    (id) => MODELS.find((model) => model.id === id)?.name ?? id
                  )
                  .join(', ')}
              </dd>
            </>
          )}
          {state.regions.length > 0 && (
            <>
              <dt>{t('ind.regions')}</dt>
              <dd>{state.regions.length}</dd>
            </>
          )}
        </dl>
      </Dialog>
      <Dialog open={history} onOpenChange={setHistory} title={t('ind.history')}>
        <div className='independent-history'>
          {runs
            .filter((r) => r.agentId === props.agentId && r.independent)
            .map((item) => (
              <div key={item.id}>
                <Button
                  variant='ghost'
                  onClick={() => {
                    generation.current++
                    useDemoStore.setState({ activeAgentRunId: item.id })
                    setHistory(false)
                  }}
                >
                  {item.input ||
                    String(item.independent?.form?.title ?? '') ||
                    text.name}
                </Button>
                <Button
                  variant='destructive'
                  onClick={() => deleteAgentRunWithTasks(item.id)}
                >
                  {t('ind.delete')}
                </Button>
              </div>
            ))}
        </div>
      </Dialog>
    </section>
  )
}
function acceptedKinds(id: string): AttachmentRef['kind'][] {
  if (id === 'duomoxing') return []
  if (id === 'baokuanfuke') return ['video', 'audio', 'image']
  if (id === 'videoerase') return ['video']
  if (id === 'yinyuemv') return ['audio']
  if (id.startsWith('wuxianhuabu')) return ['image', 'video', 'audio']
  if (id === 'gushizhuanshipin') return ['image', 'audio']
  return ['image']
}
function canAddMaterial(
  id: string,
  prior: AttachmentRef[],
  kind: string
): boolean {
  // ponytail: local gallery pool 400 (50 products × 8 refs); not a Source library limit.
  if (id === 'shangpintugongfang') return kind === 'image' && prior.length < 400
  if (id === 'gushizhuanshipin') {
    return kind === 'audio'
      ? !prior.some((material) => material.kind === 'audio')
      : kind === 'image' &&
          prior.filter((material) => material.kind === 'image').length < 9
  }
  // ponytail: Remix gallery keeps nine local image refs plus one selected video/audio; not Source server limits.
  if (id === 'baokuanfuke') {
    return kind === 'image'
      ? prior.filter((item) => item.kind === 'image').length < 9
      : ['video', 'audio'].includes(kind)
  }
  if (['imageedit', 'videoerase', 'yinyuemv'].includes(id)) {
    return prior.length === 0
  }
  if (id.startsWith('wuxianhuabu') || id === 'shangpintugongfang') {
    return prior.length < 9
  } // ponytail: local preview cap; node-specific Source limits require the unavailable API config.
  return kind === 'image' && prior.length < 9
}
function Output(props: { output: IndependentOutput }) {
  const { t, languages } = useT()
  const assets = useDemoStore((s) => s.assets)
  const asset = assets.find((a) => a.id === props.output.assetId)
  const url = asset?.url || props.output.url
  const safeUrl =
    url && (!url.startsWith('blob:') || !!asset?.url) ? url : undefined
  return (
    <article className={`independent-output output-${props.output.kind}`}>
      {props.output.language && (
        <p>
          {t('ind.outputLanguage')}:{' '}
          {languages.find((item) => item.code === props.output.language)
            ?.label ?? props.output.language}
        </p>
      )}
      {props.output.text && <p>{props.output.text}</p>}
      {safeUrl && props.output.kind === 'image' && (
        <img src={safeUrl} alt={t('ind.results')} />
      )}
      {safeUrl && props.output.kind === 'video' && (
        <video controls src={safeUrl} preload='metadata' />
      )}
      {safeUrl && props.output.kind === 'audio' && (
        <audio controls src={safeUrl} preload='metadata' />
      )}
      {safeUrl && (
        <a
          href={safeUrl}
          download={asset?.name ?? safeUrl.split('/').at(-1)}
          rel='noreferrer'
        >
          {t('ind.download')}
        </a>
      )}
      {!safeUrl && props.output.kind !== 'text' && (
        <p>{t('ind.assetUnavailable')}</p>
      )}
      {props.output.kind === 'text' && props.output.text && (
        <CopyButton
          value={props.output.text}
          aria-label={t('ind.copy')}
          tooltip={t('ind.copy')}
          successTooltip={t('ind.copied')}
        />
      )}
    </article>
  )
}
