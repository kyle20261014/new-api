import { beforeEach, describe, expect, it } from 'vitest'

import {
  clearDocumentSummaryCache,
  documentSummaryKey,
  readDocumentSummary,
  saveDocumentSummary,
} from '../document-summary-cache'

describe('document summary cache', () => {
  beforeEach(() => clearDocumentSummaryCache())

  it('reuses the same content/settings key and invalidates changed text', () => {
    const first = documentSummaryKey({
      documentId: 'doc-1',
      text: 'Kestrel brief v1',
      threshold: 100,
      optimize: true,
    })
    saveDocumentSummary(first, 'Cached kestrel summary')
    expect(readDocumentSummary(first)).toBe('Cached kestrel summary')

    const updated = documentSummaryKey({
      documentId: 'doc-1',
      text: 'Kestrel brief v2 with new budget',
      threshold: 100,
      optimize: true,
    })
    expect(updated).not.toBe(first)
    expect(readDocumentSummary(updated)).toBeNull()
  })
})
