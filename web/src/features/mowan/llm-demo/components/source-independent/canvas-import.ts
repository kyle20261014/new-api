import {
  isSourceIndependentSnapshot,
  type SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import { newId } from '../../lib/format'
import { CANVAS_LOCAL_LIMITS, canvasConnectionAllowed } from './canvas-local'

/** Copies a known local Run graph, not a Source API/import-code payload. */
export function cloneCanvasForImport(
  value: unknown
): Pick<SourceIndependentSnapshot, 'nodes' | 'edges' | 'materials'> {
  if (!isSourceIndependentSnapshot(value)) {
    throw new Error('Local canvas import: invalid snapshot')
  }
  if (
    value.nodes.length > CANVAS_LOCAL_LIMITS.nodes ||
    value.edges.length > CANVAS_LOCAL_LIMITS.edges
  ) {
    throw new Error('Local canvas import: graph size')
  }
  const ids = new Map<string, string>()
  const nodes = value.nodes.map((node) => {
    if (
      !node.id ||
      ids.has(node.id) ||
      node.text.length > CANVAS_LOCAL_LIMITS.text ||
      node.x < 0 ||
      node.y < 0 ||
      node.x > CANVAS_LOCAL_LIMITS.coordinate ||
      node.y > CANVAS_LOCAL_LIMITS.coordinate
    ) {
      throw new Error('Local canvas import: invalid node')
    }
    ids.set(node.id, newId('canvas-node'))
    return {
      id: node.id,
      kind: node.kind,
      text: node.text,
      x: node.x,
      y: node.y,
      stage: node.stage,
      status: 'waiting' as const,
      params: node.params ? { ...node.params } : undefined,
    }
  })
  const edges: SourceIndependentSnapshot['edges'] = []
  // ponytail: <=200 nodes/600 edges; index graph traversal if these local limits grow.
  for (const edge of value.edges) {
    if (!canvasConnectionAllowed(nodes, edges, edge.from, edge.to)) {
      throw new Error('Local canvas import: invalid edge')
    }
    edges.push({ ...edge })
  }
  if (
    new TextEncoder().encode(JSON.stringify({ nodes, edges })).byteLength >
    CANVAS_LOCAL_LIMITS.bytes
  ) {
    throw new Error('Local canvas import: bytes')
  }
  return {
    nodes: nodes.map((node) => ({ ...node, id: ids.get(node.id) ?? node.id })),
    edges: edges.map((edge) => ({
      from: ids.get(edge.from) ?? edge.from,
      to: ids.get(edge.to) ?? edge.to,
    })),
    materials: value.materials.map((material) => ({
      id: material.id,
      name: material.name,
      mime: material.mime,
      size: material.size,
      kind: material.kind,
      url: material.url,
      assetId: material.assetId,
      duration: material.duration,
      slot: typeof material.slot === 'string' ? material.slot : undefined,
    })),
  }
}
