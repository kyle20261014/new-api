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
import type { MediaOperationId, MediaOperationParams } from './types'

export interface ClientCanvasResult {
  blob: Blob
  objectUrl: string
  mimeType: string
  width: number
  height: number
  sizeBytes: number
  filename: string
}

const CLIENT_CANVAS_OPS = new Set<MediaOperationId>([
  'convert',
  'compress',
  'resize',
  'crop',
  'rotate',
  'flip',
])

export function supportsClientCanvasFastPath(op: MediaOperationId): boolean {
  return CLIENT_CANVAS_OPS.has(op)
}

function targetMimeFromFormat(format?: string): { mime: string; ext: string } {
  const norm = (format ?? 'png').toLowerCase()
  if (norm === 'jpeg' || norm === 'jpg') {
    return { mime: 'image/jpeg', ext: '.jpg' }
  }
  if (norm === 'webp') {
    return { mime: 'image/webp', ext: '.webp' }
  }
  return { mime: 'image/png', ext: '.png' }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.addEventListener('load', () => resolve(img), { once: true })
    img.addEventListener(
      'error',
      () => reject(new Error('Failed to decode image in browser')),
      { once: true }
    )
    img.src = src
  })
}

/**
 * Browser HTML5 Canvas fast-path processor for the 6 simple image operations
 * (`convert`, `compress`, `resize`, `crop`, `rotate`, `flip`). Falls back cleanly
 * to the server `ffmpeg` queue when GIF output, persistence, or full fidelity is needed.
 */
export async function processImageWithCanvas(params: {
  source: File | string
  baseFilename: string
  operation: MediaOperationId
  opParams: MediaOperationParams
}): Promise<ClientCanvasResult> {
  if (!supportsClientCanvasFastPath(params.operation)) {
    throw new Error(
      `Operation ${params.operation} requires server ffmpeg processing`
    )
  }
  if (params.opParams.format === 'gif') {
    throw new Error('GIF encoding uses server ffmpeg processing')
  }

  let objectSrcToRevoke: string | null = null
  const imgSrc =
    typeof params.source === 'string'
      ? params.source
      : (objectSrcToRevoke = URL.createObjectURL(params.source))

  try {
    const img = await loadImageElement(imgSrc)
    const srcW = img.naturalWidth || img.width
    const srcH = img.naturalHeight || img.height

    let dstW = srcW
    let dstH = srcH
    const op = params.operation
    const p = params.opParams

    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable')
    }

    if (op === 'resize') {
      const keep = p.keep_aspect !== false
      if (p.width && p.height) {
        if (keep) {
          const ratio = Math.min(p.width / srcW, p.height / srcH)
          dstW = Math.max(16, Math.round(srcW * ratio))
          dstH = Math.max(16, Math.round(srcH * ratio))
        } else {
          dstW = p.width
          dstH = p.height
        }
      } else if (p.width) {
        dstW = p.width
        dstH = Math.max(16, Math.round((srcH * p.width) / srcW))
      } else if (p.height) {
        dstH = p.height
        dstW = Math.max(16, Math.round((srcW * p.height) / srcH))
      }
      canvas.width = dstW
      canvas.height = dstH
      ctx.drawImage(img, 0, 0, dstW, dstH)
    } else if (op === 'compress' && p.max_width && srcW > p.max_width) {
      dstW = p.max_width
      dstH = Math.max(16, Math.round((srcH * p.max_width) / srcW))
      canvas.width = dstW
      canvas.height = dstH
      ctx.drawImage(img, 0, 0, dstW, dstH)
    } else if (op === 'crop') {
      const cx = Math.max(0, Math.min(p.x ?? 0, srcW - 1))
      const cy = Math.max(0, Math.min(p.y ?? 0, srcH - 1))
      const cw = Math.max(1, Math.min(p.width ?? srcW, srcW - cx))
      const ch = Math.max(1, Math.min(p.height ?? srcH, srcH - cy))
      dstW = cw
      dstH = ch
      canvas.width = cw
      canvas.height = ch
      ctx.drawImage(img, cx, cy, cw, ch, 0, 0, cw, ch)
    } else if (op === 'rotate') {
      const deg = p.degrees ?? 90
      const rad = (deg * Math.PI) / 180
      const cos = Math.abs(Math.cos(rad))
      const sin = Math.abs(Math.sin(rad))
      dstW = Math.max(1, Math.round(srcW * cos + srcH * sin))
      dstH = Math.max(1, Math.round(srcW * sin + srcH * cos))
      canvas.width = dstW
      canvas.height = dstH
      ctx.translate(dstW / 2, dstH / 2)
      ctx.rotate(rad)
      ctx.drawImage(img, -srcW / 2, -srcH / 2)
    } else if (op === 'flip') {
      const dir = p.direction ?? 'horizontal'
      canvas.width = srcW
      canvas.height = srcH
      const scaleX = dir === 'horizontal' || dir === 'both' ? -1 : 1
      const scaleY = dir === 'vertical' || dir === 'both' ? -1 : 1
      ctx.translate(scaleX < 0 ? srcW : 0, scaleY < 0 ? srcH : 0)
      ctx.scale(scaleX, scaleY)
      ctx.drawImage(img, 0, 0)
    } else {
      canvas.width = srcW
      canvas.height = srcH
      ctx.drawImage(img, 0, 0)
    }

    const { mime, ext } = targetMimeFromFormat(p.format)
    const qualityRatio = Math.max(0.05, Math.min(1, (p.quality ?? 85) / 100))

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Canvas encoding failed'))),
        mime,
        qualityRatio
      )
    })

    const stem = params.baseFilename.replace(/\.[^.]+$/, '') || 'image'
    return {
      blob,
      objectUrl: URL.createObjectURL(blob),
      mimeType: mime,
      width: dstW,
      height: dstH,
      sizeBytes: blob.size,
      filename: `${stem}_${op}${ext}`,
    }
  } finally {
    if (objectSrcToRevoke) {
      URL.revokeObjectURL(objectSrcToRevoke)
    }
  }
}
