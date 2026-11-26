import type { AttachmentRef } from '../../types'

export const PRODUCT_TOOLS = [
  'scene',
  'whitebg',
  'model',
  'resize',
  'enhance',
] as const
export type ProductTool = (typeof PRODUCT_TOOLS)[number]
export const PRODUCT_PERSONAS = [
  'woman_20s',
  'woman_30s',
  'man_20s',
  'man_30s',
  'mature',
  'hands',
] as const
export const PRODUCT_PLATFORMS = [
  'taotian',
  'jd',
  'pdd',
  'douyin',
  'xiaohongshu',
  'amazon',
  'shopify',
  'tiktok',
] as const
export const PRODUCT_STYLES = [
  'studio',
  'lifestyle',
  'nature',
  'seasonal',
  'luxury',
  'ugc',
  'mine',
] as const
export const PRODUCT_CATEGORIES = [
  'beauty',
  'fashion',
  'shoes',
  'bags',
  'jewelry',
  'home',
  'electronics',
  'toys',
  'sports',
  'food',
  'pets',
  'health',
  'other',
] as const
export interface ProductRecord {
  id: string
  name: string
  category: string
  sellingPoints: string
  assetIds: string[]
}
export interface ProductTemplate {
  id: string
  name: string
  prompt: string
  tools: Array<'scene' | 'model'>
  coverId?: string
}
export function productMaterialId(ref: AttachmentRef): string {
  return ref.assetId || ref.id
}
export function productSelectedIds(
  value: unknown,
  materials: AttachmentRef[]
): string[] {
  if (typeof value !== 'string') return []
  try {
    const decoded: unknown = JSON.parse(value)
    if (!Array.isArray(decoded)) return []
    return [
      ...new Set(
        decoded.flatMap((id: unknown) => {
          if (typeof id !== 'string') return []
          const material = materials.find(
            (ref) => ref.assetId === id || ref.id === id
          )
          return material?.kind === 'image' ? [productMaterialId(material)] : []
        })
      ),
    ].slice(0, 50)
  } catch {
    return []
  }
}
export function productTemplates(value: unknown): ProductTemplate[] {
  if (typeof value !== 'string') return []
  try {
    const decoded: unknown = JSON.parse(value)
    if (!Array.isArray(decoded)) return []
    return decoded.flatMap((item: unknown) => {
      if (
        !item ||
        typeof item !== 'object' ||
        !('id' in item) ||
        !('name' in item) ||
        !('prompt' in item) ||
        !('tools' in item)
      ) {
        return []
      }
      if (
        typeof item.id !== 'string' ||
        typeof item.name !== 'string' ||
        typeof item.prompt !== 'string' ||
        !Array.isArray(item.tools)
      ) {
        return []
      }
      const rawTools: unknown[] = item.tools
      const tools = (['scene', 'model'] as const).filter((tool) =>
        rawTools.includes(tool)
      )
      if (!tools.length) return []
      const coverId =
        'coverId' in item && typeof item.coverId === 'string'
          ? item.coverId
          : undefined
      return [
        {
          id: item.id,
          name: item.name.slice(0, 30),
          prompt: item.prompt.slice(0, 1000),
          tools,
          coverId,
        },
      ]
    })
  } catch {
    return []
  }
}
export function productBatchError(
  selected: number,
  perProduct: number
): 'minimum' | 'maximum' | 'total' | undefined {
  if (selected < 2) return 'minimum'
  if (selected > 50) return 'maximum'
  if (selected * perProduct > 100) return 'total'
  return undefined
}
export function productRecords(
  value: unknown,
  materials: AttachmentRef[]
): ProductRecord[] {
  if (typeof value !== 'string') return []
  try {
    const decoded: unknown = JSON.parse(value)
    if (!Array.isArray(decoded)) return []
    return decoded.flatMap((item: unknown) => {
      if (
        !item ||
        typeof item !== 'object' ||
        !('id' in item) ||
        !('name' in item) ||
        !('category' in item) ||
        !('sellingPoints' in item) ||
        !('assetIds' in item)
      ) {
        return []
      }
      if (
        typeof item.id !== 'string' ||
        typeof item.name !== 'string' ||
        typeof item.category !== 'string' ||
        typeof item.sellingPoints !== 'string' ||
        !Array.isArray(item.assetIds)
      ) {
        return []
      }
      const assetIds = productSelectedIds(
        JSON.stringify(item.assetIds),
        materials
      ).slice(0, 8)
      if (!assetIds.length) return []
      return [
        {
          id: item.id,
          name: item.name.slice(0, 60),
          category: item.category,
          sellingPoints: item.sellingPoints.slice(0, 500),
          assetIds,
        },
      ]
    })
  } catch {
    return []
  }
}

export function productBatchIds(
  value: unknown,
  records: ProductRecord[]
): string[] {
  if (typeof value !== 'string') return []
  try {
    const ids: unknown = JSON.parse(value)
    if (!Array.isArray(ids)) return []
    return [
      ...new Set(
        ids.filter(
          (id: unknown): id is string =>
            typeof id === 'string' && records.some((item) => item.id === id)
        )
      ),
    ].slice(0, 50)
  } catch {
    return []
  }
}
