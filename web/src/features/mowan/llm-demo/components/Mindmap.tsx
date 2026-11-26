import {
  Download,
  Maximize2,
  Minus,
  Plus,
  X,
  ChevronsDownUp,
  ChevronsUpDown,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { exportSvgAsPng } from '../lib/export-image'
import type { MindmapNode } from '../types'
import { useT } from './common'

interface LayoutNode {
  node: MindmapNode
  x: number
  y: number
  depth: number
  parentId?: string
  hasChildren: boolean
  collapsed: boolean
}

const NODE_W = 162
const NODE_H = 32
const H_GAP = 54
const DEPTH_PALETTE = [
  { fill: '#0f343b', stroke: '#2e7783', text: '#83e7f1' },
  { fill: '#11202a', stroke: '#294451', text: '#b7c5d3' },
  { fill: '#0d141b', stroke: '#202d37', text: '#b7c5d3' },
]
const V_GAP = 9

function buildLayout(
  root: MindmapNode,
  collapsed: Set<string>
): { nodes: LayoutNode[]; width: number; height: number } {
  const nodes: LayoutNode[] = []
  let maxDepth = 0
  const visit = (
    node: MindmapNode,
    depth: number,
    parentId: string | undefined,
    top: number
  ): number => {
    maxDepth = Math.max(maxDepth, depth)
    const isCollapsed = collapsed.has(node.id)
    const children = isCollapsed ? [] : (node.children ?? [])
    if (children.length === 0) {
      nodes.push({
        node,
        x: depth * (NODE_W + H_GAP),
        y: top,
        depth,
        parentId,
        hasChildren: Boolean(node.children?.length),
        collapsed: isCollapsed,
      })
      return NODE_H
    }
    let offset = 0
    const childHeights: number[] = []
    for (const child of children) {
      const height = visit(child, depth + 1, node.id, top + offset)
      childHeights.push(height)
      offset += height + V_GAP
    }
    const total = offset - V_GAP
    nodes.push({
      node,
      x: depth * (NODE_W + H_GAP),
      y: top + (total - NODE_H) / 2,
      depth,
      parentId,
      hasChildren: true,
      collapsed: isCollapsed,
    })
    return Math.max(NODE_H, total)
  }
  const height = visit(root, 0, undefined, 0)
  return {
    nodes,
    width: (maxDepth + 1) * NODE_W + maxDepth * H_GAP + 8,
    height: Math.max(height, NODE_H),
  }
}

export function Mindmap({ root }: { root: MindmapNode }) {
  const { t } = useT()
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [zoom, setZoom] = useState(0.9)
  const [offset, setOffset] = useState({ x: 18, y: 16 })
  const [fullscreen, setFullscreen] = useState(false)
  const [drag, setDrag] = useState<{
    x: number
    y: number
    ox: number
    oy: number
    moved: boolean
  } | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const layout = useMemo(() => buildLayout(root, collapsed), [root, collapsed])

  useEffect(() => {
    if (!fullscreen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFullscreen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreen])

  const toggle = (node: MindmapNode) => {
    if (!node.children?.length) return
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(node.id)) next.delete(node.id)
      else next.add(node.id)
      return next
    })
  }

  const exportPng = async () => {
    if (svgRef.current) {
      await exportSvgAsPng(svgRef.current, 'mowan-mindmap.png')
    }
  }

  return (
    <div className='mindmap-shell' data-fullscreen={fullscreen}>
      <div className='mindmap-toolbar'>
        <span className='mindmap-title'>{t('mindmap.title')}</span>
        <button
          className='mini-button'
          type='button'
          onClick={() => setCollapsed(new Set())}
        >
          <ChevronsUpDown size={11} /> {t('mindmap.fold')}
        </button>
        <button
          className='mini-button'
          type='button'
          onClick={() =>
            setCollapsed(
              new Set([
                root.id,
                ...(root.children ?? []).map((child) => child.id),
              ])
            )
          }
        >
          <ChevronsDownUp size={11} /> {t('mindmap.fold')}
        </button>
        <button
          className='mini-button'
          type='button'
          aria-label={t('mindmap.zoomOut')}
          onClick={() => setZoom((value) => Math.max(0.45, value - 0.1))}
        >
          <Minus size={11} />
        </button>
        <span className='mindmap-zoom'>{Math.round(zoom * 100)}%</span>
        <button
          className='mini-button'
          type='button'
          aria-label={t('mindmap.zoomIn')}
          onClick={() => setZoom((value) => Math.min(1.8, value + 0.1))}
        >
          <Plus size={11} />
        </button>
        <button
          className='mini-button'
          type='button'
          onClick={() => setFullscreen((value) => !value)}
        >
          {fullscreen ? <X size={11} /> : <Maximize2 size={11} />}{' '}
          {t('mindmap.fullscreen')}
        </button>
        <button
          className='mini-button'
          type='button'
          onClick={() => void exportPng()}
        >
          <Download size={11} /> PNG
        </button>
      </div>
      <div
        className='mindmap-canvas'
        onPointerDown={(event) => {
          if ((event.target as Element).closest('[data-node="true"]')) return
          setDrag({
            x: event.clientX,
            y: event.clientY,
            ox: offset.x,
            oy: offset.y,
            moved: false,
          })
        }}
        onPointerMove={(event) => {
          if (!drag) return
          const dx = event.clientX - drag.x
          const dy = event.clientY - drag.y
          if (Math.abs(dx) + Math.abs(dy) > 3) {
            setDrag({ ...drag, moved: true })
          }
          setOffset({ x: drag.ox + dx, y: drag.oy + dy })
        }}
        onPointerUp={() => setDrag(null)}
        onPointerLeave={() => setDrag(null)}
      >
        <svg
          ref={svgRef}
          width='100%'
          height='100%'
          viewBox={`0 0 ${Math.max(layout.width + 36, 640)} ${Math.max(layout.height + 32, 320)}`}
          role='img'
          aria-label={t('mindmap.title')}
          style={{ cursor: drag?.moved ? 'grabbing' : 'grab' }}
        >
          <rect width='100%' height='100%' fill='#080c10' />
          <g transform={`translate(${offset.x} ${offset.y}) scale(${zoom})`}>
            {layout.nodes.map((item) => {
              if (!item.parentId) return null
              const parent = layout.nodes.find(
                (candidate) => candidate.node.id === item.parentId
              )
              if (!parent) return null
              const x1 = parent.x + NODE_W
              const y1 = parent.y + NODE_H / 2
              const x2 = item.x
              const y2 = item.y + NODE_H / 2
              const mid = (x1 + x2) / 2
              return (
                <path
                  key={`edge-${item.node.id}`}
                  d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
                  fill='none'
                  stroke={item.depth === 1 ? '#2d4a52' : '#22303a'}
                  strokeWidth={1.2}
                />
              )
            })}
            {layout.nodes.map((item) => {
              const isRoot = item.depth === 0
              const palette = DEPTH_PALETTE[Math.min(item.depth, 2)]
              const label =
                item.node.label.length > 15
                  ? `${item.node.label.slice(0, 15)}…`
                  : item.node.label
              return (
                <g
                  key={item.node.id}
                  data-node='true'
                  transform={`translate(${item.x} ${item.y})`}
                >
                  <rect
                    width={NODE_W}
                    height={NODE_H}
                    rx={8}
                    fill={palette.fill}
                    stroke={palette.stroke}
                    strokeWidth={1}
                    onClick={() => toggle(item.node)}
                    style={{ cursor: item.hasChildren ? 'pointer' : 'default' }}
                  />
                  <text
                    x={11}
                    y={20}
                    fill={palette.text}
                    fontSize={11}
                    fontWeight={isRoot ? 600 : 500}
                  >
                    {label}
                    {item.hasChildren && item.collapsed ? ' +' : ''}
                  </text>
                  {item.hasChildren && item.collapsed ? (
                    <circle
                      cx={NODE_W - 10}
                      cy={NODE_H / 2}
                      r={3}
                      fill='#3f7781'
                    />
                  ) : null}
                </g>
              )
            })}
          </g>
        </svg>
      </div>
      <p className='mindmap-hint'>
        {t('mindmap.fold')} · drag · {t('mindmap.zoomIn')} /{' '}
        {t('mindmap.zoomOut')} · {t('mindmap.exportPng')}
      </p>
    </div>
  )
}
