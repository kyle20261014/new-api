import type { AssetRecord } from '../types'
import { AssetPickerModal } from './AssetPickerModal'

export function ReferenceAssetPickerDialog({
  open,
  onOpenChange,
  limit = 10,
  allowVideo = false,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  limit?: number
  allowVideo?: boolean
  onConfirm: (assets: AssetRecord[]) => void
}) {
  return (
    <AssetPickerModal
      mode='reference'
      open={open}
      onOpenChange={onOpenChange}
      limit={limit}
      allowVideo={allowVideo}
      onConfirm={onConfirm}
    />
  )
}
