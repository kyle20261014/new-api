export const DRAFT_KEY_PREFIX = 'mowan-llm-demo-draft-'

export function clearComposerDrafts(): void {
  try {
    const keys = Array.from(
      { length: window.localStorage.length },
      (_, index) => window.localStorage.key(index)
    )
    for (const key of keys) {
      if (key?.startsWith(DRAFT_KEY_PREFIX)) {
        window.localStorage.removeItem(key)
      }
    }
  } catch {
    // Draft cleanup is best-effort in restricted storage.
  }
}
