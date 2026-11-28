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

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import {
  WORKSPACE_LIGHT_SWATCHES,
  WORKSPACE_LOCALE_ITEMS,
  WORKSPACE_THEME_PRESETS,
  storedLocaleToUiCode,
  uiCodeToStoredLocale,
} from '../constants'
import {
  parseHexRgb,
  relativeLuminance,
  resolveColorModeFromHex,
  resolveWorkspacePalette,
  wcagContrastRatio,
} from '../lib/theme'

describe('workspace theme WCAG luminance contrast & 7-locale switching (A2)', () => {
  it('maintains WCAG AA >= 4.5:1 foreground/background contrast across all 5 presets', () => {
    for (const preset of WORKSPACE_THEME_PRESETS) {
      for (const systemDark of [true, false]) {
        const palette = resolveWorkspacePalette({
          preset: preset.id,
          customBgColor: '',
          customBgUrl: '',
          systemPrefersDark: systemDark,
        })
        const ratio = wcagContrastRatio(palette.bgHex, palette.fgHex)
        expect(ratio).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('auto-switches light/dark foreground text for all 8 swatches & arbitrary HEX colors', () => {
    expect(WORKSPACE_LIGHT_SWATCHES).toHaveLength(8)
    for (const swatch of WORKSPACE_LIGHT_SWATCHES) {
      expect(parseHexRgb(swatch)).not.toBeNull()
      expect(resolveColorModeFromHex(swatch)).toBe('light')
      const palette = resolveWorkspacePalette({
        preset: 'dark',
        customBgColor: swatch,
        customBgUrl: '',
        systemPrefersDark: true,
      })
      expect(palette.mode).toBe('light')
      expect(wcagContrastRatio(palette.bgHex, palette.fgHex)).toBeGreaterThan(7)
    }

    const deepDark = resolveWorkspacePalette({
      preset: 'light',
      customBgColor: '#101827',
      customBgUrl: '',
      systemPrefersDark: false,
    })
    expect(deepDark.mode).toBe('dark')
    expect(wcagContrastRatio(deepDark.bgHex, deepDark.fgHex)).toBeGreaterThan(
      10
    )

    const brightCream = resolveWorkspacePalette({
      preset: 'dark',
      customBgColor: '#fffbeb',
      customBgUrl: '/api/mowan/workspace/uploads/wsu_demo123',
      systemPrefersDark: true,
    })
    expect(brightCream.mode).toBe('light')
    expect(
      wcagContrastRatio(brightCream.bgHex, brightCream.fgHex)
    ).toBeGreaterThan(12)
    expect((brightCream.style as Record<string, string>)['--ws-bg-image']).toBe(
      'url("/api/mowan/workspace/uploads/wsu_demo123")'
    )

    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 3)
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 3)
  })

  it('maps all 7 workspace locales cleanly and formats numbers via toIntlLocale without RangeError', () => {
    expect(WORKSPACE_LOCALE_ITEMS).toHaveLength(7)
    const expectedStored = ['zh', 'zh-TW', 'en', 'fr', 'ja', 'ru', 'vi']
    expect(WORKSPACE_LOCALE_ITEMS.map((item) => item.stored)).toEqual(
      expectedStored
    )

    for (const item of WORKSPACE_LOCALE_ITEMS) {
      const uiCode = storedLocaleToUiCode(item.stored)
      expect(uiCode).toBe(item.uiCode)
      expect(uiCodeToStoredLocale(uiCode)).toBe(item.stored)

      const intlTag = toIntlLocale(uiCode)
      expect(() =>
        new Intl.NumberFormat(intlTag).format(12345.67)
      ).not.toThrow()
      expect(formatNumber(46, intlTag)).toBeTruthy()
    }

    // Fallback safety on unknown codes
    expect(storedLocaleToUiCode('unknown-locale')).toBe('zhCN')
    expect(uiCodeToStoredLocale('unknown-locale')).toBe('zh')
  })
})
