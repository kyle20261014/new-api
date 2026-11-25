import { HugeiconsIcon } from '@hugeicons/react'

import { cn } from '@/lib/utils'

import { useRoutingStrategies } from './routing-strategies'

export function StrategyBadge(props: {
  strategy: string
  size?: 'sm' | 'default'
  className?: string
}) {
  const option = useRoutingStrategies().find(
    (item) => item.value === props.strategy
  )
  if (!option) return null
  const isSmall = props.size === 'sm'
  return (
    <span
      className={cn(
        'inline-flex max-w-full shrink-0 items-center rounded-full font-medium whitespace-nowrap',
        isSmall
          ? 'gap-1 px-2 py-0.5 text-xs leading-4'
          : 'gap-1.5 px-2.5 py-1 text-[13px] leading-none',
        option.color,
        props.className
      )}
    >
      <HugeiconsIcon
        icon={option.icon}
        size={isSmall ? 13 : 14}
        className='shrink-0'
        aria-hidden='true'
      />
      <span className='truncate'>{option.label}</span>
    </span>
  )
}
