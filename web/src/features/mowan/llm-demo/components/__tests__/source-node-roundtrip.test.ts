import { expect, it } from 'vitest'

import type { IndependentNode } from '../../data/source-independent-state'
import {
  canvasLocalJSON,
  parseCanvasLocalJSON,
} from '../source-independent/canvas-local'
import { canvasNodeModelParams } from '../source-independent/canvas-node-helpers'

it('round-trips editable node configuration and rejects unsupported or foreign material data', () => {
  let image: IndependentNode = {
    id: 'image',
    kind: 'image',
    stage: 'generate',
    text: 'A local poster',
    x: 20,
    y: 40,
    params: {
      title: 'Poster',
      genCount: '2',
      storyboard: 'false',
      storyboardMode: 'off',
      channelStrategy: 'auto',
    },
  }
  image = {
    ...image,
    params: {
      ...canvasNodeModelParams(image, 'image-001'),
      assetId: 'known-image',
      assetIdsJSON: '["known-image"]',
    },
  }
  const text: IndependentNode = {
    id: 'text',
    kind: 'text',
    stage: 'input',
    text: 'First\nSecond',
    x: 100,
    y: 80,
    params: {
      title: 'Input',
      splitCount: '12',
      referenceMode: 'plain',
      delimiter: '\n',
    },
  }
  const graph = { nodes: [image, text], edges: [{ from: 'text', to: 'image' }] }
  const serialized = canvasLocalJSON(graph)
  const material = { id: 'attachment', assetId: 'known-image', kind: 'image' }
  const restored = parseCanvasLocalJSON(serialized, [material])
  expect(restored.nodes.map((node) => node.params)).toEqual(
    graph.nodes.map((node) => node.params)
  )
  expect(restored.edges).toEqual(graph.edges)
  expect(() => parseCanvasLocalJSON(serialized, [])).toThrow()
  const invalid = JSON.parse(serialized)
  invalid.nodes[0].params.genCount = '11'
  expect(() =>
    parseCanvasLocalJSON(JSON.stringify(invalid), [material])
  ).toThrow()
  invalid.nodes[0].params = JSON.parse('{"__proto__":"forbidden"}')
  expect(() =>
    parseCanvasLocalJSON(JSON.stringify(invalid), [material])
  ).toThrow()
  invalid.nodes[0].params = { title: 'Legacy', assetId: 'known-image' }
  expect(
    parseCanvasLocalJSON(JSON.stringify(invalid), [material]).nodes[0].params
  ).toEqual({ title: 'Legacy', assetId: 'known-image' })
})
