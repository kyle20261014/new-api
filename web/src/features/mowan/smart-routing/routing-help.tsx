import { HelpCircleIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { ChevronDown, Lightbulb, Settings2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { useRoutingStrategies } from './routing-strategies'
import { StrategyBadge } from './strategy-badge'

export function RoutingHelp() {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const [detailOpen, setDetailOpen] = useState(false)
  const strategies = useRoutingStrategies()
  const overviewOrder = ['balanced', 'price', 'speed', 'success', 'custom']
  const overviewStrategies = [...strategies].sort(
    (left, right) =>
      overviewOrder.indexOf(left.value) - overviewOrder.indexOf(right.value)
  )
  return (
    <section className='min-w-0'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h3 className='flex items-center gap-2.5 text-sm leading-none font-semibold tracking-tight'>
          <span
            className='flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-400'
            aria-hidden='true'
          >
            <Settings2 className='size-4' />
          </span>
          {t('Routing strategy')}
        </h3>
        <Button
          type='button'
          variant='ghost'
          size='sm'
          aria-expanded={expanded}
          className='text-muted-foreground hover:text-foreground h-8 gap-1 rounded-full px-2.5 text-xs font-normal'
          onClick={() => setExpanded((current) => !current)}
        >
          <HugeiconsIcon icon={HelpCircleIcon} size={15} aria-hidden='true' />
          {t('How to choose?')}
          <ChevronDown
            className={cn(
              'size-3.5 transition-transform',
              expanded && 'rotate-180'
            )}
            aria-hidden='true'
          />
        </Button>
      </div>
      {expanded && (
        <div className='mt-2.5 space-y-2.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-3'>
          <div className='flex flex-wrap items-center gap-1.5 text-xs'>
            <Lightbulb
              className='size-4 shrink-0 text-amber-600 dark:text-amber-400'
              aria-hidden='true'
            />
            <span className='text-foreground font-semibold'>
              {t('Four smart strategies + one custom mode')}
            </span>
            <span className='text-muted-foreground'>
              {t(
                'A routing strategy decides which group to try first. If you are unsure, choose Balanced.'
              )}
            </span>
          </div>
          <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
            {overviewStrategies.map((option) => (
              <span
                key={option.value}
                className='inline-flex items-center gap-1.5 text-xs'
              >
                <StrategyBadge strategy={option.value} size='sm' />
                <span className='text-muted-foreground'>{option.shortTag}</span>
              </span>
            ))}
          </div>
          <div className='flex flex-wrap items-center justify-between gap-2 border-t border-amber-500/15 pt-2 text-[11px]'>
            <span className='text-muted-foreground'>
              {t(
                'These strategies help you choose; they do not guarantee the lowest price, fastest response or success every time.'
              )}
            </span>
            <Button
              type='button'
              variant='link'
              size='sm'
              className='h-auto px-0 text-xs text-sky-600 dark:text-sky-400'
              onClick={() => setDetailOpen(true)}
            >
              {t('View detailed guide')}
            </Button>
          </div>
        </div>
      )}
      <Dialog
        title={t('How should I choose a routing strategy?')}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        contentHeight='min(72dvh, 720px)'
        bodyClassName='space-y-4'
        showCloseButton={false}
        footer={
          <Button
            type='button'
            className='h-9 rounded-full bg-sky-500 px-5 text-white hover:bg-sky-600 dark:bg-sky-500 dark:hover:bg-sky-400'
            onClick={() => setDetailOpen(false)}
          >
            {t('Close')}
          </Button>
        }
      >
        <div className='space-y-2.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3.5'>
          <div className='flex flex-wrap items-center gap-1.5 text-xs'>
            <Lightbulb
              className='size-4 shrink-0 text-amber-600 dark:text-amber-400'
              aria-hidden='true'
            />
            <span className='text-foreground font-semibold'>
              {t('Four smart strategies + one custom mode')}
            </span>
            <span className='text-muted-foreground'>
              {t(
                'A routing strategy decides which group to try first. If you are unsure, choose Balanced.'
              )}
            </span>
          </div>
          <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
            {overviewStrategies.map((option) => (
              <span
                key={option.value}
                className='inline-flex items-center gap-1.5 text-xs'
              >
                <StrategyBadge strategy={option.value} size='sm' />
                <span className='text-muted-foreground'>{option.shortTag}</span>
              </span>
            ))}
          </div>
        </div>
        <dl className='grid gap-3 text-sm sm:grid-cols-2'>
          {strategies.map((option) => (
            <div
              key={option.value}
              className='bg-muted/20 space-y-1.5 rounded-xl border p-3'
            >
              <dt>
                <StrategyBadge strategy={option.value} />
              </dt>
              <dd className='text-muted-foreground text-xs leading-relaxed'>
                {option.description}
              </dd>
            </div>
          ))}
          <div className='bg-muted/20 space-y-1.5 rounded-xl border p-3'>
            <dt className='text-sm font-medium'>{t('Fixed group')}</dt>
            <dd className='text-muted-foreground text-xs leading-relaxed'>
              {t(
                'Uses only your chosen group and does not switch groups if it fails.'
              )}
            </dd>
          </div>
        </dl>
        <section className='space-y-3 border-t border-amber-500/20 pt-3 text-xs leading-relaxed'>
          <h4 className='text-sm font-semibold'>
            {t('Which groups will the system use?')}
          </h4>
          <p className='text-muted-foreground'>
            {t(
              'Smart routing chooses from models and groups you can use and have not excluded. Newly available groups join automatically. The Key’s model, IP and quota limits still apply.'
            )}
          </p>
          <h4 className='text-sm font-semibold'>
            {t('How should I read prices, speed and success rates?')}
          </h4>
          <p className='text-muted-foreground'>
            {t(
              'Price first compares the estimated cost of this request. Unknown prices do not mean free. Different billing methods may prevent a direct comparison.'
            )}
          </p>
          <p className='text-muted-foreground'>
            {t(
              'Speed uses successful calls from the last hour; success rate uses call records from the last 24 hours. If records are too few or too old, price is used first.'
            )}
          </p>
          <p className='text-muted-foreground'>
            {t(
              'Cards show timing from the last hour: when chat starts replying, when a regular request returns a result, or when an image or video task finishes. Submitting a task does not mean it is complete.'
            )}
          </p>
          <h4 className='text-sm font-semibold'>
            {t('How do custom routing and a fixed group differ?')}
          </h4>
          <p className='text-muted-foreground'>
            {t(
              'Custom routing uses only your selected models and groups, automatically or in your chosen order. If a model has only one selected group, there is no other selected group to try if it fails.'
            )}
          </p>
          <p className='text-muted-foreground'>
            {t(
              'A fixed group always uses the specified group. Different channels within that group may still be tried, but it will not switch groups.'
            )}
          </p>
        </section>
        <p className='text-muted-foreground border-t border-amber-500/20 pt-3 text-xs leading-relaxed'>
          {t(
            'These strategies help you choose; they do not guarantee the lowest price, fastest response or success every time. Switching groups after a failure may cost more. Final charges depend on actual usage and the group that succeeds.'
          )}
        </p>
      </Dialog>
    </section>
  )
}
