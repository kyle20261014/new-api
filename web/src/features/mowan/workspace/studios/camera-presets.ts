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

export type CameraCategoryId =
  | 'all'
  | 'basic'
  | 'push_pull'
  | 'pan_tilt'
  | 'orbit'
  | 'special'

export interface CameraPresetItem {
  key: string
  category: Exclude<CameraCategoryId, 'all'>
  labelKey: string
  descKey: string
  staticSrc: string
  animSrc: string
  isFixed?: boolean
}

export const CAMERA_MAX_SELECT = 3

const YUNJING_BASE = '/images/mowan/workspace/yunjing'

function makeCameraPreset(
  key: string,
  category: Exclude<CameraCategoryId, 'all'>,
  isFixed = false
): CameraPresetItem {
  return {
    key,
    category,
    labelKey: `workspace.cameraPlaza.presets.${key}.label`,
    descKey: `workspace.cameraPlaza.presets.${key}.desc`,
    staticSrc: `${YUNJING_BASE}/${key}.webp`,
    animSrc: `${YUNJING_BASE}/${key}-anim.webp`,
    isFixed,
  }
}

export const CAMERA_CATEGORY_TABS: ReadonlyArray<{
  id: CameraCategoryId
  labelKey: string
}> = [
  { id: 'all', labelKey: 'workspace.cameraPlaza.tabs.all' },
  { id: 'basic', labelKey: 'workspace.cameraPlaza.tabs.basic' },
  { id: 'push_pull', labelKey: 'workspace.cameraPlaza.tabs.pushPull' },
  { id: 'pan_tilt', labelKey: 'workspace.cameraPlaza.tabs.panTilt' },
  { id: 'orbit', labelKey: 'workspace.cameraPlaza.tabs.orbit' },
  { id: 'special', labelKey: 'workspace.cameraPlaza.tabs.special' },
]

/**
 * Exact 23 Camera Plaza presets mapped 1:1 to the 46 local WebP files
 * (`<key>.webp` + `<key>-anim.webp`) under `web/public/images/mowan/workspace/yunjing/`.
 */
export const CAMERA_PRESETS: ReadonlyArray<CameraPresetItem> = [
  // 1. Basic (1)
  makeCameraPreset('fixed', 'basic', true),

  // 2. Push / Pull / Zoom (5)
  makeCameraPreset('push_in', 'push_pull'),
  makeCameraPreset('pull_out', 'push_pull'),
  makeCameraPreset('zoom_in', 'push_pull'),
  makeCameraPreset('zoom_out', 'push_pull'),
  makeCameraPreset('dolly_zoom', 'push_pull'),

  // 3. Pan / Tilt / Truck / Vertical (8)
  makeCameraPreset('pan_left', 'pan_tilt'),
  makeCameraPreset('pan_right', 'pan_tilt'),
  makeCameraPreset('tilt_up', 'pan_tilt'),
  makeCameraPreset('tilt_down', 'pan_tilt'),
  makeCameraPreset('truck_left', 'pan_tilt'),
  makeCameraPreset('truck_right', 'pan_tilt'),
  makeCameraPreset('rise', 'pan_tilt'),
  makeCameraPreset('descend', 'pan_tilt'),

  // 4. Orbit / Roll (4)
  makeCameraPreset('orbit_360', 'orbit'),
  makeCameraPreset('orbit_up', 'orbit'),
  makeCameraPreset('orbit_down', 'orbit'),
  makeCameraPreset('roll_push', 'orbit'),

  // 5. Special Perspectives (5)
  makeCameraPreset('follow', 'special'),
  makeCameraPreset('handheld', 'special'),
  makeCameraPreset('aerial', 'special'),
  makeCameraPreset('drone', 'special'),
  makeCameraPreset('first_person', 'special'),
]

export const CAMERA_PRESET_MAP = new Map<string, CameraPresetItem>(
  CAMERA_PRESETS.map((item) => [item.key, item])
)

export type CameraToggleReason =
  | 'added'
  | 'removed'
  | 'fixed_replaced_others'
  | 'other_replaced_fixed'
  | 'max_limit_reached'

/**
 * Pure selection rule enforcing A14 Camera Plaza invariants:
 * - `fixed` is strictly mutually exclusive with every dynamic camera movement
 * - Maximum 3 non-fixed movements can be combined simultaneously
 */
export function toggleCameraSelection(
  current: string[],
  key: string
): { next: string[]; reason: CameraToggleReason } {
  if (current.includes(key)) {
    return {
      next: current.filter((k) => k !== key),
      reason: 'removed',
    }
  }
  if (key === 'fixed') {
    const hadOthers = current.length > 0
    return {
      next: ['fixed'],
      reason: hadOthers ? 'fixed_replaced_others' : 'added',
    }
  }
  if (current.includes('fixed')) {
    return {
      next: [key],
      reason: 'other_replaced_fixed',
    }
  }
  if (current.length >= CAMERA_MAX_SELECT) {
    return {
      next: current,
      reason: 'max_limit_reached',
    }
  }
  return {
    next: [...current, key],
    reason: 'added',
  }
}
