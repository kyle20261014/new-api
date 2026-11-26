import { expect, it } from 'vitest'

import { SOURCE_TEXT_FORMS } from '../../data/source-text-forms'
import { SOURCE_TEXT_MESSAGES } from '../../i18n/source-text-messages'
import {
  canStartText,
  combinedText,
  createTextSession,
  emptyTextForm,
  makeTextSample,
  replaceIntentPhrase,
  selectTextField,
  sourceTextParameters,
  type TextMaterial,
  validTextMaterials,
} from './text-state'

it('preserves the eight Source text contracts, restored output and session isolation', async () => {
  const ids = [
    'beikes2',
    'gongwens2',
    'gushis2',
    'jubens2',
    'shangwus2',
    'shipincehuas2',
    'xiaoshuos2',
    'zhiyuancanmous2',
  ]
  expect(Object.keys(SOURCE_TEXT_FORMS).sort()).toEqual([...ids].sort())
  const document: TextMaterial = {
    id: 'doc',
    name: 'brief.txt',
    kind: 'file',
    size: 10,
  }
  const image: TextMaterial = {
    id: 'img',
    name: 'photo.png',
    kind: 'image',
    size: 10,
  }
  const t = (key: keyof typeof SOURCE_TEXT_MESSAGES) =>
    SOURCE_TEXT_MESSAGES[key][1]
  const outputs: string[] = []

  for (const id of ids) {
    const definition = SOURCE_TEXT_FORMS[id]
    const initial = emptyTextForm()
    expect(initial.type).toBe('')
    expect(initial.size).toBe('')
    expect(canStartText(definition, initial, '', [])).toBe(false)
    const type = definition.fields.find((field) => field.id === 'type')
    const first = type?.options[0]
    if (type && first) {
      const selected = selectTextField(
        { ...initial, size: 'old-size' },
        type,
        first.value
      )
      expect(selected.type).toBe(first.value)
      expect(selected.size).toBe('')
      expect(selectTextField(selected, type, first.value).type).toBe('')
      expect(definition.sizes[first.value]).toHaveLength(3)
    }
    const imageCap = ['gushis2', 'jubens2', 'xiaoshuos2'].includes(id) ? 0 : 9
    expect(definition.caps).toEqual({
      maxImages: imageCap,
      maxDocuments: 5,
      maxFiles: imageCap || 5,
    })
    expect(validTextMaterials(definition, [image])).toBe(imageCap > 0)
    expect(
      validTextMaterials(
        definition,
        Array.from({ length: 5 }, () => document)
      )
    ).toBe(true)
    expect(
      validTextMaterials(
        definition,
        Array.from({ length: 6 }, () => document)
      )
    ).toBe(false)
    expect(
      validTextMaterials(definition, [{ ...document, name: 'program.exe' }])
    ).toBe(false)
    if (imageCap) {
      expect(
        validTextMaterials(
          definition,
          Array.from({ length: 9 }, () => image)
        )
      ).toBe(true)
      expect(
        validTextMaterials(definition, [
          ...Array.from({ length: 9 }, () => image),
          document,
        ])
      ).toBe(false)
    }
    const run = {
      input: `request-${id}`,
      form: { ...initial, _materialText: 'saved material excerpt' },
      materialIds: ['doc'],
    }
    const restored = structuredClone(run)
    const output = makeTextSample(id, run.form, run.input, [document], t)
    expect(
      makeTextSample(id, restored.form, restored.input, [document], t)
    ).toBe(output)
    expect(output).toContain(run.input)
    expect(output).toContain('saved material excerpt')
    expect(output).toContain('\n')
    expect(output).not.toContain('\\n')
    expect(output).not.toContain('PPT')
    outputs.push(output)
  }
  expect(new Set(outputs).size).toBe(8)
  expect(
    SOURCE_TEXT_FORMS.gongwens2.fields.find((field) => field.id === 'type')
      ?.options
  ).toHaveLength(9)
  expect(
    SOURCE_TEXT_FORMS.beikes2.fields.find((field) => field.id === 'type')
      ?.options
  ).toHaveLength(5)
  expect(combinedText(['a'.repeat(80)], 'b'.repeat(50))).toHaveLength(99)

  const novel = SOURCE_TEXT_FORMS.xiaoshuos2
  const intent = novel.fields.find((field) => field.id === 'intent')
  expect(intent).toBeDefined()
  if (!intent) throw new Error('Novel intent contract is missing')
  const study = selectTextField(
    { ...emptyTextForm(), size: 'old', focus: ['科幻'], custom: 'old' },
    intent,
    '拆书学文风'
  )
  expect([study.size, study.focus, study.custom]).toEqual(['', [], ''])
  expect(sourceTextParameters('xiaoshuos2', study)).toEqual({
    创作意图: '拆书学文风',
    拆书项目: ['提炼文风', '拆解结构'],
  })
  expect(canStartText(novel, study, 'requirements alone', [])).toBe(false)
  expect(canStartText(novel, study, '', [document])).toBe(true)
  expect(
    canStartText(novel, { ...study, manuscript: 'book excerpt' }, '', [])
  ).toBe(true)
  expect(
    canStartText(
      novel,
      { ...study, manuscript: 'book excerpt', projects: [] },
      '',
      []
    )
  ).toBe(false)

  // This exercises the real publication token, not React callbacks or store races.
  const session = createTextSession()
  const token = session.capture()
  let resolve: (value: string) => void = () => {
    throw new Error('Deferred work is not ready')
  }
  const pending = new Promise<string>((done) => {
    resolve = done
  })
  const published: string[] = []
  const work = pending.then((value) => {
    if (session.current(token)) published.push(value)
  })
  session.invalidate()
  resolve('late upload')
  await work
  expect(published).toEqual([])
  expect(session.current(session.capture())).toBe(true)
})

it('changes only the managed intent prefix and preserves body quotations', () => {
  const quoted = 'Quoted text: old intent. Keep this exact sentence.'
  expect(
    replaceIntentPhrase('old intent\nUser text', 'old intent', 'new intent')
  ).toBe('new intent\nUser text')
  expect(replaceIntentPhrase(quoted, 'old intent', 'new intent')).toBe(
    `new intent\n${quoted}`
  )
  expect(replaceIntentPhrase('old intent\nUser text', 'old intent', '')).toBe(
    'User text'
  )
  expect(replaceIntentPhrase(quoted, 'old intent', '')).toBe(quoted)
  expect(
    replaceIntentPhrase(`old intent\n${quoted}`, 'old intent', 'new intent')
  ).toBe(`new intent\n${quoted}`)
})
