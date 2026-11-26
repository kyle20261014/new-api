import type { IndependentNode } from '../../data/source-independent-state'

/** Source XinJianZuoPinTanChuang.Te; local text splitting only, never an AI script call. */
export function avatarScriptSegments(text: string): IndependentNode[] {
  const chunks: string[] = []
  for (const paragraph of text.split(/\n\s*\n/)) {
    let current = ''
    const sentences = paragraph
      .replaceAll(/\s+/g, ' ')
      .trim()
      .replaceAll(/([。！？!?；;])/g, '$1\0')
      .split('\0')
      .filter(Boolean)
    for (const sentence of sentences) {
      if ([...(current + sentence)].length > 200 && current) {
        chunks.push(current.trim())
        current = ''
      }
      current += sentence
    }
    if (current.trim()) chunks.push([...current.trim()].slice(0, 300).join(''))
  }
  return chunks
    .filter(Boolean)
    .slice(0, 20)
    .map((value, index) => ({
      id: `avatar-segment-${index + 1}`,
      kind: 'text',
      text: [...value].slice(0, 300).join(''),
      x: 0,
      y: index * 80,
      stage: 'avatar-script',
      params: { avatarOutfit: '', avatarAction: '' },
    }))
}

export function avatarProductIds(value: unknown): string[] {
  if (typeof value !== 'string') return []
  let decoded: unknown
  try {
    decoded = JSON.parse(value)
  } catch {
    return []
  }
  return Array.isArray(decoded)
    ? [
        ...new Set(
          decoded.filter((item): item is string => typeof item === 'string')
        ),
      ].slice(0, 2)
    : []
}
