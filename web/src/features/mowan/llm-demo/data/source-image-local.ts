import type { AgentRun } from '../store'
import type {
  SourceImageDefinition,
  SourceImageField,
} from './source-image-registry'

export type SourceImageForm = Record<string, string | string[]>
export type SourceImageSettings = NonNullable<AgentRun['settings']>

export function imageFieldValues(form: SourceImageForm, key: string): string[] {
  const value = form[key]
  if (Array.isArray(value)) return value
  return value ? [value] : []
}

export function visibleImageField(
  field: SourceImageField,
  form: SourceImageForm
): boolean {
  return (
    !field.dependsOn ||
    imageFieldValues(form, field.dependsOn.key).includes(field.dependsOn.value)
  )
}

export function normalizeImageForm(
  definition: SourceImageDefinition,
  saved: SourceImageForm = {}
): SourceImageForm {
  const form: SourceImageForm = {}
  for (const field of definition.fields) {
    const valid = new Set(field.options.map((option) => option.value))
    const values = [
      ...new Set(
        imageFieldValues(saved, field.key).filter(
          (value) =>
            valid.has(value) ||
            (field.key === '销售平台' &&
              value.startsWith('自定义:') &&
              value.slice(4).trim().length > 0 &&
              value.length <= 34)
        )
      ),
    ]
    const chosen = values.length ? values : [...(field.defaults ?? [])]
    form[field.key] = [...new Set([...(field.locked ?? []), ...chosen])].slice(
      0,
      field.single ? 1 : field.max
    )
    const custom = saved[`${field.key}:custom`]
    if (field.placeholder && typeof custom === 'string') {
      form[`${field.key}:custom`] = custom.slice(0, field.customMax ?? 50)
    }
  }
  for (const field of definition.fields) {
    if (!visibleImageField(field, form)) {
      form[field.key] = []
      delete form[`${field.key}:custom`]
    }
  }
  return form
}

export function toggleImageField(
  definition: SourceImageDefinition,
  form: SourceImageForm,
  field: SourceImageField,
  value: string
): SourceImageForm {
  const customPlatform =
    field.key === '销售平台' &&
    value.startsWith('自定义:') &&
    value.slice(4).trim().length > 0 &&
    value.length <= 34
  if (
    (!customPlatform &&
      !field.options.some((option) => option.value === value)) ||
    field.locked?.includes(value)
  ) {
    return form
  }
  const current = imageFieldValues(form, field.key)
  const selected = current.includes(value)
  if (selected && current.length <= (field.minimum ?? 0)) return form
  let next = [...current, value].slice(0, field.max)
  if (selected) next = current.filter((item) => item !== value)
  else if (field.single) next = [value]
  return normalizeImageForm(definition, { ...form, [field.key]: next })
}

export function imageRequestParameters(
  definition: SourceImageDefinition,
  form: SourceImageForm
): Record<string, string> {
  const normalized = normalizeImageForm(definition, form)
  const result: Record<string, string> = {}
  for (const field of definition.fields) {
    if (!visibleImageField(field, normalized)) continue
    const values = imageFieldValues(normalized, field.key)
    const custom = normalized[`${field.key}:custom`]
    const joined = [
      ...values,
      ...(typeof custom === 'string' && custom.trim() ? [custom.trim()] : []),
    ]
      .slice(0, field.max)
      .join('、')
      .slice(0, 99)
    if (joined) result[field.key] = joined
  }
  return result
}

export function validateImageRequest(
  input: string,
  materialCount: number,
  maxImages = 9
): 'required' | 'limit' | null {
  if (materialCount > maxImages || input.length > 5000) return 'limit'
  if (!input.trim() && materialCount === 0) return 'required'
  return null
}

export function imageLoops(value: number | undefined): number {
  return Number.isFinite(value)
    ? Math.min(3, Math.max(1, Math.floor(value ?? 1)))
    : 1
}

export function defaultImageSettings(
  chatModelId = '',
  imageModelId = ''
): SourceImageSettings {
  return {
    modelId: imageModelId,
    outputLanguage: 'adaptive',
    layout: 'source-image',
    chatModelId,
    channelId: null,
    imageModelIds: imageModelId ? [imageModelId] : [],
    routing: 'auto',
    search: true,
    scrape: true,
    checkProduct: false,
    loops: 1,
  }
}

// Local sample selection is deliberately deterministic, not a claim about Source's backend orchestration.
export function localImageFixtureIds(
  definition: SourceImageDefinition,
  input: string,
  form: SourceImageForm,
  settings: SourceImageSettings,
  materialIds: string[] = []
): string[] {
  const parameters = imageRequestParameters(definition, form)
  const seed = JSON.stringify([
    definition.id,
    input.trim(),
    parameters,
    settings,
    materialIds,
  ])
  let hash = 0
  for (const character of seed) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0
  }
  const candidates = ['image-landscape', 'image-portrait', 'image-transparent']
  // ponytail: this local preview has three real fixtures; use the shared task engine if more results are needed.
  const count = Math.max(1, Math.min(3, settings.imageModelIds?.length ?? 1))
  return Array.from(
    { length: count },
    (_, index) =>
      candidates[(hash + index) % candidates.length] ?? 'image-landscape'
  )
}

export function imageRunIdentityCurrent(
  identity: { agentId: string; runId: string | null },
  current: { agentId: string; runId: string | null }
): boolean {
  return (
    identity.agentId === current.agentId && identity.runId === current.runId
  )
}
