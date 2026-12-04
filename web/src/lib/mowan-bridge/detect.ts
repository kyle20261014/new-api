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
import type { MowanClientOS, MowanNativeBridge } from './contract'

export function getNativeBridge(): MowanNativeBridge | null {
  if (typeof window === 'undefined') return null
  return window.__MOWAN_BRIDGE__ ?? null
}

export function isDesktopApp(): boolean {
  if (typeof window === 'undefined') return false
  return Boolean(window.__TAURI_INTERNALS__)
}

export function isMobileApp(): boolean {
  if (typeof window === 'undefined') return false
  const capacitor = window.Capacitor
  if (capacitor && typeof capacitor.isNativePlatform === 'function') {
    return capacitor.isNativePlatform()
  }
  return false
}

export function isNativeApp(): boolean {
  return isDesktopApp() || isMobileApp() || getNativeBridge() !== null
}

export function detectBrowserOS(): MowanClientOS {
  if (typeof navigator === 'undefined') return 'unknown'
  const ua = navigator.userAgent.toLowerCase()
  if (ua.includes('android')) return 'android'
  if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) {
    return 'ios'
  }
  if (ua.includes('windows')) return 'windows'
  if (ua.includes('mac os') || ua.includes('macintosh')) return 'macos'
  if (ua.includes('linux')) return 'linux'
  return 'unknown'
}
