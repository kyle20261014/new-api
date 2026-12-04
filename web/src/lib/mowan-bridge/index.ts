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
import {
  MOWAN_NATIVE_NAVIGATE_EVENT,
  type MowanClientInfo,
  type MowanNativeNavigateDetail,
  type MowanResolvedTheme,
  type MowanSaveFilePayload,
  type MowanUpdateCheckResult,
} from './contract'
import {
  detectBrowserOS,
  getNativeBridge,
  isDesktopApp,
  isMobileApp,
  isNativeApp,
} from './detect'

export type {
  MowanClientInfo,
  MowanClientOS,
  MowanClientPlatform,
  MowanNativeBridge,
  MowanResolvedTheme,
  MowanSaveFilePayload,
  MowanUpdateCheckResult,
} from './contract'
export { isDesktopApp, isMobileApp, isNativeApp }

export function isSafeInternalPath(rawPath: string): boolean {
  const trimmed = rawPath.trim()
  return (
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//') &&
    !trimmed.includes('\r') &&
    !trimmed.includes('\n') &&
    !trimmed.includes('\\')
  )
}

export async function getClientInfo(): Promise<MowanClientInfo> {
  const bridge = getNativeBridge()
  if (bridge) {
    try {
      return await bridge.getClientInfo()
    } catch {
      // Fall back to runtime heuristics if the bridge call fails.
    }
  }

  if (isMobileApp()) {
    const capPlatform = window.Capacitor?.getPlatform?.()
    return {
      platform: 'mobile',
      os:
        capPlatform === 'ios' || capPlatform === 'android'
          ? capPlatform
          : detectBrowserOS(),
      version: 'mobile',
      channel: 'mobile-capacitor',
    }
  }

  return {
    platform: isDesktopApp() ? 'desktop' : 'web',
    os: detectBrowserOS(),
    version: 'web',
    channel: isDesktopApp() ? 'desktop-tauri' : 'browser',
  }
}

export function syncNativeTheme(theme: MowanResolvedTheme): void {
  const bridge = getNativeBridge()
  if (!bridge) return
  try {
    void Promise.resolve(bridge.syncTheme(theme)).catch(() => {
      // Ignore bridge theme sync errors so browser/UI rendering is unaffected.
    })
  } catch {
    // Ignore synchronous bridge errors.
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  const bridge = getNativeBridge()
  if (bridge) {
    await bridge.openExternalUrl(url)
    return
  }
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}

export async function saveBase64File(
  payload: MowanSaveFilePayload
): Promise<boolean> {
  const bridge = getNativeBridge()
  if (!bridge?.saveBase64File) {
    return false
  }
  return bridge.saveBase64File(payload)
}

export async function checkNativeUpdates(): Promise<MowanUpdateCheckResult> {
  const bridge = getNativeBridge()
  if (!bridge?.checkForUpdates) {
    return {
      supported: false,
      available: false,
    }
  }
  return bridge.checkForUpdates()
}

export function initMowanBridge(
  onNavigate: (path: string) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => {}
  }

  const handleNavigate = (event: Event): void => {
    const customEvent = event as CustomEvent<MowanNativeNavigateDetail>
    const nextPath = customEvent.detail?.path
    if (typeof nextPath !== 'string' || !isSafeInternalPath(nextPath)) {
      return
    }
    onNavigate(nextPath.trim())
  }

  window.__MOWAN_BRIDGE_ROUTER_BOUND__ = true
  window.addEventListener(MOWAN_NATIVE_NAVIGATE_EVENT, handleNavigate)

  return () => {
    window.removeEventListener(MOWAN_NATIVE_NAVIGATE_EVENT, handleNavigate)
    window.__MOWAN_BRIDGE_ROUTER_BOUND__ = false
  }
}
