// Public Source index-ysfwpuuA.js: ui/li. Uses physical screen width once, not viewport width.
export function getSourceRemBase(screenWidth?: number): number {
  if (screenWidth === undefined) return 16.8
  if (screenWidth <= 1280) return 14.4
  if (screenWidth >= 3840) return 18
  if (screenWidth < 2560) {
    return 14.4 + ((screenWidth - 1280) / 1280) * (16.8 - 14.4)
  }
  return 16.8 + ((screenWidth - 2560) / 1280) * (18 - 16.8)
}

export function applySourceRemBase(
  root: HTMLElement,
  screenWidth?: number
): () => void {
  const properties = ['font-size', '--app-rem-base'] as const
  const previous = properties.map(
    (name) =>
      [
        name,
        root.style.getPropertyValue(name),
        root.style.getPropertyPriority(name),
      ] as const
  )
  const value = `${getSourceRemBase(screenWidth)}px`
  for (const name of properties) root.style.setProperty(name, value)
  return () => {
    for (const [name, oldValue, priority] of previous) {
      root.style.setProperty(name, oldValue, priority)
    }
  }
}
