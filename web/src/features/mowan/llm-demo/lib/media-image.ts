export function imageScale(operationId: string, scalePercent: number): number {
  if (operationId !== 'resize' && operationId !== 'compress') return 1
  if (!Number.isFinite(scalePercent) || scalePercent <= 0) {
    throw new RangeError(
      `Invalid image scale for ${operationId}: ${scalePercent}`
    )
  }
  return scalePercent / 100
}

export async function encodeCanvasImage(
  canvas: HTMLCanvasElement,
  requestedMime: string,
  qualityPercent: number
): Promise<{ blob: Blob; mime: string }> {
  const quality = Number.isFinite(qualityPercent)
    ? Math.max(0, Math.min(1, qualityPercent / 100))
    : 0.88
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) {
          resolve(result)
        } else {
          reject(
            new Error(
              `Canvas image encoding returned no data: ${requestedMime}`
            )
          )
        }
      },
      requestedMime,
      quality
    )
  })
  return { blob, mime: blob.type }
}
