import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
  type SetStateAction,
} from 'react'

export function useSourceHistory(
  container: RefObject<HTMLDivElement | null>,
  canClose: () => boolean
) {
  const [width, setWidth] = useState(0)
  const [sheet, setSheet] = useState(() => window.innerWidth <= 900)
  const [dockOpen, setDockOpen] = useState(false)
  const [overlayOpen, setOverlayOpen] = useState(false)
  let mode: 'sheet' | 'dock' | 'rail' = 'rail'
  if (sheet) mode = 'sheet'
  else if (width >= 1200) mode = 'dock'
  const visible = (mode === 'dock' && dockOpen) || overlayOpen
  const current = useRef({ mode, visible, canClose })
  current.current = { mode, visible, canClose }
  const panelRef = useRef<HTMLElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const originRef = useRef<HTMLElement | null>(null)
  const wasVisible = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancelClose = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }, [])
  const setOpen = useCallback(
    (value: SetStateAction<boolean>) => {
      cancelClose()
      const next =
        typeof value === 'function' ? value(current.current.visible) : value
      if (next) {
        if (
          !current.current.visible &&
          document.activeElement instanceof HTMLElement
        ) {
          originRef.current = document.activeElement
        }
        if (current.current.mode === 'dock') setDockOpen(true)
        else setOverlayOpen(true)
      } else {
        if (current.current.mode === 'dock') setDockOpen(false)
        setOverlayOpen(false)
      }
    },
    [cancelClose]
  )
  useLayoutEffect(() => {
    if (
      wasVisible.current &&
      !visible &&
      (panelRef.current?.contains(document.activeElement) ||
        document.activeElement === document.body)
    ) {
      const origin = originRef.current
      if (
        origin?.isConnected &&
        !origin.closest('[inert], [aria-hidden="true"]')
      ) {
        origin.focus()
      } else if (mode !== 'sheet') triggerRef.current?.focus()
    }
    wasVisible.current = visible
  }, [visible, mode])
  useEffect(() => {
    const parent = container.current
    const media = window.matchMedia('(max-width: 900px)')
    const resize = () => setSheet(window.innerWidth <= 900)
    resize()
    media.addEventListener('change', resize)
    window.addEventListener('resize', resize)
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver((entries) => {
            for (const entry of entries) {
              setWidth(
                entry.contentRect.width ||
                  parent?.clientWidth ||
                  window.innerWidth
              )
            }
          })
    if (parent) {
      setWidth(
        parent.clientWidth ||
          parent.getBoundingClientRect().width ||
          window.innerWidth
      )
      observer?.observe(parent)
    }
    return () => {
      observer?.disconnect()
      media.removeEventListener('change', resize)
      window.removeEventListener('resize', resize)
      cancelClose()
    }
  }, [container, cancelClose])
  useEffect(() => {
    setOverlayOpen(false)
    cancelClose()
  }, [mode, cancelClose])
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!current.current.canClose() || !overlayOpen) return
      const target = event.target as Node
      if (
        !panelRef.current?.contains(target) &&
        !triggerRef.current?.contains(target)
      ) {
        setOverlayOpen(false)
      }
    }
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        overlayOpen &&
        current.current.canClose()
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', escape)
    }
  }, [overlayOpen, setOpen])
  const scheduleClose = () => {
    cancelClose()
    timer.current = setTimeout(() => {
      if (
        current.current.canClose() &&
        !panelRef.current?.querySelector(
          'input:focus, textarea:focus, select:focus, [contenteditable=true]:focus'
        )
      ) {
        setDockOpen(false)
        setOpen(false)
      }
    }, 340)
  }
  return {
    mode,
    visible,
    dockOpen,
    overlayOpen,
    panelRef,
    triggerRef,
    setOpen,
    cancelClose,
    scheduleClose,
    closeAfterSelect() {
      if (mode === 'sheet') setOpen(false)
    },
  }
}
