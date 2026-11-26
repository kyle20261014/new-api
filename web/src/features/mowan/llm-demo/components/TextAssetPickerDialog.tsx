import { AssetPickerModal } from './AssetPickerModal'

export function TextAssetPickerDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <AssetPickerModal mode='text' open={open} onOpenChange={onOpenChange} />
  )
}
