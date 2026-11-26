export function MultiframeSourceIcon(props: { index: number }) {
  switch (props.index) {
    case 0:
      return (
        <svg viewBox='0 0 24 24' fill='none'>
          <rect
            x='3'
            y='3'
            width='7'
            height='7'
            rx='1'
            stroke='currentColor'
            strokeWidth='1.5'
          />
          <rect
            x='14'
            y='3'
            width='7'
            height='7'
            rx='1'
            stroke='currentColor'
            strokeWidth='1.5'
          />
          <rect
            x='3'
            y='14'
            width='7'
            height='7'
            rx='1'
            stroke='currentColor'
            strokeWidth='1.5'
          />
          <rect
            x='14'
            y='14'
            width='7'
            height='7'
            rx='1'
            stroke='currentColor'
            strokeWidth='1.5'
          />
          <circle cx='12' cy='12' r='3' fill='currentColor' opacity='0.3' />
        </svg>
      )
    case 1:
      return (
        <svg viewBox='0 0 24 24' fill='none'>
          <rect
            x='2'
            y='6'
            width='6'
            height='12'
            rx='1'
            stroke='currentColor'
            strokeWidth='1.5'
          />
          <rect
            x='16'
            y='6'
            width='6'
            height='12'
            rx='1'
            stroke='currentColor'
            strokeWidth='1.5'
          />
          <path
            d='M8 12h8'
            stroke='currentColor'
            strokeWidth='1.5'
            strokeDasharray='2 2'
          />
          <path
            d='M11 9l3 3-3 3'
            stroke='currentColor'
            strokeWidth='1.5'
            strokeLinecap='round'
          />
        </svg>
      )
    case 2:
      return (
        <svg viewBox='0 0 24 24' fill='none'>
          <path d='M4 8h4v8H4z' stroke='currentColor' strokeWidth='1.5' />
          <path d='M10 8h4v8h-4z' stroke='currentColor' strokeWidth='1.5' />
          <path d='M16 8h4v8h-4z' stroke='currentColor' strokeWidth='1.5' />
          <path
            d='M2 12h20'
            stroke='currentColor'
            strokeWidth='1'
            strokeDasharray='1 2'
            opacity='0.5'
          />
        </svg>
      )
    case 3:
      return (
        <svg viewBox='0 0 24 24' fill='none'>
          <path
            d='M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z'
            stroke='currentColor'
            strokeWidth='1.5'
          />
        </svg>
      )
    case 4:
      return (
        <svg
          viewBox='0 0 24 24'
          fill='none'
          stroke='currentColor'
          strokeWidth='1.5'
        >
          <rect x='3' y='3' width='18' height='18' rx='2' />
          <circle cx='8.5' cy='8.5' r='1.5' fill='currentColor' />
          <path d='M21 15l-5-5-4 4-3-3-6 6' />
        </svg>
      )
    case 5:
      return (
        <svg
          viewBox='0 0 24 24'
          fill='none'
          stroke='currentColor'
          strokeWidth='1.5'
        >
          <path d='M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z' />
          <path d='M14 2v6h6M8 13h8M8 17h5' />
        </svg>
      )
    case 6:
      return (
        <svg
          viewBox='0 0 24 24'
          fill='none'
          stroke='currentColor'
          strokeWidth='1.5'
        >
          <circle cx='12' cy='12' r='3' />
          <path d='M12 1v4m0 14v4m11-11h-4M5 12H1m17.36-5.64l-2.83 2.83m-5.06 5.06l-2.83 2.83m0-10.72l2.83 2.83m5.06 5.06l2.83 2.83' />
        </svg>
      )
    case 7:
      return (
        <svg
          viewBox='0 0 24 24'
          fill='none'
          stroke='currentColor'
          strokeWidth='1.5'
        >
          <polygon points='5,3 19,12 5,21' fill='currentColor' opacity='0.3' />
          <polygon points='5,3 19,12 5,21' />
        </svg>
      )
    default:
      return null
  }
}
