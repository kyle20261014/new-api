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
export type MowanClientPlatform = 'web' | 'desktop' | 'mobile'

export type MowanClientOS =
  | 'windows'
  | 'macos'
  | 'linux'
  | 'android'
  | 'ios'
  | 'unknown'

export type MowanResolvedTheme = 'light' | 'dark'

export interface MowanClientInfo {
  platform: MowanClientPlatform
  os: MowanClientOS
  version: string
  channel: string
}

export interface MowanSaveFilePayload {
  filename: string
  mimeType: string
  base64: string
}

export interface MowanUpdateCheckResult {
  supported: boolean
  available: boolean
  version?: string
  message?: string
}

export interface MowanNativeBridge {
  getClientInfo(): Promise<MowanClientInfo> | MowanClientInfo
  syncTheme(theme: MowanResolvedTheme): Promise<void> | void
  openExternalUrl(url: string): Promise<void> | void
  saveBase64File?(payload: MowanSaveFilePayload): Promise<boolean>
  checkForUpdates?(): Promise<MowanUpdateCheckResult>
  navigateInternalPath?(path: string): Promise<void> | void
}

export interface MowanNativeNavigateDetail {
  path: string
}

export const MOWAN_NATIVE_NAVIGATE_EVENT = 'mowan:native-navigate'

interface CapacitorRuntimeHint {
  isNativePlatform?: () => boolean
  getPlatform?: () => string
}

declare global {
  interface Window {
    __MOWAN_BRIDGE__?: MowanNativeBridge
    __MOWAN_BRIDGE_ROUTER_BOUND__?: boolean
    __TAURI_INTERNALS__?: unknown
    Capacitor?: CapacitorRuntimeHint
  }
}
