import { X } from 'lucide-react'
import * as React from 'react'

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

import { useT } from './common'

import '../dialog-flow.css'

type DialogProps = React.ComponentProps<typeof DialogRoot> & {
  title: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
  trigger?: React.ReactElement
  footer?: React.ReactNode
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
}

const dialogContentMotionClassName =
  'data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 duration-100'

/** Demo wrapper: the shared dialog's close affordance must follow the demo language. */
export function Dialog({
  title,
  description,
  children,
  trigger,
  footer,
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
  ...dialogProps
}: DialogProps) {
  const { t } = useT()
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
    <DialogRoot {...dialogProps}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent
        className={cn(
          'flex w-full flex-col gap-4 overflow-x-hidden overflow-y-auto p-4 sm:max-w-2xl sm:p-6',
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
            aria-label={t('common.close')}
            className={cn(
              'demo-dialog-close text-muted-foreground hover:bg-accent hover:text-foreground absolute top-2 right-2 z-30 grid size-7 place-items-center rounded-md transition-colors',
              closeClassName
            )}
          >
            <X size={16} />
            <span className='sr-only'>{t('common.close')}</span>
          </DialogClose>
        ) : null}
        <DialogHeader
          className={cn(
            'flex-shrink-0 text-start',
            (headerIcon || headerActions) && 'demo-dialog-flow-header',
            headerClassName
          )}
        >
          {headerIcon ? (
            <div className='demo-dialog-header-icon' aria-hidden='true'>
              {headerIcon}
            </div>
          ) : null}
          {headerIcon || headerActions || headingClassName ? (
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
