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
import { Check, ChevronDown } from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import { HelpPopover } from '../components/shared'

export interface StudioParamOption {
  value: string
  label: string
  description?: string
  testId?: string
}

export interface StudioSelectPillProps {
  paramKey: string
  label: string
  value: string
  options: readonly StudioParamOption[]
  onChange: (value: string) => void
  icon?: ReactNode
  disabled?: boolean
  width?: number
  triggerClassName?: string
  /** Optional title & body for a companion HelpPopover `?` button */
  helpTitle?: string
  helpBody?: ReactNode
  /** Optional hidden synchronized `<select>` testid to preserve existing DOM contract */
  selectTestId?: string
  /** Optional extra content rendered at the bottom of the open popover (e.g. custom ratio inputs) */
  footerContent?: (close: () => void) => ReactNode
  /** Keep menu items mounted (hidden) when closed when per-option testIds must remain queryable */
  keepOptionsMounted?: boolean
}

function useFloatingPopoverPosition(
  open: boolean,
  rootRef: React.RefObject<HTMLDivElement | null>,
  menuRef: React.RefObject<HTMLDivElement | null>,
  width: number
): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({})

  useLayoutEffect(() => {
    if (!open) return
    let raf = 0
    const update = () => {
      const rect = rootRef.current?.getBoundingClientRect()
      if (!rect) return
      const assumedWidth = Math.min(width, window.innerWidth - 16)
      const left = Math.max(
        8,
        Math.min(rect.left, window.innerWidth - assumedWidth - 8)
      )
      const menu = menuRef.current
      const naturalHeight = Math.min(
        400,
        Math.max(menu?.scrollHeight ?? 0, menu?.offsetHeight ?? 0, 140)
      )
      const availableAbove = Math.max(120, rect.top - 14)
      const availableBelow = Math.max(120, window.innerHeight - rect.bottom - 14)

      if (availableAbove >= Math.min(naturalHeight, 220) || availableAbove >= availableBelow) {
        const maxHeight = Math.min(400, availableAbove)
        const height = Math.min(naturalHeight, maxHeight)
        setStyle({
          position: 'fixed',
          left,
          top: Math.max(8, rect.top - height - 7),
          bottom: 'auto',
          maxHeight,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          zIndex: 340,
        })
      } else {
        const maxHeight = Math.min(400, availableBelow)
        setStyle({
          position: 'fixed',
          left,
          top: Math.min(
            rect.bottom + 7,
            Math.max(8, window.innerHeight - 8 - maxHeight)
          ),
          bottom: 'auto',
          maxHeight,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          zIndex: 340,
        })
      }
    }
    update()
    raf = window.requestAnimationFrame(update)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.cancelAnimationFrame(raf)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, rootRef, menuRef, width])

  return style
}

/**
 * Reference-aligned compact PopoverMenu parameter capsule (W-37):
 * - 5.85px `.param-pill` with leading icon, selected value label, and chevron
 * - Full keyboard navigation (ArrowUp/Down, Home/End, Enter, Escape) and ARIA roles
 * - Preserves companion `HelpPopover` explanations and optional synchronized test select
 */
