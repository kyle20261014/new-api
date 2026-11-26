import {
  independentImageSize,
  type SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import {
  productBatchError,
  productBatchIds,
  productMaterialId,
  productRecords,
  productTemplates,
  PRODUCT_TOOLS,
} from './product-studio-helpers'

export function productRenderSnapshots(
  state: SourceIndependentSnapshot
): SourceIndependentSnapshot[] | null {
  const f = state.form,
    tool = PRODUCT_TOOLS.find((value) => value === f.tool)
  const count = Number(
    state.tab === 'batch' ? (f.batchCount ?? f.count) : f.count
  )
  if (!tool || !Number.isInteger(count) || count < 1 || count > 4) return null
  let records = productRecords(f.productItemsJSON, state.materials)
  // ponytail: legacy raw-image tasks remain readable; new submissions use explicit product IDs.
  const legacy =
    f.productItemsJSON === undefined && f.productBatchIds === undefined
  if (!records.length && (legacy || state.tab !== 'batch')) {
    records = state.materials
      .filter((ref) => ref.kind === 'image')
      .map((ref) => ({
        id: productMaterialId(ref),
        name: ref.name,
        category: 'other',
        sellingPoints: '',
        assetIds: [productMaterialId(ref)],
      }))
  }
  let ids = [String(f.productSourceId || records[0]?.id || '')]
  if (state.tab === 'batch') {
    ids = legacy
      ? records.map((item) => item.id)
      : productBatchIds(f.productBatchIds, records)
  }
  if (state.tab === 'batch') {
    let raw: unknown
    try {
      raw = legacy ? ids : JSON.parse(String(f.productBatchIds))
    } catch {
      return null
    }
    if (
      !Array.isArray(raw) ||
      raw.length !== ids.length ||
      new Set(raw).size !== raw.length ||
      productBatchError(ids.length, count)
    ) {
      return null
    }
  }
  const selected = ids.map((id) => records.find((record) => record.id === id))
  if (!selected.length || selected.some((record) => !record)) return null
  const template = productTemplates(f.productTemplatesJSON).find(
    (item) =>
      item.id === f.productTemplate &&
      item.tools.some((value) => value === tool)
  )
  const snapshots: SourceIndependentSnapshot[] = []
  for (const record of selected) {
    if (!record) return null
    const source = state.materials.find(
      (ref) =>
        ref.kind === 'image' && productMaterialId(ref) === record.assetIds[0]
    )
    if (!source) return null
    const prompt = JSON.stringify({
      prompt: String(f.prompt ?? ''),
      product: record.name,
      category: record.category,
      sellingPoints: record.sellingPoints,
      template: template?.prompt ?? '',
      persona: f.productPersona ?? '',
      ratio: f.productRatio ?? '1:1',
      model: state.models[0] ?? '',
      channel: f.productChannel ?? '',
    })
    snapshots.push({
      ...state,
      tab: 'workspace',
      materials: [source],
      form: {
        ...f,
        count,
        prompt,
        productRenderId: record.id,
        productRenderName: record.name,
      },
    })
  }
  return snapshots
}

export function productImageSize(
  width: number,
  height: number,
  ratio: unknown
): { width: number; height: number } | null {
  const ratios: Record<string, readonly [number, number]> = {
    '1:1': [1, 1],
    '4:5': [4, 5],
    '9:16': [9, 16],
    '16:9': [16, 9],
  }
  const key = ratio === undefined ? '1:1' : ratio
  if (typeof key !== 'string' || !Object.hasOwn(ratios, key)) return null
  const pair = ratios[key]
  const unit = Math.max(width, height) / Math.max(...pair)
  return independentImageSize(width, height, 'resize', {
    outputWidth: Math.round(pair[0] * unit),
    outputHeight: Math.round(pair[1] * unit),
  })
}
