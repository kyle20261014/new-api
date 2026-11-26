import { useDemoStore } from '../store'
import type { AssetRecord, AttachmentRef } from '../types'
import { deleteAssetBlob, saveAssetBlob } from './asset-store'
import { newId, fileKind } from './format'

export const REUSE_ASSET_EVENT = 'llm-demo:reuse-asset'

export function attachmentFromAsset(asset: AssetRecord): AttachmentRef {
  return {
    id: `reuse-${asset.id}`,
    name: asset.name,
    mime: asset.mime,
    size: asset.size,
    kind: asset.kind,
    url: asset.url ?? '',
    assetId: asset.id,
  }
}

export function dispatchReuseAsset(asset: AssetRecord): void {
  window.dispatchEvent(
    new CustomEvent<AssetRecord>(REUSE_ASSET_EVENT, { detail: asset })
  )
}

export async function makeAttachment(
  file: File,
  duration = 0
): Promise<AttachmentRef> {
  const epoch = useDemoStore.getState().epoch
  const id = newId('upload')
  const kind = fileKind(file.type, file.name)
  try {
    await saveAssetBlob(id, file)
    if (epoch !== useDemoStore.getState().epoch) {
      await deleteAssetBlob(id)
      throw new DOMException('Upload was cancelled by reset.', 'AbortError')
    }
  } catch (error) {
    if (epoch !== useDemoStore.getState().epoch) {
      throw Object.assign(
        new DOMException('Upload was cancelled by reset.', 'AbortError'),
        { cause: error }
      )
    }
    throw error
  }
  const url = URL.createObjectURL(file)
  useDemoStore.getState().addAsset({
    id,
    name: file.name,
    mime: file.type || 'application/octet-stream',
    size: file.size,
    kind,
    createdAt: Date.now(),
    url,
    source: 'upload',
  })
  return {
    id: newId('att'),
    name: file.name,
    mime: file.type,
    size: file.size,
    kind,
    url,
    assetId: id,
    duration,
  }
}
