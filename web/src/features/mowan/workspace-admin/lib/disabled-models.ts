/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/

export const MAX_DISABLED_MODEL_RULES = 500
export const MAX_DISABLED_MODEL_PATTERN_LENGTH = 191

export function normalizeDisabledPattern(raw: string): string {
  return raw.trim().replaceAll(/\*+/g, '*')
}

export function isWildcardDisabledRule(pattern: string): boolean {
  return pattern.includes('*')
}

/**
 * Mirrors backend MatchDisabledModelPattern: case-insensitive exact or '*' wildcard match
 * using an iterative two-pointer scan (linear time, no regex backtracking).
 */
export function matchDisabledModelPattern(
  pattern: string,
  modelName: string
): boolean {
  const p = pattern.trim().toLowerCase()
  const s = modelName.trim().toLowerCase()
  if (!p || !s) return false
  if (!p.includes('*')) return p === s

  const pChars = [...p]
  const sChars = [...s]
  let pi = 0
  let si = 0
  let starIdx = -1
  let matchIdx = 0

  while (si < sChars.length) {
    if (pi < pChars.length && pChars[pi] === sChars[si]) {
      pi += 1
      si += 1
    } else if (pi < pChars.length && pChars[pi] === '*') {
      starIdx = pi
      matchIdx = si
      pi += 1
    } else if (starIdx !== -1) {
      pi = starIdx + 1
      matchIdx += 1
      si = matchIdx
    } else {
      return false
    }
  }

  while (pi < pChars.length && pChars[pi] === '*') {
    pi += 1
  }
  return pi === pChars.length
}

export function matchDisabledModelRule(
  patterns: readonly string[],
  modelName: string
): string | null {
  for (const pattern of patterns) {
    if (matchDisabledModelPattern(pattern, modelName)) {
      return pattern
    }
  }
  return null
}

export function parseDisabledModelInput(text: string): {
  valid: string[]
  invalid: string[]
} {
  const tokens = text.split(/[\r\n,，;；]+/)
  const valid: string[] = []
  const invalid: string[] = []
  const seen = new Set<string>()

  for (const token of tokens) {
    const trimmed = token.trim()
    if (!trimmed) continue
    const normalized = normalizeDisabledPattern(trimmed)
    const runeCount = [...normalized].length
    if (
      /\s/.test(normalized) ||
      normalized.includes('\0') ||
      runeCount > MAX_DISABLED_MODEL_PATTERN_LENGTH
    ) {
      invalid.push(trimmed)
      continue
    }
    const key = normalized.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    valid.push(normalized)
  }

  return { valid, invalid }
}

export function mergeDisabledModelPatterns(
  existing: readonly string[],
  toAdd: readonly string[]
): string[] {
  const next: string[] = []
  const seen = new Set<string>()
  for (const raw of [...existing, ...toAdd]) {
    const normalized = normalizeDisabledPattern(raw)
    if (!normalized) continue
    const key = normalized.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    next.push(normalized)
  }
  return next
}

export function removeDisabledModelPattern(
  existing: readonly string[],
  target: string
): string[] {
  const targetKey = normalizeDisabledPattern(target).toLowerCase()
  return existing.filter(
    (entry) => normalizeDisabledPattern(entry).toLowerCase() !== targetKey
  )
}
