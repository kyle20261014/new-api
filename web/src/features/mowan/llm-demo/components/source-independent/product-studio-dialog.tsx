import { Dialog as Popup } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog as Root,
  DialogClose,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog'

import { useT } from '../common'

const scope = { 'data-v-3313d65b': '' }

/** Source TanChuang markup; the installed dialog owns focus, nesting and Escape. */
export function ProductStudioDialog({
  open,
  onOpenChange,
  title,
  description,
  footer,
  children,
  size = 'da',
  disableOutsideClose = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  footer?: ReactNode
  children: ReactNode
  size?: 'zhong' | 'da' | 'chao'
  disableOutsideClose?: boolean
  contentClassName?: string
}) {
  const { t } = useT()
  return (
    <Root
      open={open}
      onOpenChange={(next, details) => {
        if (
          !next &&
          disableOutsideClose &&
          details.reason === 'outside-press'
        ) {
          details.cancel()
          return
        }
        onOpenChange(next)
      }}
    >
      <DialogPortal className='source-agent-host source-product-portal sptg-yemian'>
        <DialogOverlay
          forceRender
          className='gs-piaoceng gs-tanchuang-zhezhao source-product-backdrop'
          {...scope}
        />
        <Popup.Popup
          className={`gs-tanchuang gs-tanchuang--${size} source-product-popup source-product-modal`}
          {...scope}
        >
          <header className='gs-tanchuang-tou' {...scope}>
            <DialogTitle
              render={<h2 />}
              className='gs-tanchuang-biaoti'
              {...scope}
            >
              {title}
            </DialogTitle>
            {description && (
              <DialogDescription className='gs-tanchuang-fubiaoti' {...scope}>
                {description}
              </DialogDescription>
            )}
            <DialogClose
              render={
                <Button variant='ghost' className='gs-tanchuang-guanbi' />
              }
              aria-label={t('agent.shangPinTuGongFang.tongYong.guanBi')}
              {...scope}
            >
              <X size={18} {...scope} />
            </DialogClose>
          </header>
          <div className='gs-tanchuang-ti gs-gundong' {...scope}>
            {children}
          </div>
          {footer && (
            <footer className='gs-tanchuang-di' {...scope}>
              {footer}
            </footer>
          )}
        </Popup.Popup>
      </DialogPortal>
    </Root>
  )
}
