export async function exportSvgAsPng(
  svg: SVGSVGElement,
  filename: string,
  background = '#0b1015'
): Promise<void> {
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const width = Number(clone.getAttribute('width')) || 1200
  const height = Number(clone.getAttribute('height')) || 720
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))
  const serialized = new XMLSerializer().serializeToString(clone)
  const svgBlob = new Blob([serialized], {
    type: 'image/svg+xml;charset=utf-8',
  })
  const url = URL.createObjectURL(svgBlob)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error('Unable to rasterise SVG'))
      element.src = url
    })
    const scale = 2
    const canvas = document.createElement('canvas')
    canvas.width = width * scale
    canvas.height = height * scale
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable')
    context.scale(scale, scale)
    context.fillStyle = background
    context.fillRect(0, 0, width, height)
    context.drawImage(image, 0, 0, width, height)
    const png = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png')
    )
    if (!png) throw new Error('PNG encoding failed')
    const downloadUrl = URL.createObjectURL(png)
    const anchor = document.createElement('a')
    anchor.href = downloadUrl
    anchor.download = filename
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function inlineSvgStyles(svg: SVGSVGElement): void {
  svg.querySelectorAll('text').forEach((node) => {
    node.setAttribute(
      'font-family',
      "'Public Sans Variable','PingFang SC','Microsoft YaHei',sans-serif"
    )
  })
}
