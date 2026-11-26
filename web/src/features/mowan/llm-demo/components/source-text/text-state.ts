import {
  SOURCE_TEXT_FORMS,
  type SourceTextDefinition,
  type SourceTextField,
} from '../../data/source-text-forms'
import type { SourceTextMessageKey } from '../../i18n/source-text-messages'

export type TextForm = Record<string, string | string[]>
export type TextTranslator = (
  key: SourceTextMessageKey,
  params?: Record<string, string | number>
) => string
export const TEXT_CHECKPOINTS = [
  'sourceText.plan',
  'sourceText.draft',
  'sourceText.review',
] as const

export function emptyTextForm(): TextForm {
  return {
    intent: '',
    type: '',
    size: '',
    level: '',
    focus: [],
    custom: '',
    subject: '',
    province: '',
    provinceCustom: '',
    identity: '',
    manuscript: '',
    projects: ['提炼文风', '拆解结构'],
  }
}

export function textValue(form: TextForm, key: string): string {
  const value = form[key]
  return typeof value === 'string' ? value : ''
}

export function textList(form: TextForm, key: string): string[] {
  const value = form[key]
  return Array.isArray(value) ? value : []
}

export function selectTextField(
  form: TextForm,
  field: SourceTextField,
  value: string
): TextForm {
  const next = { ...form }
  if (field.multiple) {
    const selected = textList(form, field.id)
    next[field.id] = selected.includes(value)
      ? selected.filter((item) => item !== value)
      : [...selected, value]
  } else {
    next[field.id] = textValue(form, field.id) === value ? '' : value
  }
  if (field.id === 'type') next.size = ''
  if (field.id === 'province') next.provinceCustom = ''
  // Study mode never carries the ordinary novel genre or length into the run.
  if (
    field.id === 'intent' &&
    (value === '拆书学文风' || form.intent === '拆书学文风')
  ) {
    next.focus = []
    next.custom = ''
    next.size = ''
  }
  return next
}

export function combinedText(values: string[], custom: string): string {
  return [...values, custom.trim()].filter(Boolean).join('、').slice(0, 99)
}

export function sourceTextParameters(
  agentId: string,
  form: TextForm
): Record<string, string | string[]> {
  const result: Record<string, string | string[]> = {}
  const add = (label: string, value: string) => {
    if (value) result[label] = value
  }
  add('创作意图', textValue(form, 'intent'))
  if (agentId === 'xiaoshuos2' && form.intent === '拆书学文风') {
    result.拆书项目 = [...textList(form, 'projects')]
    return result
  }
  const typeLabels: Record<string, string> = {
    beikes2: '备课类型',
    gongwens2: '材料类型',
    gushis2: '研报类型',
    jubens2: '剧型',
    shangwus2: '文书类型',
    shipincehuas2: '方案类型',
    zhiyuancanmous2: '咨询类型',
  }
  if (typeLabels[agentId]) add(typeLabels[agentId], textValue(form, 'type'))
  add(
    agentId === 'xiaoshuos2' ? '目标篇幅' : '目标规模',
    textValue(form, 'size')
  )
  add('学段', textValue(form, 'level'))
  if (agentId === 'gushis2') {
    add('研究对象', textValue(form, 'subject').trim().slice(0, 50))
  }
  if (agentId === 'shipincehuas2') {
    add('项目名称', textValue(form, 'subject').trim().slice(0, 50))
  }
  if (agentId === 'zhiyuancanmous2') {
    add(
      '高考省份',
      (
        textValue(form, 'province') || textValue(form, 'provinceCustom').trim()
      ).slice(0, 20)
    )
    add('考生身份', textValue(form, 'identity'))
  }
  const focusLabels: Record<string, string> = {
    beikes2: '学科与教材',
    gongwens2: '使用场景',
    gushis2: '关注侧重',
    jubens2: '题材',
    shangwus2: '行业领域',
    shipincehuas2: '重点侧重',
    xiaoshuos2: '题材',
  }
  if (focusLabels[agentId]) {
    add(
      focusLabels[agentId],
      combinedText(textList(form, 'focus'), textValue(form, 'custom'))
    )
  }
  return result
}

