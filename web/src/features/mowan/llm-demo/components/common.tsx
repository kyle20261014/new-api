import { ChevronDown, Check } from 'lucide-react'
/* oxlint-disable react/only-export-components -- demo utility module shares UI helpers */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'

import { toIntlLocale } from '@/i18n/languages'

import { MODELS } from '../data/catalog'
import { DEMO_LANGUAGES, translate, type MessageKey } from '../i18n/messages'
import { formatNumber } from '../lib/format'
import { useDemoStore } from '../store'

import '../model-introduction-source.css'

export function useT() {
  const language = useDemoStore((state) => state.language)
  return {
    language,
    t: (key: MessageKey, params?: Record<string, string | number>) =>
      translate(key, language, params),
    n: (value: number) => formatNumber(value, toIntlLocale(language) ?? 'en'),
    languages: DEMO_LANGUAGES,
  }
}

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ')
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type='button'
      role='switch'
      aria-checked={checked}
      aria-label={label}
      className='switch'
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  )
}

export function Stepper({
  value,
  onChange,
  min,
  max,
  step,
  label,
  format,
  disabled,
}: {
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  step: number
  label: string
  format: (value: number) => string
  disabled?: boolean
}) {
  return (
    <div className='stepper'>
      <button
        type='button'
        aria-label={`${label} −`}
        disabled={disabled || value <= min}
        onClick={() => onChange(Math.max(min, value - step))}
      >
        −
      </button>
      <span className='stepper-value'>{format(value)}</span>
      <button
        type='button'
        aria-label={`${label} +`}
        disabled={disabled || value >= max}
        onClick={() => onChange(Math.min(max, value + step))}
      >
        +
      </button>
    </div>
  )
}

export function PopoverMenu({
  trigger,
  title,
  description,
  children,
  placement = 'top',
  width,
  triggerClassName,
  ariaLabel,
  disabled,
}: {
  trigger: ReactNode
  title?: string
  description?: string
  children: ReactNode | ((close: () => void) => ReactNode)
  placement?: 'top' | 'bottom'
  width?: number
  triggerClassName?: string
  ariaLabel?: string
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({})
  useLayoutEffect(() => {
    if (!open) return
    let frame = 0
    const update = () => {
      const rect = rootRef.current?.getBoundingClientRect()
      if (!rect) return
      const assumedWidth = width ?? Math.min(260, window.innerWidth - 16)
      const left = Math.max(
        8,
        Math.min(rect.left, window.innerWidth - assumedWidth - 8)
      )
      const menu = menuRef.current
      const naturalHeight = Math.min(
        420,
        Math.max(menu?.scrollHeight ?? 0, menu?.offsetHeight ?? 0, 160)
      )
      const availableAbove = Math.max(160, rect.top - 15)
      const availableBelow = Math.max(
        160,
        window.innerHeight - rect.bottom - 15
      )
      if (placement === 'top') {
        const maxHeight = Math.min(420, availableAbove)
        const height = Math.min(naturalHeight, maxHeight)
        setMenuStyle({
          position: 'fixed',
          left,
          top: Math.max(8, rect.top - height - 7),
          bottom: 'auto',
          maxHeight,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
        })
      } else {
        const maxHeight = Math.min(420, availableBelow)
        setMenuStyle({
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
        })
      }
    }
    update()
    frame = window.requestAnimationFrame(update)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, placement, width])
  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node
      if (
        !rootRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={rootRef} style={{ position: 'relative', flex: '0 0 auto' }}>
      <button
        type='button'
        className={cx('param-pill', triggerClassName)}
        aria-haspopup='menu'
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        {trigger}
        <ChevronDown size={11} />
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              className='popover'
              data-align='start'
              data-placement={placement}
              style={{
                ...menuStyle,
                ...(width ? { width } : {}),
                maxWidth: 'calc(100vw - 16px)',
              }}
              role='menu'
              aria-label={title}
            >
              {title ? <div className='popover-title'>{title}</div> : null}
              {description ? (
                <div className='popover-description'>{description}</div>
              ) : null}
              {typeof children === 'function'
                ? children(() => setOpen(false))
                : children}
            </div>,
            document.body
          )
        : null}
    </div>
  )
}

export function MenuOption({
  selected,
  label,
  hint,
  onClick,
}: {
  selected: boolean
  label: string
  hint?: string
  onClick: () => void
}) {
  return (
    <button
      type='button'
      role='menuitemradio'
      aria-checked={selected}
      className='menu-item'
      data-selected={selected}
      onClick={onClick}
    >
      <span>
        {label}
        {hint ? <span className='menu-item-hint'>{hint}</span> : null}
      </span>
      {selected ? <Check className='menu-check' size={12} /> : null}
    </button>
  )
}

export function Badge({
  children,
  tone,
}: {
  children: ReactNode
  tone: 'limited' | 'free' | 'billed' | 'high'
}) {
  return (
    <span className='badge' data-tone={tone}>
      {children}
    </span>
  )
}

