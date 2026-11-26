// Public static SVGs from ai.lk888.ai/assets/ppt-BZM4P7UF.js (QiShiYe).
const SOURCE_PPT_STAGE_ICONS = [
  <svg key='source-ppt-0' data-v-f9658b7b='' viewBox='0 0 24 24' fill='none'>
    <path
      d='M4 5h16M4 11h10M4 17h7'
      stroke='currentColor'
      strokeWidth='1.6'
      strokeLinecap='round'
    />
    <path
      d='m17 15 2 2 4-5'
      stroke='currentColor'
      strokeWidth='1.6'
      strokeLinecap='round'
      strokeLinejoin='round'
    />
  </svg>,
  <svg key='source-ppt-1' data-v-f9658b7b='' viewBox='0 0 24 24' fill='none'>
    <path d='M5 4h14v16H5z' stroke='currentColor' strokeWidth='1.6' />
    <path
      d='M8 8h8M8 12h5M8 16h7'
      stroke='currentColor'
      strokeWidth='1.6'
      strokeLinecap='round'
    />
  </svg>,
  <svg key='source-ppt-2' data-v-f9658b7b='' viewBox='0 0 24 24' fill='none'>
    <path d='M4 6h16v12H4z' stroke='currentColor' strokeWidth='1.6' />
    <path
      d='M8 21h8M12 18v3'
      stroke='currentColor'
      strokeWidth='1.6'
      strokeLinecap='round'
    />
    <circle cx='17' cy='10' r='2' fill='currentColor' opacity='.35' />
  </svg>,
  <svg key='source-ppt-3' data-v-f9658b7b='' viewBox='0 0 24 24' fill='none'>
    <path d='M7 4h10v16H7z' stroke='currentColor' strokeWidth='1.6' />
    <path
      d='M10 8h4M10 12h4M10 16h2'
      stroke='currentColor'
      strokeWidth='1.6'
      strokeLinecap='round'
    />
  </svg>,
] as const

const SOURCE_PPT_TAG_ICONS = [
  <svg key='source-ppt-4' data-v-f9658b7b='' viewBox='0 0 16 16' fill='none'>
    <path
      d='M3 4h10M3 8h7M3 12h9'
      stroke='currentColor'
      strokeWidth='1.2'
      strokeLinecap='round'
    />
  </svg>,
  <svg key='source-ppt-5' data-v-f9658b7b='' viewBox='0 0 16 16' fill='none'>
    <path
      d='M4 3h8v3H4zM3 10h4M9 10h4'
      stroke='currentColor'
      strokeWidth='1.2'
      strokeLinecap='round'
      strokeLinejoin='round'
    />
  </svg>,
  <svg key='source-ppt-6' data-v-f9658b7b='' viewBox='0 0 16 16' fill='none'>
    <path
      d='M3 4h10v8H3z'
      stroke='currentColor'
      strokeWidth='1.2'
      strokeLinejoin='round'
    />
    <path
      d='M5 10l2-2 1.7 1.7L10.5 7 13 11H3l2-1z'
      stroke='currentColor'
      strokeWidth='1.1'
      strokeLinejoin='round'
    />
  </svg>,
  <svg key='source-ppt-7' data-v-f9658b7b='' viewBox='0 0 16 16' fill='none'>
    <path
      d='M8 2v7m0 0 3-3m-3 3L5 6M3 13h10'
      stroke='currentColor'
      strokeWidth='1.3'
      strokeLinecap='round'
      strokeLinejoin='round'
    />
  </svg>,
] as const

export function SourcePptIcon({
  variant,
  index,
}: {
  variant: 'stage' | 'tag'
  index: number
}) {
  return (
    (variant === 'tag' ? SOURCE_PPT_TAG_ICONS : SOURCE_PPT_STAGE_ICONS)[
      index
    ] ?? null
  )
}