export interface TextMaterial {
  id: string
  name: string
  kind: string
  size: number
}
export function validTextMaterials(
  definition: SourceTextDefinition,
  materials: TextMaterial[]
): boolean {
  const images = materials.filter((item) => item.kind === 'image').length
  const documents = materials.length - images
  return (
    materials.length <= definition.caps.maxFiles &&
    images <= definition.caps.maxImages &&
    documents <= definition.caps.maxDocuments &&
    materials.every(
      (item) =>
        item.kind === 'image' ||
        /\.(txt|md|pdf|docx?|xlsx?|csv|pptx?)$/i.test(item.name)
    )
  )
}

export function canStartText(
  definition: SourceTextDefinition,
  form: TextForm,
  input: string,
  materials: TextMaterial[]
): boolean {
  if (!validTextMaterials(definition, materials)) return false
  if (definition.variant === 'xiaoshuo' && form.intent === '拆书学文风') {
    return (
      textList(form, 'projects').length > 0 &&
      !!(
        textValue(form, 'manuscript').trim() ||
        materials.some((item) => item.kind !== 'image')
      )
    )
  }
  return !!(input.trim() || materials.length)
}

export function replaceIntentPhrase(
  input: string,
  oldPhrase: string,
  newPhrase: string
): string {
  const rest =
    oldPhrase && input.startsWith(oldPhrase)
      ? input.slice(oldPhrase.length).replace(/^\n+/, '')
      : input
  if (!newPhrase) return rest
  return rest.trim() ? `${newPhrase}\n${rest.replace(/^\n+/, '')}` : newPhrase
}

/** Invalidated by new task, history selection, agent changes and unmount. */
export function createTextSession() {
  let epoch = 0
  return {
    capture: () => epoch,
    invalidate: () => {
      epoch++
    },
    current: (token: number) => token === epoch,
  }
}

export function textFormSummary(
  agentId: string,
  form: TextForm,
  t: TextTranslator
): string {
  const definition = SOURCE_TEXT_FORMS[agentId]
  const study = agentId === 'xiaoshuos2' && form.intent === '拆书学文风'
  const lines: string[] = []
  for (const field of definition.fields) {
    if (study && field.id !== 'intent') continue
    const options =
      field.id === 'size' && !field.options.length
        ? (definition.sizes[textValue(form, 'type')] ?? [])
        : field.options
    const selected = field.multiple
      ? textList(form, field.id)
      : [textValue(form, field.id)]
    const values = options
      .filter((option) => selected.includes(option.value))
      .map((option) => t(option.label))
    if (!options.length && textValue(form, field.id)) {
      values.push(textValue(form, field.id))
    }
    if (field.multiple && textValue(form, 'custom').trim()) {
      values.push(textValue(form, 'custom').trim())
    }
    if (field.id === 'province' && textValue(form, 'provinceCustom').trim()) {
      values.push(textValue(form, 'provinceCustom').trim())
    }
    if (values.length) lines.push(`${t(field.label)}: ${values.join('、')}`)
  }
  if (study) {
    lines.push(
      `${t('sourceText.bookProjects')}: ${textList(form, 'projects')
        .map((project) =>
          t(
            project === '提炼文风' ? 'sourceText.style' : 'sourceText.structure'
          )
        )
        .join('、')}`
    )
  }
  return lines.join('\n')
}

export function makeTextSample(
  agentId: string,
  form: TextForm,
  input: string,
  materials: TextMaterial[],
  t: TextTranslator
): string {
  const definition = SOURCE_TEXT_FORMS[agentId]
  const variant = definition.variant
  const sampleKey = `sourceText.sample.${variant}` as SourceTextMessageKey
  const body =
    variant === 'xiaoshuo' && form.intent === '拆书学文风'
      ? t('sourceText.sample.study')
      : t(sampleKey)
  return `${[
    t('sourceText.local'),
    t(definition.title),
    body,
    `${t('sourceText.requirements')}:\n${input.trim()}`,
    textFormSummary(agentId, form, t),
    textValue(form, 'manuscript').trim(),
    `${t('sourceText.materials')}:\n${materials.map((item) => item.name).join('\n') || t('sourceText.noMaterials')}`,
    textValue(form, '_materialText'),
    t('sourceText.reviewBody'),
  ]
    .filter(Boolean)
    .join('\n\n')}\n`
}
