import { useEffect, useState } from 'react'

import { LEGACY_FEATURES } from './legacy-node-hero-data'
import { LegacyFeatureIcon } from './legacy-node-icons'
import { useLegacyText } from './legacy-node-model'
import { legacyScope as scope } from './legacy-node-scopes'

export function LegacyLanding({
  id,
  title,
}: {
  id: keyof typeof LEGACY_FEATURES
  title: string
}) {
  const [active, setActive] = useState(0)
  const [characters, setCharacters] = useState(0)
  const st = useLegacyText()
  const features = LEGACY_FEATURES[id]
  const feature = features[active]
  const description = st(feature.desc)
  const s = scope(id, id)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let length = 0
    const timer = window.setInterval(() => {
      length = Math.min(description.length, length + 1)
      setCharacters(length)
      if (length >= description.length) window.clearInterval(timer)
    }, 30)
    return () => window.clearInterval(timer)
  }, [description])
  const shown = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? description
    : description.slice(0, characters)
  const select = (index: number) => {
    setActive(index)
    setCharacters(0)
  }
  return (
    <div className='hero-section' {...s}>
      <div className='hero-top' {...s}>
        <div className='logo-container' {...s}>
          <div className='logo-orbit' {...s}>
            {[1, 2, 3].map((index) => (
              <div key={index} className={`orbit-dot dot-${index}`} {...s} />
            ))}
          </div>
          <div className='logo-glow' {...s} />
          <div className='logo-core' {...s}>
            <img
              src={
                id === 'tongyongyijianshengtu'
                  ? '/llm-demo/source/tongyongyijianshengtu-269fc203.svg'
                  : '/llm-demo/source/dianshang.svg'
              }
              alt=''
            />
          </div>
        </div>
        <div className='title-area' {...s}>
          <div className='title-badge' {...s}>
            <span className='badge-dot' {...s} />
            <span>{st('workflow')}</span>
          </div>
          <h1 className='hero-title' {...s}>
            {title}
          </h1>
        </div>
      </div>
      <div className='capabilities-section' {...s}>
        <div className='capabilities-inner' {...s}>
          <div className='ability-grid' {...s}>
            {features.map((item, index) => (
              <button
                key={item.title}
                type='button'
                className={`ability-card color-${index} ${index === active ? 'active-card' : ''}`}
                aria-pressed={index === active}
                onMouseEnter={() => select(index)}
                onFocus={() => select(index)}
                onClick={() => select(index)}
                {...s}
              >
                <div className={`ability-border border-${index}`} {...s} />
                <div className='ability-icon-wrap' {...s}>
                  <div className={`ability-icon-bg bg-${index}`} {...s} />
                  <div className={`ability-icon icon-${index}`} {...s}>
                    <LegacyFeatureIcon index={item.icon} />
                  </div>
                </div>
                <div className='ability-text' {...s}>
                  <span className='ability-title' {...s}>
                    {st(item.title)}
                  </span>
                  <span className='ability-brief' {...s}>
                    {st(item.brief)}
                  </span>
                </div>
              </button>
            ))}
          </div>
          <div className='showcase-area' {...s}>
            <div className='showcase-card showing' {...s}>
              <div className={`card-glow glow-${active}`} {...s} />
              <div className={`card-border-line border-${active}`} {...s} />
              <div className='card-top-bar' {...s}>
                <span className={`card-step-badge badge-${active}`} {...s}>
                  0{active + 1}
                </span>
              </div>
              <div className='showcase-inner' {...s}>
                <div className={`feature-icon-area area-${active}`} {...s}>
                  <LegacyFeatureIcon index={feature.icon} />
                </div>
                <div className='feature-info' {...s}>
                  <h2 {...s}>{st(feature.title)}</h2>
                  <p
                    className='feature-desc typing-desc'
                    {...s}
                    aria-label={description}
                  >
                    {shown}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className='legacy-boundary'>{st('boundary')}</p>
    </div>
  )
}
