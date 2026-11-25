import { Fragment, useId, type ReactNode } from 'react'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'

export function RoutingSelect(props: {
  label: string
  value: string
  options: Array<{
    value: string
    label: string
    description?: string
    badge?: ReactNode
  }>
  onChange: (value: string) => void
  disabled?: boolean
  hideLabel?: boolean
  compact?: boolean
}) {
  const id = useId()
  const hasDescriptions = props.options.some((item) => item.description)
  const active = props.options.find((item) => item.value === props.value)
  return (
    <div className='min-w-0 space-y-1.5'>
      <label
        htmlFor={id}
        className={cn(
          'text-xs font-medium',
          props.hideLabel ? 'sr-only' : 'text-muted-foreground block'
        )}
      >
        {props.label}
      </label>
      <Select
        value={props.value}
        onValueChange={(value) => {
          if (value !== null) props.onChange(value)
        }}
        disabled={props.disabled}
      >
        <SelectTrigger
          id={id}
          className={cn(
            'w-full min-w-0 rounded-xl',
            props.compact ? 'h-8 text-xs' : 'min-h-10'
          )}
        >
          <SelectValue>
            {active?.badge ?? active?.label ?? props.value}
          </SelectValue>
        </SelectTrigger>
        <SelectContent
          alignItemWithTrigger={!hasDescriptions}
          className='max-w-[calc(100vw-2rem)] rounded-xl p-1'
        >
          {props.options.map((item, index) => (
            <Fragment key={item.value}>
              {index > 0 && item.description && (
                <SelectSeparator className='mx-2 my-1' />
              )}
              <SelectItem
                value={item.value}
                aria-label={item.label}
                className={
                  item.description
                    ? 'min-h-16 rounded-lg py-2.5 pr-8 pl-2.5 [&_[data-slot=select-item-text]]:min-w-0 [&_[data-slot=select-item-text]]:whitespace-normal'
                    : 'rounded-lg'
                }
              >
                <span className='flex min-w-0 flex-col items-start gap-1.5'>
                  {item.badge ?? item.label}
                  {item.description && (
                    <span className='text-muted-foreground text-xs leading-relaxed'>
                      {item.description}
                    </span>
                  )}
                </span>
              </SelectItem>
            </Fragment>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
