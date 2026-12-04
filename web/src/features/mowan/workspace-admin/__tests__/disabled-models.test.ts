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
import { describe, expect, it } from 'vitest'

import {
  isWildcardDisabledRule,
  matchDisabledModelPattern,
  matchDisabledModelRule,
  mergeDisabledModelPatterns,
  parseDisabledModelInput,
  removeDisabledModelPattern,
} from '../lib/disabled-models'

describe('workspace disabled-models utilities', () => {
  it('matches exact and wildcard rules case-insensitively', () => {
    expect(matchDisabledModelPattern('gpt-3.5-turbo', 'GPT-3.5-TURBO')).toBe(
      true
    )
    expect(
      matchDisabledModelPattern('gpt-3.5-turbo', 'gpt-3.5-turbo-16k')
    ).toBe(false)
    expect(
      matchDisabledModelPattern('text-embedding-*', 'text-embedding-3-small')
    ).toBe(true)
    expect(matchDisabledModelPattern('*-rerank', 'bge-rerank')).toBe(true)
    expect(matchDisabledModelPattern('*-rerank', 'bge-rerank-v2')).toBe(false)
    expect(matchDisabledModelPattern('*embed*', 'bge-m3-embed-v1')).toBe(true)
    expect(matchDisabledModelPattern('a*b*c', 'axxxbyyyc')).toBe(true)
    expect(matchDisabledModelPattern('a*b*c', 'axxxbyyy')).toBe(false)
    expect(matchDisabledModelPattern('', 'gpt-4o')).toBe(false)

    expect(isWildcardDisabledRule('text-embedding-*')).toBe(true)
    expect(isWildcardDisabledRule('gpt-4o')).toBe(false)
    expect(
      matchDisabledModelRule(
        ['gpt-3.5-turbo', 'text-embedding-*'],
        'text-embedding-ada-002'
      )
    ).toBe('text-embedding-*')
  })

  it('parses multi-line and comma/semicolon inputs, collapses wildcards, and rejects invalid tokens', () => {
    const res = parseDisabledModelInput(
      `gpt-3.5-turbo, text-embedding-**;\nGPT-3.5-TURBO，*-rerank\ninvalid pattern\n${'a'.repeat(192)}`
    )
    expect(res.valid).toEqual(['gpt-3.5-turbo', 'text-embedding-*', '*-rerank'])
    expect(res.invalid).toHaveLength(2)
    expect(res.invalid[0]).toBe('invalid pattern')
  })

  it('merges and removes patterns case-insensitively without duplicates', () => {
    const merged = mergeDisabledModelPatterns(
      ['gpt-3.5-turbo', 'text-embedding-*'],
      ['GPT-3.5-TURBO', '*-rerank']
    )
    expect(merged).toEqual(['gpt-3.5-turbo', 'text-embedding-*', '*-rerank'])
    expect(removeDisabledModelPattern(merged, 'GPT-3.5-TURBO')).toEqual([
      'text-embedding-*',
      '*-rerank',
    ])
  })
})
