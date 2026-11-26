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
import type { CSSProperties } from 'react'

import type { WorkspaceThemePreset } from '../types'

export function parseHexRgb(hex: string): [number, number, number] | null {
  const trimmed = hex.trim()
  const match = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(trimmed)
  if (!match) return null
  const raw = match[1]
  const full =
    raw.length === 3
      ? `${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`
      : raw
  const r = Number.parseInt(full.slice(0, 2), 16)
  const g = Number.parseInt(full.slice(2, 4), 16)
  const b = Number.parseInt(full.slice(4, 6), 16)
  return [r, g, b]
}

function srgbChannelToLinear(channel255: number): number {
  const c = channel255 / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/**
 * Computes WCAG 2.1 relative luminance in [0, 1].
 */
export function relativeLuminance(hex: string): number {
  const rgb = parseHexRgb(hex)
  if (!rgb) return 0
  const r = srgbChannelToLinear(rgb[0])
  const g = srgbChannelToLinear(rgb[1])
  const b = srgbChannelToLinear(rgb[2])
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function wcagContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA)
  const l2 = relativeLuminance(hexB)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

/**
 * Determines whether a custom HEX background requires dark text ('light' surface mode)
 * or light text ('dark' surface mode) using WCAG relative luminance threshold (~0.179).
 */
export function resolveColorModeFromHex(hex: string): 'light' | 'dark' {
  return relativeLuminance(hex) > 0.179 ? 'light' : 'dark'
}

export interface ResolvedWorkspacePalette {
  mode: 'light' | 'dark'
  tint: 'green' | 'blue' | 'custom' | null
  tintPage: string | null
  bgHex: string
  fgHex: string
  style: CSSProperties
}

export function resolveWorkspacePalette(options: {
  preset: WorkspaceThemePreset
  customBgColor: string
  customBgUrl: string
  systemPrefersDark: boolean
}): ResolvedWorkspacePalette {
  const customHex = options.customBgColor.trim()
  let mode: 'light' | 'dark' = 'dark'
  let tint: 'green' | 'blue' | 'custom' | null = null
  let tintPage: string | null = null
  let bgHex = '#0f1219'
  let sidebarHex = '#141822'
  let cardHex = '#181d29'
  let fgHex = '#f1f5f9'
  let mutedHex = '#94a3b8'
  let borderCss = 'rgba(148, 163, 184, 0.18)'

  if (customHex && parseHexRgb(customHex)) {
    mode = resolveColorModeFromHex(customHex)
    bgHex = customHex.startsWith('#') ? customHex : `#${customHex}`
    if (mode === 'light') {
      tint = 'custom'
      tintPage = bgHex
      sidebarHex = 'rgba(255, 255, 255, 0.78)'
      cardHex = 'rgba(255, 255, 255, 0.92)'
      fgHex = '#0f172a'
      mutedHex = '#475569'
      borderCss = 'rgba(15, 23, 42, 0.14)'
    } else {
      sidebarHex = 'rgba(15, 18, 26, 0.82)'
      cardHex = 'rgba(22, 27, 38, 0.92)'
      fgHex = '#f8fafc'
      mutedHex = '#cbd5e1'
      borderCss = 'rgba(248, 250, 252, 0.16)'
    }
  } else {
    let effectivePreset: Exclude<WorkspaceThemePreset, 'system'> = 'dark'
    if (options.preset === 'system') {
      effectivePreset = options.systemPrefersDark ? 'dark' : 'light'
    } else {
      effectivePreset = options.preset
    }

    if (effectivePreset === 'light') {
      mode = 'light'
      bgHex = '#f6f8fb'
      sidebarHex = '#ffffff'
      cardHex = '#ffffff'
      fgHex = '#0f172a'
      mutedHex = '#475569'
      borderCss = 'rgba(15, 23, 42, 0.12)'
    } else if (effectivePreset === 'mint') {
      mode = 'light'
      tint = 'green'
      bgHex = '#ebf6ef'
      sidebarHex = '#f5fbf7'
      cardHex = '#ffffff'
      fgHex = '#0c291e'
      mutedHex = '#335c4b'
      borderCss = 'rgba(12, 41, 30, 0.14)'
    } else if (effectivePreset === 'sky') {
      mode = 'light'
      tint = 'blue'
      bgHex = '#eaf3fc'
      sidebarHex = '#f4f9fe'
      cardHex = '#ffffff'
      fgHex = '#0c2340'
      mutedHex = '#365475'
      borderCss = 'rgba(12, 35, 64, 0.14)'
    }
  }

  let bgImageCss = 'none'
  const rawBgUrl = options.customBgUrl.trim()
  if (rawBgUrl) {
    if (
      rawBgUrl.startsWith('radial-gradient(') ||
      rawBgUrl.startsWith('linear-gradient(') ||
      rawBgUrl.startsWith('url(')
    ) {
      bgImageCss = rawBgUrl
    } else {
      bgImageCss = `url("${rawBgUrl}")`
    }
  }

  const style = {
    '--ws-bg': bgHex,
    '--ws-sidebar-bg': sidebarHex,
    '--ws-card-bg': cardHex,
    '--ws-fg': fgHex,
    '--ws-muted': mutedHex,
    '--ws-border': borderCss,
    '--ws-bg-image': bgImageCss,
    ...(tintPage ? { '--tint-page': tintPage } : {}),
  } as CSSProperties

  return { mode, tint, tintPage, bgHex, fgHex, style }
}
