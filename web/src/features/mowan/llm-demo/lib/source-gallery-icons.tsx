import { createElement } from 'react'

import icons from '../data/source-gallery-icons.json'

export function SourceGalleryIcon({ index }: { index: number }) {
  return (
    <svg
      width='16'
      height='16'
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='3'
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
    >
      {icons[index]?.nodes.map((node, key) =>
        createElement(node.tag, { ...node.attributes, key })
      )}
    </svg>
  )
}
