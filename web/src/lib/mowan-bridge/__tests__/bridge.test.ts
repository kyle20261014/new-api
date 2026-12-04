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
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  MOWAN_NATIVE_NAVIGATE_EVENT,
  type MowanNativeBridge,
} from '../contract'
import {
  checkNativeUpdates,
  getClientInfo,
  initMowanBridge,
  isDesktopApp,
  isMobileApp,
  isNativeApp,
  isSafeInternalPath,
  openExternalUrl,
  saveBase64File,
  syncNativeTheme,
} from '../index'

afterEach(() => {
  delete window.__MOWAN_BRIDGE__
  delete window.__MOWAN_BRIDGE_ROUTER_BOUND__
  delete window.__TAURI_INTERNALS__
  delete window.Capacitor
  vi.restoreAllMocks()
})

describe('mowan-bridge', () => {
  it('falls back cleanly to browser behavior when no native bridge is injected', async () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)

    expect(isDesktopApp()).toBe(false)
    expect(isMobileApp()).toBe(false)
    expect(isNativeApp()).toBe(false)

    const info = await getClientInfo()
    expect(info.platform).toBe('web')
    expect(info.channel).toBe('browser')

    syncNativeTheme('dark')
    await openExternalUrl('https://example.com')
    expect(openSpy).toHaveBeenCalledWith(
      'https://example.com',
      '_blank',
      'noopener,noreferrer'
    )

    const saved = await saveBase64File({
      filename: 'chat.md',
      mimeType: 'text/markdown',
      base64: 'SGVsbG8=',
    })
    expect(saved).toBe(false)

    const update = await checkNativeUpdates()
    expect(update).toEqual({ supported: false, available: false })
  })

  it('delegates calls to window.__MOWAN_BRIDGE__ when running inside desktop shell', async () => {
    const bridge: MowanNativeBridge = {
      getClientInfo: vi.fn().mockResolvedValue({
        platform: 'desktop',
        os: 'windows',
        version: '0.1.0',
        channel: 'desktop-tauri',
      }),
      syncTheme: vi.fn().mockResolvedValue(undefined),
      openExternalUrl: vi.fn().mockResolvedValue(undefined),
      saveBase64File: vi.fn().mockResolvedValue(true),
      checkForUpdates: vi.fn().mockResolvedValue({
        supported: true,
        available: false,
      }),
    }
    window.__TAURI_INTERNALS__ = {}
    window.__MOWAN_BRIDGE__ = bridge

    expect(isDesktopApp()).toBe(true)
    expect(isNativeApp()).toBe(true)

    const info = await getClientInfo()
    expect(info).toEqual({
      platform: 'desktop',
      os: 'windows',
      version: '0.1.0',
      channel: 'desktop-tauri',
    })

    syncNativeTheme('light')
    expect(bridge.syncTheme).toHaveBeenCalledWith('light')

    await openExternalUrl('https://docs.example.com')
    expect(bridge.openExternalUrl).toHaveBeenCalledWith(
      'https://docs.example.com'
    )

    const saved = await saveBase64File({
      filename: 'report.md',
      mimeType: 'text/markdown',
      base64: 'SGVsbG8=',
    })
    expect(saved).toBe(true)
    expect(bridge.saveBase64File).toHaveBeenCalledOnce()

    const update = await checkNativeUpdates()
    expect(update).toEqual({ supported: true, available: false })
  })

  it('detects Capacitor mobile runtime when window.Capacitor is active', async () => {
    window.Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'ios',
    }

    expect(isMobileApp()).toBe(true)
    expect(isNativeApp()).toBe(true)

    const info = await getClientInfo()
    expect(info).toEqual({
      platform: 'mobile',
      os: 'ios',
      version: 'mobile',
      channel: 'mobile-capacitor',
    })
  })

  it('handles safe native navigation events and rejects unsafe paths', () => {
    const navigateSpy = vi.fn()
    const cleanup = initMowanBridge(navigateSpy)

    expect(window.__MOWAN_BRIDGE_ROUTER_BOUND__).toBe(true)
    expect(isSafeInternalPath('/workspace?tab=chat')).toBe(true)
    expect(isSafeInternalPath('//evil.example/phish')).toBe(false)
    expect(isSafeInternalPath('https://evil.example')).toBe(false)
    expect(isSafeInternalPath('/bad\npath')).toBe(false)

    window.dispatchEvent(
      new CustomEvent(MOWAN_NATIVE_NAVIGATE_EVENT, {
        detail: { path: '/workspace' },
      })
    )
    window.dispatchEvent(
      new CustomEvent(MOWAN_NATIVE_NAVIGATE_EVENT, {
        detail: { path: '//evil.example' },
      })
    )

    expect(navigateSpy).toHaveBeenCalledTimes(1)
    expect(navigateSpy).toHaveBeenCalledWith('/workspace')

    cleanup()
    expect(window.__MOWAN_BRIDGE_ROUTER_BOUND__).toBe(false)

    window.dispatchEvent(
      new CustomEvent(MOWAN_NATIVE_NAVIGATE_EVENT, {
        detail: { path: '/wallet' },
      })
    )
    expect(navigateSpy).toHaveBeenCalledTimes(1)
  })
})
