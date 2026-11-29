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
import { X } from 'lucide-react'
import type * as React from 'react'
import { useTranslation } from 'react-i18next'

import {
  Dialog as DialogRoot,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

export type PrototypeDialogProps = React.ComponentProps<typeof DialogRoot> & {
  title: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
  trigger?: React.ReactElement
  footer?: React.ReactNode
  headerLeading?: React.ReactNode
  headerIcon?: React.ReactNode
  headerActions?: React.ReactNode
  headingClassName?: string
  closeClassName?: string
  contentHeight?: React.CSSProperties['height']
  contentClassName?: string
  headerClassName?: string
  titleClassName?: string
  descriptionClassName?: string
  bodyClassName?: string
  footerClassName?: string
  initialFocus?: boolean
  showCloseButton?: boolean
  closeOnOutsideClick?: boolean
  nested?: boolean
}

const dialogContentMotionClassName =
  'ws-dialog-motion data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-open:slide-in-from-bottom-2 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-closed:slide-out-to-bottom-2 duration-[250ms] ease-[cubic-bezier(0.16,1,0.3,1)]'

/**
 * Shared workspace dialog wrapper backed by `@/components/ui/dialog`, matching the
 * prototype dialog-flow header/body/footer slot architecture so all prototype modal
 * stylesheets (`.gjsz-panel`, `.memory-dialog`, `.source-skills-portal`,
 * `.task-panel-floating`, `.source-model-guide`, `.topmenu-modal`) apply identically.
 */
export function PrototypeDialog(props: PrototypeDialogProps) {
  const { t } = useTranslation()
  const {
    title,
    description,
    children,
    trigger,
    footer,
    headerLeading,
    headerIcon,
    headerActions,
    headingClassName,
    closeClassName,
    contentHeight = 'auto',
    contentClassName,
    headerClassName,
    titleClassName,
    descriptionClassName,
    bodyClassName,
    footerClassName,
    initialFocus,
    showCloseButton = true,
    closeOnOutsideClick = true,
    nested = false,
    disablePointerDismissal,
    ...dialogProps
  } = props

  const closeLabel = t('workspace.common.close')
  const heading = (
    <>
      <DialogTitle className={titleClassName}>{title}</DialogTitle>
      {description ? (
        <DialogDescription className={descriptionClassName}>
          {description}
        </DialogDescription>
      ) : null}
    </>
  )

  return (
    <DialogRoot
      {...dialogProps}
      disablePointerDismissal={disablePointerDismissal ?? !closeOnOutsideClick}
    >
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent
        className={cn(
          'flex w-full flex-col gap-4 overflow-x-hidden overflow-y-auto p-4 sm:max-w-2xl sm:p-6',
          nested && 'ws-nested-dialog',
          contentClassName,
          dialogContentMotionClassName
        )}
        initialFocus={initialFocus}
        showCloseButton={false}
        style={
          {
            '--dialog-content-height': contentHeight,
          } as React.CSSProperties
        }
      >
        {showCloseButton ? (
          <DialogClose
            aria-label={closeLabel}
            className={cn(
              'demo-dialog-close text-muted-foreground hover:bg-accent hover:text-foreground absolute top-2 right-2 z-30 grid size-7 place-items-center rounded-md transition-colors',
              closeClassName
            )}
          >
            <X size={16} aria-hidden='true' />
            <span className='sr-only'>{closeLabel}</span>
          </DialogClose>
        ) : null}
        <DialogHeader
          className={cn(
            'flex-shrink-0 text-start',
            (headerLeading || headerIcon || headerActions) &&
              'demo-dialog-flow-header',
            headerClassName
          )}
        >
          {headerLeading ? (
            <div className='demo-dialog-header-icon'>{headerLeading}</div>
          ) : null}
          {headerIcon ? (
            <div className='demo-dialog-header-icon' aria-hidden='true'>
              {headerIcon}
            </div>
          ) : null}
          {headerLeading || headerIcon || headerActions || headingClassName ? (
            <div className={cn('demo-dialog-heading', headingClassName)}>
              {heading}
            </div>
          ) : (
            heading
          )}
          {headerActions ? (
            <div className='demo-dialog-header-actions'>{headerActions}</div>
          ) : null}
        </DialogHeader>

        <div
          className={cn(
            'demo-dialog-body-viewport -mx-1 min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain',
            'h-[var(--dialog-content-height)]'
          )}
        >
          <div
            className={cn(
              'min-w-0 px-1 py-1',
              '[&_form]:overflow-x-visible',
              '[&_[data-slot=scroll-area-viewport]]:px-1 [&_[data-slot=scroll-area-viewport]]:py-1',
              bodyClassName
            )}
          >
            {children}
          </div>
        </div>

        {footer ? (
          <DialogFooter
            className={cn(
              'flex-shrink-0 gap-2 sm:-mx-6 sm:-mb-6 sm:justify-end sm:p-6',
              footerClassName
            )}
          >
            {footer}
          </DialogFooter>
        ) : null}
      </DialogContent>
    </DialogRoot>
  )
}
