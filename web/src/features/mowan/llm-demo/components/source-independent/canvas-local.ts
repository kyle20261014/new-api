import type {
  IndependentNode,
  SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import { canvasNodeJSONParams } from './canvas-node-json'

export const CANVAS_LOCAL_LIMITS = {
  bytes: 1048576,
  nodes: 200,
  edges: 600,
  text: 20000,
  coordinate: 100000,
  folder: 50,
} as const
export type CanvasGraph = Pick<SourceIndependentSnapshot, 'nodes' | 'edges'>
type CanvasMaterial = { id: string; assetId?: string; kind: string }
const plain = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const only = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).every((key) => keys.includes(key))

export function parseCanvasLocalJSON(
  text: string,
  materials: readonly CanvasMaterial[] = []
): CanvasGraph {
  if (new TextEncoder().encode(text).byteLength > CANVAS_LOCAL_LIMITS.bytes) {
    throw new Error('canvas-local-json: bytes')
  }
  const data: unknown = JSON.parse(text)
  if (
    !plain(data) ||
    !only(data, ['schema', 'nodes', 'edges']) ||
    data.schema !== 'mowan.canvas.local.v1' ||
    !Array.isArray(data.nodes) ||
    !Array.isArray(data.edges)
  ) {
    throw new Error('canvas-local-json: schema')
  }
  if (
    data.nodes.length > CANVAS_LOCAL_LIMITS.nodes ||
    data.edges.length > CANVAS_LOCAL_LIMITS.edges
  ) {
    throw new Error('canvas-local-json: graph size')
  }
  const ids = new Set<string>()
  const nodes: IndependentNode[] = data.nodes.map((value: unknown) => {
    if (
      !plain(value) ||
      !only(value, [
        'id',
        'kind',
        'text',
        'x',
        'y',
        'stage',
        'status',
        'params',
      ]) ||
      typeof value.id !== 'string' ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(value.id) ||
      ids.has(value.id)
    ) {
      throw new Error('canvas-local-json: node id')
    }
    if (
      value.kind !== 'text' &&
      value.kind !== 'image' &&
      value.kind !== 'video' &&
      value.kind !== 'audio'
    ) {
      throw new Error('canvas-local-json: node kind')
    }
    if (
      typeof value.text !== 'string' ||
      value.text.length > CANVAS_LOCAL_LIMITS.text ||
      typeof value.x !== 'number' ||
      typeof value.y !== 'number' ||
      !Number.isFinite(value.x) ||
      !Number.isFinite(value.y) ||
      value.x < 0 ||
      value.y < 0 ||
      value.x > CANVAS_LOCAL_LIMITS.coordinate ||
      value.y > CANVAS_LOCAL_LIMITS.coordinate
    ) {
      throw new Error('canvas-local-json: node content/position')
    }
    if (
      value.stage !== undefined &&
      value.stage !== 'input' &&
      value.stage !== 'generate'
    ) {
      throw new Error('canvas-local-json: node stage')
    }
    if (
      value.status !== undefined &&
      value.status !== 'waiting' &&
      value.status !== 'confirmed'
    ) {
      throw new Error('canvas-local-json: node status')
    }
    ids.add(value.id)
    const node: IndependentNode = {
      id: value.id,
      kind: value.kind,
      text: value.text,
      x: value.x,
      y: value.y,
      stage: value.stage === 'generate' ? 'generate' : 'input',
      status: 'waiting',
    }
    return {
      ...node,
      params: canvasNodeJSONParams(node, value.params ?? {}, materials),
    }
  })
  const edges: SourceIndependentSnapshot['edges'] = []
  for (const value of data.edges as unknown[]) {
    if (
      !plain(value) ||
      !only(value, ['from', 'to']) ||
      typeof value.from !== 'string' ||
      typeof value.to !== 'string' ||
      !canvasConnectionAllowed(nodes, edges, value.from, value.to)
    ) {
      throw new Error('canvas-local-json: edge')
    }
    edges.push({ from: value.from, to: value.to })
  }
  return { nodes, edges }
}

export function canvasLocalJSON(graph: CanvasGraph): string {
  return JSON.stringify(
    {
      schema: 'mowan.canvas.local.v1',
      nodes: graph.nodes.map((node) => ({
        id: node.id,
        kind: node.kind,
        text: node.text,
        x: node.x,
        y: node.y,
        stage: node.stage === 'generate' ? 'generate' : 'input',
        params: canvasNodeJSONParams(node, node.params ?? {}),
      })),
      edges: graph.edges,
    },
    null,
    2
  )
}
export function canvasConnectionAllowed(
  nodes: IndependentNode[],
  edges: SourceIndependentSnapshot['edges'],
  from: string,
  to: string
) {
  if (
    from === to ||
    !nodes.some((n) => n.id === from) ||
    !nodes.some((n) => n.id === to) ||
    edges.some((e) => e.from === from && e.to === to)
  ) {
    return false
  }
  const visited = new Set<string>()
  const queue = [to]
  while (queue.length) {
    const id = queue.pop()
    if (id === undefined) continue
    if (id === from) return false
    if (visited.has(id)) continue
    visited.add(id)
    for (const edge of edges) if (edge.from === id) queue.push(edge.to)
  }
  return true
}