export function Tabs<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  ariaLabel: string
}) {
  return (
    <div className='tab-row' role='tablist' aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type='button'
          role='tab'
          aria-selected={value === option.value}
          className='tab-button'
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

const HUES: Record<string, number> = {
  字节跳动: 194,
  月之暗面: 215,
  阿里巴巴: 24,
  MiniMax: 340,
  腾讯: 205,
  DeepSeek: 226,
  智谱AI: 168,
  阶跃星辰: 275,
  小米: 16,
  快手: 30,
  大厂直供: 186,
  MidJourney: 250,
  vidu: 166,
  Suno: 45,
  PixVerse: 210,
}

function modelIconSrc(name: string, vendor: string): string | null {
  if (name.includes('TT Image')) return '/llm-demo/icons/tt.svg'
  // Source serves the ByteDance video mark (the same CDN file we ship) for the
  // SD family; without it the hero icon falls back to "SD2" text.
  if (/\bSD \d/.test(name)) return '/llm-demo/icons/doubao.svg'
  if (name.includes('MiniMax') || name.includes('海螺')) {
    return '/llm-demo/icons/minimax.svg'
  }
  if (name.includes('即梦')) return '/llm-demo/icons/jimeng.svg'
  if (name.includes('纳米香蕉')) return '/llm-demo/icons/banana.svg'
  if (name.includes('Midjourney')) return '/llm-demo/icons/Mj.svg'
  if (name.includes('豆包')) return '/llm-demo/icons/doubao.svg'
  if (name.includes('Kimi')) return '/llm-demo/icons/kimi.svg'
  if (name.includes('DeepSeek') || name.startsWith('DS-')) {
    return '/llm-demo/icons/deepseek.svg'
  }
  if (name.includes('混元')) return '/llm-demo/icons/hunyuan.svg'
  if (name.includes('GLM')) return '/llm-demo/icons/glm.svg'
  if (name.includes('可灵')) return '/llm-demo/icons/kling.svg'
  if (name.includes('Step')) return '/llm-demo/icons/step.svg'
  if (name.includes('Suno')) return '/llm-demo/icons/suno.svg'
  if (vendor === 'vidu') return '/llm-demo/icons/vidu-icon.svg'
  if (vendor === '阿里巴巴') return '/llm-demo/icons/qwen.svg'
  if (vendor === '小米') return '/llm-demo/icons/mimo_bai.svg'
  return null
}

export function ModelIntroduction({
  modelId,
  detail,
}: {
  modelId: string
  detail?: string
}) {
  const { t } = useT()
  const model = MODELS.find((item) => item.id === modelId)
  const iconUrl = model && modelIconSrc(model.name, model.vendor)
  const [expanded, setExpanded] = useState(false)
  const [overflowing, setOverflowing] = useState(false)
  const text = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (expanded) return
    const measure = () => {
      const element = text.current
      setOverflowing(
        !!element && element.scrollHeight > element.clientHeight + 1
      )
    }
    measure()
    window.addEventListener('resize', measure)
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    if (text.current) observer?.observe(text.current)
    return () => {
      window.removeEventListener('resize', measure)
      observer?.disconnect()
    }
  }, [detail, expanded])
  if (!iconUrl) return null
  const source = { 'data-v-aef30e7d': '' }
  return (
    <div className='tubiao-container' {...source}>
      <div className='icon-wrapper' {...source}>
        <img
          className='icon-img'
          src={iconUrl}
          alt=''
          style={{ width: 128, height: 128 }}
          {...source}
        />
      </div>
      {detail ? (
        <div
          className={`detail-box${expanded ? ' is-expanded' : ''}`}
          {...source}
        >
          <div
            ref={text}
            className={`detail-text${expanded ? '' : ' is-clamped'}`}
            {...source}
          >
            {detail}
          </div>
          {overflowing ? (
            <button
              type='button'
              className='detail-toggle'
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
              {...source}
            >
              <span>{t(expanded ? 'common.collapse' : 'common.expand')}</span>
              <ChevronDown
                className={`toggle-icon${expanded ? ' is-open' : ''}`}
                size={14}
                strokeWidth={2}
                aria-hidden='true'
                {...source}
              />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export function ModelIcon({
  modelId,
  large,
  size,
}: {
  modelId: string
  large?: boolean
  size?: number | string
}) {
  const model = MODELS.find((item) => item.id === modelId)
  const name = model?.name ?? 'AI'
  const vendor = model?.vendor ?? '大厂直供'
  const hue = HUES[vendor] ?? 190
  const iconSrc = modelIconSrc(name, vendor)
  const initials = name
    .replaceAll(/[^\p{L}\p{N} ]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) =>
      /\p{Script=Han}/u.test(part)
        ? part.slice(0, 1)
        : part.slice(0, 2).toUpperCase()
    )
    .join('')
  return (
    <span
      className='model-icon'
      data-large={large}
      style={
        {
          '--icon-hue': hue,
          ...(size
            ? {
                width: size,
                height: size,
                fontSize: `calc(${typeof size === 'number' ? `${size}px` : size} * 0.4)`,
              }
            : {}),
        } as CSSProperties
      }
      aria-hidden='true'
    >
      {iconSrc ? (
        <img className='model-icon-img' src={iconSrc} alt='' loading='lazy' />
      ) : (
        initials || 'AI'
      )}
    </span>
  )
}

export function EmptyBlock({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className='empty-block'>
      <div className='empty-icon'>{icon}</div>
      <div className='empty-title'>{title}</div>
      <p className='empty-desc'>{description}</p>
      {action ? <div style={{ marginTop: 12 }}>{action}</div> : null}
    </div>
  )
}
