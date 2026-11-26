// Public LingGanGuangChang layout: 6 columns, 16px gaps and an 80px info area.
export function layoutSourceMasonry(
  ratios: readonly number[],
  containerWidth: number
) {
  const width = Math.max(1, Math.floor((containerWidth - 32 - 8 - 16 * 5) / 6))
  const heights = Array<number>(6).fill(0)
  const positions = ratios.map((ratio) => {
    let column = 0
    for (let index = 1; index < heights.length; index++) {
      if (heights[index] < heights[column]) column = index
    }
    const imageHeight = Math.round(
      width * (Number.isFinite(ratio) && ratio > 0 ? ratio : 1.2)
    )
    const height = imageHeight + 80
    const position = {
      left: column * (width + 16),
      top: heights[column],
      width,
      height,
      imageHeight,
    }
    heights[column] += height + 16
    return position
  })
  return { positions, height: Math.max(...heights) }
}
