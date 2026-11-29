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

/**
 * Probes the duration (in seconds) of an audio or video File/URL via browser
 * `HTMLMediaElement` (`new Audio()` / `<video>`). Returns `null` if the
 * environment cannot decode metadata (e.g. headless jsdom or CORS-restricted URL)
 * so callers can degrade gracefully without hanging.
 */
export function probeMediaDuration(
  source: File | string,
  kind: 'audio' | 'video',
  timeoutMs = 4000
): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      resolve(null)
      return
    }

    let objectUrl: string | null = null
    let settled = false
    let el: HTMLAudioElement | HTMLVideoElement

    try {
      if (kind === 'audio' && typeof Audio !== 'undefined') {
        el = new Audio()
      } else {
        el = document.createElement(kind)
      }
    } catch {
      resolve(null)
      return
    }

    const onLoadedMetadata = () => {
      const dur = el.duration
      finish(Number.isFinite(dur) && dur > 0 ? dur : null)
    }
    const onError = () => finish(null)

    const finish = (dur: number | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      el.removeEventListener('loadedmetadata', onLoadedMetadata)
      el.removeEventListener('error', onError)
      try {
        el.removeAttribute('src')
        el.load()
      } catch {
        // ignore cleanup errors in jsdom
      }
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
        objectUrl = null
      }
      resolve(dur)
    }

    const timer = window.setTimeout(() => finish(null), timeoutMs)

    el.preload = 'metadata'
    el.addEventListener('loadedmetadata', onLoadedMetadata, { once: true })
    el.addEventListener('error', onError, { once: true })

    try {
      if (typeof source === 'string') {
        el.src = source
      } else {
        objectUrl = URL.createObjectURL(source)
        el.src = objectUrl
      }
    } catch {
      finish(null)
    }
  })
}
