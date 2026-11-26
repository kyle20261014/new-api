import type { SourceIndependentSnapshot } from '../../data/source-independent-state'
import type { AttachmentRef } from '../../types'
import { avatarProductIds } from './avatar-helpers'

export type AvatarMaterialRole = 'portrait' | 'product'
export function avatarMaterialRole(
  form: SourceIndependentSnapshot['form']
): AvatarMaterialRole | undefined {
  if (form.avatar === 'portrait' || form.avatar === 'product') {
    return form.avatar
  }
  return undefined
}
function productAssetIds(state: SourceIndependentSnapshot): string[] {
  const wanted = avatarProductIds(state.form.avatarProductIds)
  return [
    ...new Set(
      state.materials
        .filter(
          (material) =>
            wanted.includes(material.id) ||
            (!!material.assetId && wanted.includes(material.assetId))
        )
        .map((material) => material.assetId ?? material.id)
    ),
  ]
}
export function avatarUploadSlots(
  state: SourceIndependentSnapshot,
  role: AvatarMaterialRole
): number {
  return role === 'portrait' ? 1 : 2 - productAssetIds(state).length
}
export function withAvatarMaterial(
  state: SourceIndependentSnapshot,
  material: AttachmentRef,
  role: AvatarMaterialRole
): Pick<SourceIndependentSnapshot, 'materials' | 'form'> {
  if (
    material.kind !== 'image' ||
    !['image/png', 'image/jpeg', 'image/webp'].includes(material.mime)
  ) {
    throw new Error('ind.fileType')
  }
  if (material.size > (role === 'product' ? 10 : 20) * 1024 ** 2) {
    throw new Error(
      role === 'product' ? 'ind.avatarProductLimits' : 'ind.portraitLimits'
    )
  }
  const id = material.assetId ?? material.id
  const products = productAssetIds(state)
  if (role === 'product' && !products.includes(id)) products.push(id)
  if (products.length > 2) throw new Error('ind.avatarProductLimits')
  const existingPortrait = state.materials.find(
    (item) =>
      item.id === state.form.avatarPortraitId ||
      item.assetId === state.form.avatarPortraitId
  )
  const portrait =
    role === 'portrait'
      ? id
      : (existingPortrait?.assetId ?? existingPortrait?.id ?? '')
  const retained = new Set([portrait, ...products])
  const previous = state.materials.find(
    (item) => (item.assetId ?? item.id) === id
  )
  const attachment = { ...material, id: previous?.id ?? material.id }
  const materials = [
    ...new Map(
      [...state.materials, attachment].map((item) => [
        item.assetId ?? item.id,
        item,
      ])
    ).values(),
  ].filter((item) => retained.has(item.assetId ?? item.id))
  return {
    materials,
    form: {
      ...state.form,
      avatarPortraitId: portrait,
      avatarProductIds: JSON.stringify(products),
    },
  }
}
