import { useDemoStore } from '../store'
import { useT } from './common'
import { Dialog } from './dialog'
import {
  MediaProcessing,
  type MediaProcessPlan,
  type ProcessParams,
} from './MediaProcessing'

export function MediaProcessingConfirmDialog({
  open,
  kind,
  inputAssetId,
  initialOperationId,
  initialParams,
  onCancel,
  onConfirm,
}: {
  open: boolean
  kind: 'image' | 'video' | 'audio'
  inputAssetId?: string
  initialOperationId: string
  initialParams: Partial<ProcessParams>
  onCancel: () => void
  onConfirm: (plan: MediaProcessPlan) => void
}) {
  const { t } = useT()
  const assets = useDemoStore((state) => state.assets)
  const input =
    assets.find((asset) => asset.id === inputAssetId) ??
    assets.find((asset) => asset.kind === kind)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel()
      }}
      title={t('chat.mediaConfirmTitle')}
      description={t('chat.mediaConfirmHint')}
      contentClassName='media-confirm-dialog sm:max-w-4xl'
      bodyClassName='media-confirm-body'
      footer={
        <button type='button' className='secondary-button' onClick={onCancel}>
          {t('common.cancel')}
        </button>
      }
    >
      <MediaProcessing
        mode='confirm'
        initialAssetId={input?.id}
        initialOperationId={initialOperationId}
        initialParams={initialParams}
        onConfirm={onConfirm}
      />
    </Dialog>
  )
}
