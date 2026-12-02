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
import { Check, Eye, PenLine, Search, X, type LucideIcon } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Card } from '@/components/ui/card'
import { IconBadge, type IconBadgeTone } from '@/components/ui/icon-badge'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { Markdown } from '@/components/ui/markdown'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

export interface AdminStatItem {
  id: string
  label: string
  value: number | string
  icon: LucideIcon
  tone?: IconBadgeTone
  hint?: string
  emphasize?: boolean
}

export function AdminStatStrip(props: {
  items: ReadonlyArray<AdminStatItem>
  className?: string
}) {
  const { i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  let gridCols = 'grid-cols-2 lg:grid-cols-4'
  if (props.items.length === 2) {
    gridCols = 'grid-cols-2'
  } else if (props.items.length === 3) {
    gridCols = 'grid-cols-1 sm:grid-cols-3'
  }

  return (
    <div className={cn('grid gap-3', gridCols, props.className)}>
      {props.items.map((item) => {
        const Icon = item.icon
        const formattedValue =
          typeof item.value === 'number'
            ? formatNumber(item.value, locale)
            : item.value
        return (
          <Card
            key={item.id}
            size='sm'
            className={cn(
              'gap-2 px-4 py-3.5 transition-colors duration-150',
              item.emphasize &&
                'ring-warning/40 bg-warning/[0.04] dark:bg-warning/[0.08]'
            )}
          >
            <div className='flex items-start justify-between gap-2'>
              <div className='min-w-0 space-y-1'>
                <p className='text-muted-foreground truncate text-xs font-medium'>
                  {item.label}
                </p>
                <p className='text-foreground text-xl font-semibold tracking-tight tabular-nums'>
                  {formattedValue}
                </p>
              </div>
              <IconBadge tone={item.tone ?? 'neutral'} size='md'>
                <Icon className='size-4' aria-hidden='true' />
              </IconBadge>
            </div>
            {item.hint ? (
              <p className='text-muted-foreground truncate text-xs'>
                {item.hint}
              </p>
            ) : null}
          </Card>
        )
      })}
    </div>
  )
}

export function AdminSearchInput(props: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  ariaLabel?: string
  className?: string
  inputTestId?: string
}) {
  const { t } = useTranslation()

  return (
    <InputGroup
      className={cn('bg-background h-8 w-full sm:w-64', props.className)}
    >
      <InputGroupAddon align='inline-start'>
        <Search className='size-3.5' aria-hidden='true' />
      </InputGroupAddon>
      <InputGroupInput
        type='search'
        value={props.value}
        data-testid={props.inputTestId}
        onChange={(e) => props.onChange(e.target.value)}
        placeholder={props.placeholder}
        aria-label={props.ariaLabel ?? props.placeholder}
        autoCorrect='off'
        autoCapitalize='none'
        spellCheck={false}
        className='text-xs sm:text-sm'
      />
      {props.value ? (
        <InputGroupAddon align='inline-end'>
          <InputGroupButton
            size='icon-xs'
            aria-label={t('workspace.common.clear')}
            onClick={() => props.onChange('')}
          >
            <X className='size-3.5' aria-hidden='true' />
          </InputGroupButton>
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  )
}

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  count?: number
}

export function AdminSegmentedFilter<T extends string>(props: {
  value: T
  onChange: (value: T) => void
  options: ReadonlyArray<SegmentedOption<T>>
  ariaLabel: string
  className?: string
}) {
  const { i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  return (
    <div
      role='group'
      aria-label={props.ariaLabel}
      className={cn(
        'bg-muted/60 border-border/60 inline-flex flex-wrap items-center gap-0.5 rounded-lg border p-0.5',
        props.className
      )}
    >
      {props.options.map((opt) => {
        const active = props.value === opt.value
        return (
          <button
            key={opt.value}
            type='button'
            aria-pressed={active}
            onClick={() => props.onChange(opt.value)}
            className={cn(
              'focus-visible:ring-ring/50 inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-all duration-150 outline-none focus-visible:ring-2',
              active
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <span>{opt.label}</span>
            {typeof opt.count === 'number' ? (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.25 text-[11px] leading-none tabular-nums',
                  active
                    ? 'bg-primary/12 text-primary'
                    : 'bg-background/70 text-muted-foreground'
                )}
              >
                {formatNumber(opt.count, locale)}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

export type StatusPillTone =
  | 'success'
  | 'warning'
  | 'info'
  | 'destructive'
  | 'neutral'

const STATUS_PILL_STYLES: Record<
  StatusPillTone,
  { wrap: string; dot: string }
> = {
  success: {
    wrap: 'border-success/25 bg-success/10 text-success',
    dot: 'bg-success',
  },
  warning: {
    wrap: 'border-warning/30 bg-warning/10 text-warning',
    dot: 'bg-warning',
  },
  info: {
    wrap: 'border-info/25 bg-info/10 text-info',
    dot: 'bg-info',
  },
  destructive: {
    wrap: 'border-destructive/25 bg-destructive/10 text-destructive',
    dot: 'bg-destructive',
  },
  neutral: {
    wrap: 'border-border bg-muted/70 text-muted-foreground',
    dot: 'bg-muted-foreground/60',
  },
}

export function AdminStatusPill(props: {
  tone: StatusPillTone
  label: string
  icon?: LucideIcon
  className?: string
}) {
  const style = STATUS_PILL_STYLES[props.tone]
  const Icon = props.icon

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        style.wrap,
        props.className
      )}
    >
      {Icon ? (
        <Icon className='size-3 shrink-0' aria-hidden='true' />
      ) : (
        <span
          className={cn('size-1.5 shrink-0 rounded-full', style.dot)}
          aria-hidden='true'
        />
      )}
      <span>{props.label}</span>
    </span>
  )
}

export interface AdminSelectOption<T extends string> {
  value: T
  label: string
}

export function AdminSelectField<T extends string>(props: {
  id?: string
  value: T
  onValueChange: (value: T) => void
  options: ReadonlyArray<AdminSelectOption<T>>
  placeholder?: string
  ariaLabel?: string
  triggerClassName?: string
  size?: 'sm' | 'default'
}) {
  return (
    <Select
      items={props.options}
      value={props.value}
      onValueChange={(next) => {
        if (next !== null) {
          props.onValueChange(next as T)
        }
      }}
    >
      <SelectTrigger
        id={props.id}
        size={props.size}
        aria-label={props.ariaLabel}
        className={cn('w-full text-xs sm:text-sm', props.triggerClassName)}
      >
        <SelectValue placeholder={props.placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>
          {props.options.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

export function AdminSwitchCard(props: {
  id?: string
  testId?: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  label: string
  description?: string
  className?: string
}) {
  const generatedId = useId()
  const switchId = props.id ?? generatedId

  return (
    <div
      className={cn(
        'border-border/70 bg-muted/25 hover:bg-muted/40 flex items-start justify-between gap-4 rounded-xl border px-3.5 py-3 transition-colors duration-150',
        props.className
      )}
    >
      <div className='min-w-0 space-y-0.5'>
        <Label
          htmlFor={switchId}
          className='cursor-pointer text-sm leading-snug font-medium'
        >
          {props.label}
        </Label>
        {props.description ? (
          <p className='text-muted-foreground text-xs leading-relaxed'>
            {props.description}
          </p>
        ) : null}
      </div>
      <Switch
        id={switchId}
        data-testid={props.testId}
        checked={props.checked}
        onCheckedChange={(v) => props.onCheckedChange(Boolean(v))}
        className='mt-0.5 shrink-0'
      />
    </div>
  )
}

export function AdminMarkdownField(props: {
  id?: string
  label: string
  required?: boolean
  value: string
  onChange: (value: string) => void
  placeholder?: string
  minHeightClassName?: string
  hint?: string
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [mode, setMode] = useState<'write' | 'preview'>('write')
  const generatedId = useId()
  const inputId = props.id ?? generatedId

  return (
    <div className='space-y-2'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex items-center gap-1'>
          <Label htmlFor={inputId}>{props.label}</Label>
          {props.required ? (
            <span aria-hidden='true' className='text-destructive text-xs'>
              *
            </span>
          ) : null}
        </div>
        <div className='flex items-center gap-2'>
          <span className='text-muted-foreground text-xs tabular-nums'>
            {t('workspace.admin.charCount', {
              count: formatNumber(props.value.length, locale),
            })}
          </span>
          <div className='bg-muted/70 border-border/60 inline-flex items-center rounded-md border p-0.5'>
            <button
              type='button'
              onClick={() => setMode('write')}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 text-xs font-medium transition-colors',
                mode === 'write'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <PenLine className='size-3' aria-hidden='true' />
              <span>{t('workspace.admin.markdownWrite')}</span>
            </button>
            <button
              type='button'
              onClick={() => setMode('preview')}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 text-xs font-medium transition-colors',
                mode === 'preview'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Eye className='size-3' aria-hidden='true' />
              <span>{t('workspace.admin.markdownPreview')}</span>
            </button>
          </div>
        </div>
      </div>

      {mode === 'write' ? (
        <Textarea
          id={inputId}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          placeholder={props.placeholder}
          className={cn(
            'min-h-[140px] font-mono text-xs leading-relaxed',
            props.minHeightClassName
          )}
        />
      ) : (
        <div
          className={cn(
            'border-input bg-muted/20 min-h-[140px] overflow-auto rounded-lg border px-3.5 py-3 text-sm',
            props.minHeightClassName
          )}
        >
          {props.value.trim() ? (
            <Markdown>{props.value}</Markdown>
          ) : (
            <p className='text-muted-foreground text-xs italic'>
              {t('workspace.admin.markdownEmptyPreview')}
            </p>
          )}
        </div>
      )}

      {props.hint ? (
        <p className='text-muted-foreground text-xs'>{props.hint}</p>
      ) : null}
    </div>
  )
}

const SKELETON_SLOTS = [
  'slot-1',
  'slot-2',
  'slot-3',
  'slot-4',
  'slot-5',
  'slot-6',
  'slot-7',
  'slot-8',
] as const

export function AdminCardsSkeleton(props: { count?: number }) {
  const slots = SKELETON_SLOTS.slice(0, props.count ?? 6)
  return (
    <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
      {slots.map((slot) => (
        <Card key={slot} size='sm' className='gap-3 p-4'>
          <div className='flex items-center gap-3'>
            <Skeleton className='size-10 shrink-0 rounded-xl' />
            <div className='min-w-0 flex-1 space-y-2'>
              <Skeleton className='h-4 w-3/5' />
              <Skeleton className='h-3 w-4/5' />
            </div>
          </div>
          <Skeleton className='h-3 w-full' />
          <Skeleton className='h-3 w-2/3' />
          <div className='flex items-center justify-between pt-1'>
            <Skeleton className='h-5 w-20 rounded-full' />
            <Skeleton className='h-7 w-20 rounded-md' />
          </div>
        </Card>
      ))}
    </div>
  )
}

export function AdminListSkeleton(props: { count?: number }) {
  const slots = SKELETON_SLOTS.slice(0, props.count ?? 4)
  return (
    <div className='space-y-2.5'>
      {slots.map((slot) => (
        <Card key={slot} size='sm' className='gap-2.5 p-4'>
          <div className='flex items-center justify-between gap-3'>
            <div className='flex flex-1 items-center gap-2.5'>
              <Skeleton className='size-8 shrink-0 rounded-lg' />
              <div className='flex-1 space-y-1.5'>
                <Skeleton className='h-4 w-2/5' />
                <Skeleton className='h-3 w-3/5' />
              </div>
            </div>
            <Skeleton className='h-7 w-20 rounded-md' />
          </div>
        </Card>
      ))}
    </div>
  )
}

export function AdminFormSkeleton() {
  return (
    <Card className='max-w-4xl p-6'>
      <div className='space-y-5'>
        <div className='space-y-2'>
          <Skeleton className='h-5 w-48' />
          <Skeleton className='h-3.5 w-80 max-w-full' />
        </div>
        <div className='grid gap-4 sm:grid-cols-2'>
          <Skeleton className='h-16 rounded-lg' />
          <Skeleton className='h-16 rounded-lg' />
        </div>
        <Skeleton className='h-24 rounded-xl' />
        <div className='flex justify-end'>
          <Skeleton className='h-8 w-24 rounded-lg' />
        </div>
      </div>
    </Card>
  )
}

export function AdminToolbar(props: {
  children: ReactNode
  className?: string
  ariaLabel?: string
}) {
  return (
    <search
      aria-label={props.ariaLabel}
      className={cn(
        'border-border/70 bg-card/60 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5',
        props.className
      )}
    >
      {props.children}
    </search>
  )
}

export interface AdminPresetOption<T extends string | number> {
  value: T
  label: string
}

export function AdminPresetPills<T extends string | number>(props: {
  value: T
  onSelect: (value: T) => void
  options: ReadonlyArray<AdminPresetOption<T>>
  ariaLabel: string
  className?: string
}) {
  const { t } = useTranslation()
  const quickSuffix = t('workspace.admin.quickTemplatesLabel').replaceAll(
    /[:：]\s*$/g,
    ''
  )

  return (
    <div
      role='group'
      aria-label={`${props.ariaLabel} (${quickSuffix})`}
      className={cn('flex flex-wrap items-center gap-1', props.className)}
    >
      {props.options.map((opt) => {
        const active = props.value === opt.value
        return (
          <button
            key={String(opt.value)}
            type='button'
            aria-pressed={active}
            onClick={() => props.onSelect(opt.value)}
            className={cn(
              'focus-visible:ring-ring/50 inline-flex h-6 cursor-pointer items-center rounded-md border px-2 text-[11px] font-medium whitespace-nowrap tabular-nums transition-colors outline-none focus-visible:ring-2',
              active
                ? 'border-primary/45 bg-primary/10 text-primary'
                : 'border-border/70 bg-muted/30 text-muted-foreground hover:border-border hover:text-foreground'
            )}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

export interface AdminMultiSelectOption<T extends string = string> {
  value: T
  label: string
  code?: string
  badge?: string
  badgeTone?: 'warning' | 'neutral'
}

export function AdminMultiSelectChips<T extends string = string>(props: {
  selected: ReadonlyArray<string>
  onChange: (next: string[]) => void
  options: ReadonlyArray<AdminMultiSelectOption<T>>
  ariaLabel: string
  className?: string
  showCode?: boolean
}) {
  const knownValues = new Set<string>(props.options.map((o) => o.value))
  const selectedSet = new Set<string>(props.selected)
  const unknownSelected = props.selected.filter((v) => !knownValues.has(v))

  const toggle = (value: string) => {
    if (selectedSet.has(value)) {
      props.onChange(props.selected.filter((item) => item !== value))
    } else {
      props.onChange([...props.selected, value])
    }
  }

  return (
    <div className={cn('space-y-1.5', props.className)}>
      <div
        role='group'
        aria-label={props.ariaLabel}
        className='flex flex-wrap gap-1.5'
      >
        {props.options.map((opt) => {
          const active = selectedSet.has(opt.value)
          return (
            <button
              key={opt.value}
              type='button'
              aria-pressed={active}
              onClick={() => toggle(opt.value)}
              className={cn(
                'focus-visible:ring-ring/50 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-all duration-150 outline-none focus-visible:ring-2',
                active
                  ? 'border-primary/50 bg-primary/10 text-foreground font-medium shadow-2xs'
                  : 'border-border/70 bg-background text-muted-foreground hover:border-border hover:bg-muted/40 hover:text-foreground'
              )}
            >
              <span
                aria-hidden='true'
                className={cn(
                  'flex size-3.5 shrink-0 items-center justify-center rounded-sm border transition-colors',
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-muted-foreground/35 bg-transparent'
                )}
              >
                {active ? <Check className='size-2.5 stroke-[3]' /> : null}
              </span>
              <span>{opt.label}</span>
              {props.showCode && opt.code ? (
                <span className='text-muted-foreground font-mono text-[10px]'>
                  {opt.code}
                </span>
              ) : null}
              {opt.badge ? (
                <span
                  className={cn(
                    'rounded px-1 py-0.25 text-[10px] leading-none font-semibold',
                    opt.badgeTone === 'warning'
                      ? 'bg-warning/15 text-warning'
                      : 'bg-muted text-muted-foreground'
                  )}
                >
                  {opt.badge}
                </span>
              ) : null}
            </button>
          )
        })}

        {unknownSelected.map((val) => (
          <button
            key={val}
            type='button'
            aria-pressed='true'
            onClick={() => toggle(val)}
            className='border-primary/40 bg-primary/8 text-foreground hover:bg-destructive/10 hover:text-destructive hover:border-destructive/40 inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] transition-colors'
          >
            <span>{val}</span>
            <X className='size-3' aria-hidden='true' />
          </button>
        ))}
      </div>
    </div>
  )
}

export function AdminQuickTemplates(props: {
  label?: string
  templates: ReadonlyArray<{ id: string; label: string; text: string }>
  onApply: (text: string) => void
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-center gap-1.5', props.className)}>
      {props.label ? (
        <span className='text-muted-foreground text-[11px] font-medium'>
          {props.label}
        </span>
      ) : null}
      {props.templates.map((tpl) => (
        <button
          key={tpl.id}
          type='button'
          onClick={() => props.onApply(tpl.text)}
          className='border-border/70 bg-muted/35 text-muted-foreground hover:border-primary/40 hover:bg-primary/8 hover:text-foreground focus-visible:ring-ring/50 inline-flex h-6 cursor-pointer items-center rounded-md border px-2 text-[11px] transition-colors outline-none focus-visible:ring-2'
        >
          {tpl.label}
        </button>
      ))}
    </div>
  )
}
