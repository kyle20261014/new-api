/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
/* oxlint-disable react/only-export-components -- shared popover exports pure placement & singleton helpers for Wave 1-3 & unit tests */
import { CircleHelp } from 'lucide-react'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'

import { cn } from '@/lib/utils'

type HelpPopoverListener = (activeId: string | null) => void

let currentOpenPopoverId: string | null = null
const listeners = new Set<HelpPopoverListener>()

function setGlobalOpenPopover(id: string | null): void {
  currentOpenPopoverId = id
  for (const listener of listeners) {
    listener(id)
  }
}

export function closeAllHelpPopovers(): void {
  setGlobalOpenPopover(null)
}

export function getActiveHelpPopoverId(): string | null {
  return currentOpenPopoverId
}

/**
 * Computes whether a HelpPopover should render above ('top') or below ('bottom')
 * its trigger so it stays within the viewport without clipping.
 */
export function computeHelpPopoverPlacement(params: {
  triggerTop: number
  triggerBottom: number
  triggerLeft: number
  popoverWidth: number
  popoverHeight: number
  viewportWidth: number
  viewportHeight: number
  preferredSide?: 'top' | 'bottom'
}): { side: 'top' | 'bottom'; top: number; left: number } {
  const margin = 12
  const gap = 8
  const spaceAbove = params.triggerTop - margin
  const spaceBelow = params.viewportHeight - params.triggerBottom - margin
  const preferred = params.preferredSide ?? 'top'

  let side: 'top' | 'bottom' = preferred
  if (preferred === 'top' && spaceAbove < params.popoverHeight + gap) {
    if (spaceBelow > spaceAbove) {
      side = 'bottom'
    }
  } else if (
    preferred === 'bottom' &&
    spaceBelow < params.popoverHeight + gap
  ) {
    if (spaceAbove > spaceBelow) {
      side = 'top'
    }
  }

  const rawTop =
    side === 'top'
      ? params.triggerTop - params.popoverHeight - gap
      : params.triggerBottom + gap
  const top = Math.max(
    margin,
    Math.min(rawTop, params.viewportHeight - params.popoverHeight - margin)
  )
  const left = Math.max(
    margin,
    Math.min(
      params.triggerLeft,
      params.viewportWidth - params.popoverWidth - margin
    )
  )
  return { side, top, left }
}

export interface HelpPopoverProps {
  title: ReactNode
  children: ReactNode
  ariaLabel: string
  preferredSide?: 'top' | 'bottom'
  width?: number
  className?: string
  triggerClassName?: string
}

/**
 * Shared rich `?` explanation popover for Wave 1–3 workspace modules (A2).
 * Supports hover + click triggers, auto-flips top/bottom inside viewport,
 * enforces at most one open HelpPopover globally, and dismisses on Escape / outside click.
 */
export function HelpPopover(props: HelpPopoverProps) {
  const instanceId = useId()
  const [open, setOpen] = useState(false)
  const [placement, setPlacement] = useState<{
    side: 'top' | 'bottom'
    top: number
    left: number
  }>({ side: props.preferredSide ?? 'top', top: 0, left: 0 })

  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const hoverCloseTimer = useRef<number | null>(null)
  const pinnedByClickRef = useRef(false)

  const clearHoverTimer = () => {
    if (hoverCloseTimer.current !== null) {
      window.clearTimeout(hoverCloseTimer.current)
      hoverCloseTimer.current = null
    }
  }

  const openThis = (pin = false) => {
    clearHoverTimer()
    if (pin) {
      pinnedByClickRef.current = true
    }
    setGlobalOpenPopover(instanceId)
  }

  const closeThis = () => {
    clearHoverTimer()
    pinnedByClickRef.current = false
    if (currentOpenPopoverId === instanceId) {
      setGlobalOpenPopover(null)
    } else {
      setOpen(false)
    }
  }

  const scheduleHoverClose = () => {
    if (pinnedByClickRef.current) return
    clearHoverTimer()
    hoverCloseTimer.current = window.setTimeout(() => {
      if (!pinnedByClickRef.current && currentOpenPopoverId === instanceId) {
        setGlobalOpenPopover(null)
      }
    }, 150)
  }

  useEffect(() => {
    const onActiveChange: HelpPopoverListener = (activeId) => {
      const nextOpen = activeId === instanceId
      if (!nextOpen) {
        pinnedByClickRef.current = false
      }
      setOpen(nextOpen)
    }
    listeners.add(onActiveChange)
    return () => {
      listeners.delete(onActiveChange)
      if (currentOpenPopoverId === instanceId) {
        currentOpenPopoverId = null
      }
      if (hoverCloseTimer.current !== null) {
        window.clearTimeout(hoverCloseTimer.current)
      }
    }
  }, [instanceId])

  const popoverWidth = props.width ?? 320

  useLayoutEffect(() => {
    if (!open) return
    const updatePosition = () => {
      const triggerEl = triggerRef.current
      if (!triggerEl) return
      const rect = triggerEl.getBoundingClientRect()
      const measuredHeight = panelRef.current?.offsetHeight || 180
      const effectiveWidth = Math.min(popoverWidth, window.innerWidth - 24)
      setPlacement(
        computeHelpPopoverPlacement({
          triggerTop: rect.top,
          triggerBottom: rect.bottom,
          triggerLeft: rect.left,
          popoverWidth: effectiveWidth,
          popoverHeight: measuredHeight,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          preferredSide: props.preferredSide,
        })
      )
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, popoverWidth, props.preferredSide])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (
        triggerRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return
      }
      setGlobalOpenPopover(null)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        event.stopImmediatePropagation()
        pinnedByClickRef.current = false
        setGlobalOpenPopover(null)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  const panelStyle: CSSProperties = {
    position: 'fixed',
    top: placement.top,
    left: placement.left,
    width: Math.min(
      popoverWidth,
      typeof window === 'undefined' ? popoverWidth : window.innerWidth - 24
    ),
    zIndex: 420,
    pointerEvents: 'auto',
  }

  return (
    <>
      <button
        ref={triggerRef}
        type='button'
        aria-label={props.ariaLabel}
        aria-expanded={open}
        aria-haspopup='dialog'
        className={cn(
          'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:outline-none',
          props.triggerClassName
        )}
        onMouseEnter={() => {
          if (open) {
            clearHoverTimer()
          } else {
            openThis(false)
          }
        }}
        onMouseLeave={scheduleHoverClose}
        onClick={(event) => {
          event.stopPropagation()
          if (open && pinnedByClickRef.current) {
            closeThis()
          } else {
            openThis(true)
          }
        }}
      >
        <CircleHelp className='size-3.5' aria-hidden='true' />
      </button>
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={panelRef}
              role='dialog'
              aria-label={
                typeof props.title === 'string' ? props.title : props.ariaLabel
              }
              data-side={placement.side}
              data-slot='workspace-help-popover'
              style={panelStyle}
              className={cn(
                'ws-help-popover-panel animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-1 data-[side=top]:slide-in-from-bottom-1 rounded-xl border border-border bg-popover p-3.5 text-popover-foreground shadow-xl duration-150',
                props.className
              )}
              onPointerDown={(event) => event.stopPropagation()}
              onMouseDown={(event) => event.stopPropagation()}
              onMouseEnter={clearHoverTimer}
              onMouseLeave={scheduleHoverClose}
            >
              <div className='text-foreground mb-1.5 text-xs font-semibold tracking-tight'>
                {props.title}
              </div>
              <div className='text-muted-foreground space-y-2 text-xs leading-relaxed'>
                {props.children}
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