export function StudioSelectPill(props: StudioSelectPillProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const menuWidth = props.width ?? 230
  const menuStyle = useFloatingPopoverPosition(open, rootRef, menuRef, menuWidth)

  useEffect(() => {
    if (!open) return
    const onOutside = (event: MouseEvent) => {
      const target = event.target as Node
      if (
        !rootRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false)
      }
    }
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const selectedOption = props.options.find((o) => o.value === props.value)
  const displayLabel = selectedOption?.label ?? props.value

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>(
      'button[role="menuitemradio"]:not(:disabled)'
    )
    if (!items || items.length === 0) return
    const itemList = [...items]
    const currentIndex = itemList.indexOf(
      document.activeElement as HTMLButtonElement
    )
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      const next = itemList[(currentIndex + 1) % itemList.length]
      next?.focus()
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      const prev =
        itemList[(currentIndex - 1 + itemList.length) % itemList.length]
      prev?.focus()
    } else if (event.key === 'Home') {
      event.preventDefault()
      itemList[0]?.focus()
    } else if (event.key === 'End') {
      event.preventDefault()
      itemList.at(-1)?.focus()
    }
  }

  return (
    <span className='param-group inline-flex items-center gap-0.5' data-param-key={props.paramKey}>
      <div ref={rootRef} style={{ position: 'relative', flex: '0 0 auto' }}>
        <button
          ref={triggerRef}
          type='button'
          className={cn(
            'param-pill',
            props.disabled && 'is-disabled',
            props.triggerClassName
          )}
          aria-haspopup='menu'
          aria-expanded={open}
          aria-label={`${props.label}: ${displayLabel}`}
          title={props.label}
          disabled={props.disabled}
          onClick={() => setOpen((v) => !v)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && !open && !props.disabled) {
              e.preventDefault()
              setOpen(true)
            }
          }}
        >
          {props.icon ? (
            <span className='inline-flex shrink-0 items-center' aria-hidden='true'>
              {props.icon}
            </span>
          ) : null}
          <span className='param-select-value'>{displayLabel}</span>
          <ChevronDown size={11} aria-hidden='true' />
        </button>

        {props.selectTestId ? (
          <select
            data-testid={props.selectTestId}
            aria-hidden='true'
            tabIndex={-1}
            className='sr-only'
            value={props.value}
            disabled={props.disabled}
            onChange={(e) => props.onChange(e.target.value)}
          >
            {props.options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        ) : null}

        {!open && props.keepOptionsMounted ? (
          <div className='sr-only' aria-hidden='true'>
            {props.options.map((opt) => (
              <button
                key={opt.value}
                type='button'
                tabIndex={-1}
                data-testid={opt.testId}
                aria-pressed={opt.value === props.value}
                onClick={() => props.onChange(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : null}

        {open && typeof document !== 'undefined'
          ? createPortal(
              <div
                ref={menuRef}
                className='popover'
                data-align='start'
                style={{
                  ...menuStyle,
                  width: menuWidth,
                  maxWidth: 'calc(100vw - 16px)',
                }}
                role='menu'
                aria-label={props.label}
                onKeyDown={handleMenuKeyDown}
              >
                <div className='popover-title'>{props.label}</div>
                <div className='simple-options'>
                  {props.options.map((opt) => {
                    const selected = opt.value === props.value
                    return (
                      <button
                        key={opt.value}
                        type='button'
                        role='menuitemradio'
                        aria-checked={selected}
                        data-testid={opt.testId}
                        className='simple-option'
                        data-selected={selected}
                        onClick={() => {
                          props.onChange(opt.value)
                          if (!props.footerContent || opt.value !== '__custom__') {
                            setOpen(false)
                            triggerRef.current?.focus()
                          }
                        }}
                      >
                        <span className='flex min-w-0 flex-col text-left'>
                          <span>{opt.label}</span>
                          {opt.description ? (
                            <span className='text-muted-foreground line-clamp-2 text-[10px] font-normal'>
                              {opt.description}
                            </span>
                          ) : null}
                        </span>
                        {selected ? <Check size={13} aria-hidden='true' /> : null}
                      </button>
                    )
                  })}
                  {props.footerContent ? props.footerContent(() => setOpen(false)) : null}
                </div>
              </div>,
              document.body
            )
          : null}
      </div>

      {props.helpTitle && props.helpBody ? (
        <HelpPopover ariaLabel={props.helpTitle} title={props.helpTitle}>
          {props.helpBody}
        </HelpPopover>
      ) : null}
    </span>
  )
}

export interface StudioCountPillProps {
  label: string
  value: number
  min?: number
  max: number
  presets?: readonly number[]
  unitSuffix?: string
  icon?: ReactNode
  onChange: (value: number) => void
  helpTitle?: string
  helpBody?: ReactNode
  inputTestId?: string
}

/**
 * Golden `.param-pill.param-pill-count` compact PopoverMenu capsule for batch count (W-37).
 */
export function StudioCountPill(props: StudioCountPillProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const min = props.min ?? 1
  const presets = (props.presets ?? [1, 2, 4]).filter(
    (n) => n >= min && n <= props.max
  )
  const menuStyle = useFloatingPopoverPosition(open, rootRef, menuRef, 220)

  useEffect(() => {
    if (!open) return
    const onOutside = (event: MouseEvent) => {
      const target = event.target as Node
      if (
        !rootRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false)
      }
    }
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const clampCount = (raw: number): number => {
    if (!Number.isFinite(raw)) return min
    return Math.max(min, Math.min(props.max, Math.trunc(raw)))
  }

  return (
    <span className='param-group inline-flex items-center gap-0.5' data-param-key='count'>
      <div ref={rootRef} style={{ position: 'relative', flex: '0 0 auto' }}>
        <button
          ref={triggerRef}
          type='button'
          className='param-pill param-pill-count'
          aria-haspopup='menu'
          aria-expanded={open}
          aria-label={`${props.label}: ${props.value}`}
          title={props.label}
          onClick={() => setOpen((v) => !v)}
        >
          {props.icon ? (
            <span className='inline-flex shrink-0 items-center' aria-hidden='true'>
              {props.icon}
            </span>
          ) : null}
          <span className='param-select-value'>
            {props.value}
            {props.unitSuffix ? ` ${props.unitSuffix}` : ''}
          </span>
          <ChevronDown size={11} aria-hidden='true' />
        </button>

        {props.inputTestId ? (
          <input
            type='number'
            data-testid={props.inputTestId}
            aria-hidden='true'
            tabIndex={-1}
            className='sr-only'
            min={min}
            max={props.max}
            value={props.value}
            onChange={(e) => props.onChange(clampCount(Number(e.target.value)))}
          />
        ) : null}

        {open && typeof document !== 'undefined'
          ? createPortal(
              <div
                ref={menuRef}
                className='popover'
                data-align='start'
                style={{
                  ...menuStyle,
                  width: 220,
                  maxWidth: 'calc(100vw - 16px)',
                }}
                role='menu'
                aria-label={props.label}
              >
                <div className='popover-title'>{props.label}</div>
                <div className='simple-options'>
                  {presets.map((n) => (
                    <button
                      key={n}
                      type='button'
                      role='menuitemradio'
                      aria-checked={props.value === n}
                      className='simple-option'
                      data-selected={props.value === n}
                      onClick={() => {
                        props.onChange(n)
                        setOpen(false)
                        triggerRef.current?.focus()
                      }}
                    >
                      <span>
                        {n}
                        {props.unitSuffix ? ` ${props.unitSuffix}` : ''}
                      </span>
                      {props.value === n ? <Check size={13} aria-hidden='true' /> : null}
                    </button>
                  ))}
                  {props.max > (presets.at(-1) ?? 0) ? (
                    <div className='simple-custom'>
                      <input
                        className='param-number'
                        type='number'
                        min={min}
                        max={props.max}
                        step={1}
                        value={props.value}
                        aria-label={props.label}
                        onChange={(e) =>
                          props.onChange(clampCount(Number(e.target.value)))
                        }
                      />
                      <button
                        type='button'
                        className='simple-confirm'
                        onClick={() => setOpen(false)}
                      >
                        {t('workspace.common.confirm', {
                          defaultValue: 'Confirm',
                        })}
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>,
              document.body
            )
          : null}
      </div>

      {props.helpTitle && props.helpBody ? (
        <HelpPopover ariaLabel={props.helpTitle} title={props.helpTitle}>
          {props.helpBody}
        </HelpPopover>
      ) : null}
    </span>
  )
}

export interface StudioTogglePillProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  icon?: ReactNode
  testId?: string
  helpTitle?: string
  helpBody?: ReactNode
}

/**
 * Compact `.param-pill` boolean toggle matching prototype switch pills (W-37).
 */
export function StudioTogglePill(props: StudioTogglePillProps) {
  return (
    <span className='param-group inline-flex items-center gap-0.5'>
      <button
        type='button'
        role='switch'
        aria-checked={props.checked}
        data-active={props.checked}
        data-testid={props.testId}
        className='param-pill'
        title={props.label}
        onClick={() => props.onChange(!props.checked)}
      >
        {props.icon ? (
          <span className='inline-flex shrink-0 items-center' aria-hidden='true'>
            {props.icon}
          </span>
        ) : null}
        <span className='param-select-value'>{props.label}</span>
      </button>
      {props.helpTitle && props.helpBody ? (
        <HelpPopover ariaLabel={props.helpTitle} title={props.helpTitle}>
          {props.helpBody}
        </HelpPopover>
      ) : null}
    </span>
  )
}
