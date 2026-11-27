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
import { Info } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import { PrototypeDialog } from './PrototypeDialog'

export interface BillingRuleModalProps {
  triggerLabel: ReactNode
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
  triggerClassName?: string
}

/**
 * Shared `ⓘ` billing rule modal exported for Wave 1–3 workspace surfaces (A2/A6).
 * Matches prototype `.estimated-cost` floating badge when used inside composers.
 */
export function BillingRuleModal(props: BillingRuleModalProps) {
  const { t } = useTranslation()
  const [internalOpen, setInternalOpen] = useState(false)
  const isControlled = props.open !== undefined
  const isOpen = isControlled ? Boolean(props.open) : internalOpen

  const setOpen = (next: boolean) => {
    if (!isControlled) {
      setInternalOpen(next)
    }
    props.onOpenChange?.(next)
  }

  const isPrototypeCostBadge = Boolean(
    props.triggerClassName?.includes('estimated-cost')
  )

  return (
    <>
      <button
        type='button'
        onClick={() => setOpen(true)}
        className={
          isPrototypeCostBadge
            ? props.triggerClassName
            : cn(
                'inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:outline-none',
                props.triggerClassName
              )
        }
      >
        <span>{props.triggerLabel}</span>
        <Info
          size={13}
          className={isPrototypeCostBadge ? undefined : 'size-3.5 text-sky-500'}
          aria-hidden='true'
        />
      </button>

      <PrototypeDialog
        open={isOpen}
        onOpenChange={setOpen}
        title={props.title}
        description={props.description}
        contentClassName='sm:max-w-lg'
        footer={
          <button
            type='button'
            className='primary-button'
            onClick={() => setOpen(false)}
          >
            {t('workspace.common.gotIt')}
          </button>
        }
      >
        {props.children ?? (
          <div className='text-muted-foreground space-y-3 text-xs leading-relaxed'>
            <div className='text-foreground rounded-xl border border-sky-500/25 bg-sky-500/8 p-3'>
              <div className='font-semibold'>
                {t('workspace.billing.tokenFormulaTitle')}
              </div>
              <p className='text-muted-foreground mt-1'>
                {t('workspace.billing.tokenFormulaBody')}
              </p>
            </div>
            <ul className='list-disc space-y-1.5 pl-4'>
              <li>{t('workspace.billing.tokenInputBreakdown')}</li>
              <li>{t('workspace.billing.tokenOutputBreakdown')}</li>
              <li>{t('workspace.billing.tokenRoutingSettlement')}</li>
              <li>{t('workspace.billing.tokenSaveTip')}</li>
            </ul>
          </div>
        )}
      </PrototypeDialog>
    </>
  )
}
