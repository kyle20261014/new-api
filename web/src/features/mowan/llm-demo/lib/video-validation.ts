import type { AttachmentRef, VideoModelConfig } from '../types'

const slotKind = (accept: string): AttachmentRef['kind'] => {
  if (accept === 'image') return 'image'
  if (accept === 'video') return 'video'
  if (accept === 'document' || accept === 'text') return 'document'
  return 'audio'
}

const isFilled = (
  materials: AttachmentRef[],
  key: string,
  accept: string
): boolean =>
  materials.some(
    (item) =>
      item.slot === key || (!item.slot && item.kind === slotKind(accept))
  )

export function missingVideoMaterialSlots(
  config: VideoModelConfig,
  values: Record<string, string>,
  materials: AttachmentRef[]
): VideoModelConfig['materials'] {
  const missing: VideoModelConfig['materials'] = []
  for (const slot of config.materials) {
    const conditional = slot.requiredWhen
    const required =
      slot.required ||
      Boolean(conditional && values[conditional.key] === conditional.value)
    if (required && !isFilled(materials, slot.key, slot.accept)) {
      missing.push(slot)
    }
  }
  return missing
}

/**
 * Returns the message key for the first unmet material condition, or null.
 * Required slots are checked before any-of groups; conditional requirements
 * only apply when their controlling field has the matching value.
 */
export function missingVideoRequirement(
  config: VideoModelConfig,
  values: Record<string, string>,
  materials: AttachmentRef[]
): string | null {
  const missing = missingVideoMaterialSlots(config, values, materials)
  const first = missing[0]
  if (first) {
    const conditional = first.requiredWhen
    return conditional?.messageKey ?? 'video.requiredMaterial'
  }

  const rule = config.validation
  if (!rule) return null
  const count = materials.filter((item) =>
    rule.anyOf.some((kind) => kind === item.kind)
  ).length
  return count < rule.min ? rule.messageKey : null
}
