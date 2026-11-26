import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'

import { MultiframeSourceIcon } from './multiframe-icons'
import { multiframeScope, useMultiframeText } from './multiframe-model'

const scope = multiframeScope('d22404b9')
const features = [
  ['understand', 'understandDesc'],
  ['firstLast', 'firstLastDesc'],
  ['coherent', 'coherentDesc'],
  ['enhance', 'enhanceDesc'],
] as const
const steps = ['upload', 'describe', 'workflowAI', 'workflowOutput'] as const
export function MultiframeLanding() {
  const st = useMultiframeText(),
    [active, setActive] = useState(0),
    [letters, setLetters] = useState(0)
  const description = st(features[active][1])
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(
      () => setActive((value) => (value + 1) % features.length),
      description.length * 35 + 2700
    )
    return () => window.clearInterval(timer)
  }, [description])
  useEffect(() => {
    setLetters(0)
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setLetters(description.length)
      return
    }
    const timer = window.setInterval(
      () => setLetters((value) => Math.min(value + 1, description.length)),
      35
    )
    return () => window.clearInterval(timer)
  }, [description])
  return (
    <div className='qishiye-container' {...scope}>
      <div className='content-wrapper' {...scope}>
        <div className='hero-section' {...scope}>
          <div className='logo-container' {...scope}>
            <div className='logo-rings' {...scope}>
              <div className='ring ring-1' {...scope} />
              <div className='ring ring-2' {...scope} />
            </div>
            <div className='logo-core' {...scope}>
              <img
                src='/llm-demo/source/zhinengduozhen.svg'
                alt={st('title')}
                {...scope}
              />
            </div>
          </div>
          <div className='title-area' {...scope}>
            <div className='title-badge' {...scope}>
              <span className='badge-dot' {...scope} />
              <span>{st('badge')}</span>
            </div>
            <h1 className='hero-title' {...scope}>
              {st('heroTitle')}
            </h1>
            <p className='hero-desc' {...scope}>
              {st('heroDesc')}
            </p>
          </div>
        </div>
        <div className='features-section' {...scope}>
          <div className='showcase-area' {...scope}>
            <div className='showcase-card showing' {...scope}>
              <div className={`card-glow glow-${active}`} {...scope} />
              <div className={`card-border border-${active}`} {...scope} />
              <div className='showcase-inner' {...scope}>
                <div className='feature-icon-area' {...scope}>
                  <div className={`icon-bg bg-${active}`} {...scope} />
                  <div className={`feature-icon icon-${active}`} {...scope}>
                    <MultiframeSourceIcon index={active} />
                  </div>
                </div>
                <div className='feature-info' {...scope}>
                  <h3>{st(features[active][0])}</h3>
                  <p className='feature-desc' {...scope}>
                    <span className='sr-only'>{description}</span>
                    <span className='typing-desc' aria-hidden='true' {...scope}>
                      {description.slice(0, letters)}
                      <span className='desc-cursor' {...scope}>
                        |
                      </span>
                    </span>
                  </p>
                </div>
              </div>
              <div className={`feature-number num-${active}`} {...scope}>
                {String(active + 1).padStart(2, '0')}
              </div>
            </div>
          </div>
          <div className='features-grid' {...scope}>
            {features.map(([key], index) => (
              <Button
                key={key}
                variant='ghost'
                aria-pressed={index === active}
                onClick={() => setActive(index)}
                className={`feature-card color-${index} ${index === active ? 'active-card' : ''}`}
                {...scope}
              >
                <div className={`card-border border-${index}`} {...scope} />
                <div className='mini-icon-area' {...scope}>
                  <div className={`icon-bg bg-${index}`} {...scope} />
                  <div className={`feature-icon icon-${index}`} {...scope}>
                    <MultiframeSourceIcon index={index} />
                  </div>
                </div>
                <span className='card-title' {...scope}>
                  {st(key)}
                </span>
              </Button>
            ))}
          </div>
        </div>
        <div className='workflow-section' {...scope}>
          <div className='workflow-steps' {...scope}>
            {steps.map((key, index) => (
              <div
                key={key}
                className={`step-item ${index === steps.length - 1 ? 'highlight' : ''}`}
                {...scope}
              >
                <div className='step-icon' {...scope}>
                  <MultiframeSourceIcon index={index + 4} />
                </div>
                <div className='step-label' {...scope}>
                  {st(key)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className='corner-decor top-right' {...scope} aria-hidden='true'>
        <svg viewBox='0 0 100 100' {...scope}>
          <path
            d='M70 0 L100 0 L100 30'
            stroke='currentColor'
            fill='none'
            strokeWidth='1'
            {...scope}
          />
          <circle cx='100' cy='0' r='3' fill='currentColor' {...scope} />
        </svg>
      </div>
      <div className='corner-decor bottom-left' {...scope} aria-hidden='true'>
        <svg viewBox='0 0 100 100' {...scope}>
          <path
            d='M0 70 L0 100 L30 100'
            stroke='currentColor'
            fill='none'
            strokeWidth='1'
            {...scope}
          />
          <circle cx='0' cy='100' r='3' fill='currentColor' {...scope} />
        </svg>
      </div>
    </div>
  )
}
