export interface DocumentSummaryCacheInput {
  documentId: string
  text: string
  threshold: number
  optimize: boolean
}

const summaries = new Map<string, string>()
const MAX_CACHE_ENTRIES = 40

function contentFingerprint(text: string): string {
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `${text.length}:${hash >>> 0}`
}

export function documentSummaryKey(input: DocumentSummaryCacheInput): string {
  return [
    input.documentId,
    contentFingerprint(input.text),
    input.optimize ? 'optimized' : 'full',
    input.threshold,
  ].join('::')
}

export function readDocumentSummary(key: string): string | null {
  return summaries.get(key) ?? null
}

export function saveDocumentSummary(key: string, summary: string): void {
  if (!summary.trim()) return
  if (summaries.size >= MAX_CACHE_ENTRIES) {
    const oldest = summaries.keys().next().value
    if (oldest) summaries.delete(oldest)
  }
  summaries.set(key, summary)
}

export function clearDocumentSummaryCache(): void {
  summaries.clear()
}
