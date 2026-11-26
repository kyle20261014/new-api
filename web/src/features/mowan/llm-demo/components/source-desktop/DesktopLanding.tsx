import {
  createElement,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/features/mowan/llm-demo/components/dialog'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'

import type {
  DesktopDefinition,
  DesktopSvgNode,
  DesktopText,
} from '../../data/source-desktop-pages'
import type { SourceDesktopMessageKey } from '../../i18n/source-desktop-messages'

export type DesktopTranslator = (
  key: SourceDesktopMessageKey,
  params?: Record<string, string | number>
) => string
export type DesktopVersionState = 'loading' | 'unavailable'

function SourceSvg(props: { node: DesktopSvgNode; scope: string }): ReactNode {
  const names: Record<string, string> = {
    class: 'className',
    'stroke-width': 'strokeWidth',
    'stroke-linecap': 'strokeLinecap',
    'stroke-linejoin': 'strokeLinejoin',
    'stroke-dasharray': 'strokeDasharray',
    'fill-rule': 'fillRule',
    'clip-rule': 'clipRule',
  }
  const attributes = Object.fromEntries(
    Object.entries(props.node.attrs).map(([key, value]) => [
      names[key] ?? key,
      value,
    ])
  )
  return createElement(
    props.node.tag,
    { ...attributes, [props.scope]: '', 'aria-hidden': true },
    props.node.children.map((node) => (
      <SourceSvg key={JSON.stringify(node)} node={node} scope={props.scope} />
    ))
  )
}

function desktopText(
  value: DesktopText,
  t: DesktopTranslator,
  systems: string[]
): string {
  if ('key' in value) return t(value.key)
  if ('literal' in value) return value.literal
  if ('systemLabels' in value) return systems.join(' / ')
  return t('components.keHuDuanXiaZai.zhuoMianDuan', {
    xiTong: systems.join(' / '),
  })
}

export function DesktopLanding(props: {
  definition: DesktopDefinition
  t: DesktopTranslator
  language: string
  onOpenApiKey?: () => void
  versionState?: DesktopVersionState
}): ReactNode {
  const d = props.definition
  const t = props.t
  const s = { [d.scope]: '' }
  const platformScope = { 'data-v-e3ca4608': '' }
  const [active, setActive] = useState(0)
  const [typed, setTyped] = useState(0)
  const [phase, setPhase] = useState('showing')
  const [paused, setPaused] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [platform, setPlatform] = useState('windows')
  const [recommended, setRecommended] = useState('windows')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const { copiedText, copyToClipboard } = useCopyToClipboard({
    successMessage: t('sourceDesktop.copied'),
    errorMessage: t('sourceDesktop.copyFailed'),
  })
  const systems = [t('components.keHuDuanXiaZai.pingTaiDuan.windows')]
  if (d.persistentPlatforms) {
    systems.push(t('components.keHuDuanXiaZai.pingTaiDuan.macos'))
  }
  const feature = d.features[active]
  const description = desktopText(feature.description, t, systems)
  const text = (value: DesktopText) => desktopText(value, t, systems)
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => setReducedMotion(media.matches)
    change()
    media.addEventListener('change', change)
    if (
      /mac/i.test(navigator.platform + navigator.userAgent) &&
      (navigator.maxTouchPoints || 0) <= 1
    ) {
      setPlatform('macos-arm64')
      setRecommended('macos-arm64')
    }
    return () => media.removeEventListener('change', change)
  }, [])
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current)
    if (paused || reducedMotion || detailsOpen) {
      setPhase('showing')
      setTyped(description.length)
      return
    }
    setPhase('fly-in')
    setTyped(0)
    let count = 0
    const typeNext = () => {
      count++
      setTyped(count)
      if (count < description.length) timer.current = setTimeout(typeNext, 30)
      else {
        timer.current = setTimeout(() => {
          setPhase('fly-out')
          timer.current = setTimeout(
            () => setActive((index) => (index + 1) % d.features.length),
            500
          )
        }, 1800)
      }
    }
    timer.current = setTimeout(() => {
      setPhase('showing')
      typeNext()
    }, 500)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [
    active,
    description,
    d.features.length,
    paused,
    reducedMotion,
    detailsOpen,
    props.language,
  ])
  const selectFeature = (index: number) => {
    if (index === active) return
    if (timer.current) clearTimeout(timer.current)
    if (paused || reducedMotion) {
      setActive(index)
      return
    }
    setPhase('fly-out')
    timer.current = setTimeout(() => setActive(index), 300)
  }
  return (
    <div
      className={`source-desktop-workspace ${d.rootClass}`}
      data-desktop-agent={d.name}
      {...s}
    >
      <div className='beijing' aria-hidden='true' {...s}>
        <div className='gradient-flow' {...s} />
        {[1, 2, 3].map((index) => (
          <div key={index} className={`gradient-orb orb-${index}`} {...s} />
        ))}
        <div className='grid-lines' {...s} />
        <div className='particles' {...s}>
          {Array.from({ length: 30 }, (_, index) => (
            <div
              key={index}
              className='particle'
              style={{
                left: `${(index * 37) % 100}%`,
                top: `${(index * 61) % 100}%`,
                width: `${2 + (index % 4)}px`,
                height: `${2 + (index % 4)}px`,
                animationDelay: `${(index * 7) % 20}s`,
              }}
              {...s}
            />
          ))}
        </div>
        <svg
          className='connection-lines'
          preserveAspectRatio='none'
          viewBox='0 0 100 100'
          {...s}
        >
          <path className='conn-line' d='M10,90 Q30,40 90,20' {...s} />
          <path className='conn-line delay-1' d='M0,50 Q50,30 100,60' {...s} />
          <path className='conn-line delay-2' d='M20,100 Q60,60 80,10' {...s} />
        </svg>
      </div>
      <div className='content-wrapper' {...s}>
        <header className='hero-section' {...s}>
          <div className='hero-top' {...s}>
            <div className='logo-container' {...s}>
              <div className='logo-orbit' {...s}>
                {[1, 2, 3].map((index) => (
                  <div
                    key={index}
                    className={`orbit-dot dot-${index}`}
                    {...s}
                  />
                ))}
              </div>
              <div className='logo-glow' {...s} />
              <div className='logo-core' {...s}>
                <img src={d.icon} alt={d.name} {...s} />
              </div>
            </div>
            <div className='title-area' {...s}>
              <div className='title-badge' {...s}>
                <span className='badge-dot' {...s} />
                <span {...s}>{t(d.badge)}</span>
              </div>
              <h1 className='hero-title' {...s}>
                {text(d.title)}
              </h1>
            </div>
          </div>
          <p className='hero-tagline' {...s}>
            {d.heroTags.map((tag) => (
              <span className='tag-item' key={JSON.stringify(tag.text)} {...s}>
                <span className='tag-icon' {...s}>
                  <SourceSvg node={tag.icon} scope={d.scope} />
                </span>
                <span {...s}>{text(tag.text)}</span>
              </span>
            ))}
          </p>
        </header>
        <section
          className='capabilities-section'
          aria-label={text(d.title)}
          {...s}
        >
          <div className='capabilities-inner' {...s}>
            <div className='ability-grid' {...s}>
              {d.features.map((item, index) => (
                <Button
                  type='button'
                  variant='ghost'
                  key={JSON.stringify(item.title)}
                  className={`ability-card color-${index}${index === active ? ' active-card' : ''}`}
                  aria-pressed={index === active}
                  onMouseEnter={() => selectFeature(index)}
                  onFocus={() => selectFeature(index)}
                  onClick={() => selectFeature(index)}
                  {...s}
                >
                  <span className={`ability-border border-${index}`} {...s} />
                  <span className='ability-icon-wrap' {...s}>
                    <span className={`ability-icon-bg bg-${index}`} {...s} />
                    <span className={`ability-icon icon-${index}`} {...s}>
                      <SourceSvg node={item.icon} scope={d.scope} />
                    </span>
                  </span>
                  <span className='ability-text' {...s}>
                    <span className='ability-title' {...s}>
                      {text(item.title)}
                    </span>
                    <span className='ability-brief' {...s}>
                      {text(item.brief)}
                    </span>
                  </span>
                  <span
                    className={`ability-arrow${index === active ? ' show' : ''}`}
                    {...s}
                  >
                    <svg
                      width='14'
                      height='14'
                      viewBox='0 0 24 24'
                      fill='none'
                      aria-hidden='true'
                      {...s}
                    >
                      <path
                        d='M9 18L15 12L9 6'
                        stroke='currentColor'
                        strokeWidth='2'
                        strokeLinecap='round'
                        {...s}
                      />
                    </svg>
                  </span>
                </Button>
              ))}
            </div>
            <div className='showcase-area' {...s}>
              <div className={`showcase-card ${phase}`} {...s}>
                <div className={`card-glow glow-${active}`} {...s} />
                <div className={`card-border-line border-${active}`} {...s} />
                <div className='card-top-bar' {...s}>
                  <div className={`card-step-badge badge-${active}`} {...s}>
                    <span {...s}>{`0${active + 1}`}</span>
                  </div>
                  <div className='card-mode-tag' {...s}>
                    <span className='mode-dot' {...s} /> {t(d.mode)}
                  </div>
                </div>
                <div className='showcase-inner' {...s}>
                  <div className={`feature-icon-area area-${active}`} {...s}>
                    <div className={`icon-bg bg-${active}`} {...s} />
                    <div className={`feature-icon icon-${active}`} {...s}>
                      <SourceSvg node={feature.icon} scope={d.scope} />
                    </div>
                  </div>
                  <div className='feature-info' {...s}>
                    <h3 {...s}>{text(feature.title)}</h3>
                    <p className='feature-desc' {...s}>
                      <span className='sr-only'>{description}</span>
                      <span className='typing-desc' aria-hidden='true' {...s}>
                        {description.slice(0, typed)}
                        <span className='desc-cursor' {...s}>
                          |
                        </span>
                      </span>
                    </p>
                    <div className='feature-tags' {...s}>
                      {feature.tags.map((tag) => (
                        <span
                          key={JSON.stringify(tag)}
                          className={`f-tag tag-${active}`}
                          {...s}
                        >
                          {text(tag)}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <div className='progress-dots' {...s}>
                {d.features.map((item, index) => (
                  <span
                    key={JSON.stringify(item.title)}
                    className={`p-dot dot-color-${index}${index === active ? ' active' : ''}${index < active ? ' passed' : ''}`}
                    {...s}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>
        <section className='cta-section' {...s}>
          <div className='cta-inner' {...s}>
            <Button
              type='button'
              className='cta-btn'
              disabled
              aria-describedby='desktop-local-notice'
              {...s}
            >
              <span className='cta-btn-glow' {...s} />
              <span className='cta-btn-content' {...s}>
                <span className='cta-btn-icon' {...s}>
                  <img src={d.icon} alt='' {...s} />
                </span>
                <span className='cta-btn-text' {...s}>
                  <span className='cta-btn-main' {...s}>
                    {t(d.install)}
                  </span>
                  <span className='cta-btn-sub' role='status' {...s}>
                    {t(
                      props.versionState === 'loading'
                        ? d.loading
                        : d.unavailable
                    )}
                  </span>
                </span>
              </span>
              <span className='cta-btn-shine' {...s} />
            </Button>
            <Button
              type='button'
              variant='ghost'
              className='cta-btn-secondary'
              onClick={() => {
                if (props.onOpenApiKey) props.onOpenApiKey()
                else setDetailsOpen(true)
              }}
              {...s}
            >
              <svg
                viewBox='0 0 24 24'
                fill='none'
                width='18'
                height='18'
                aria-hidden='true'
                {...s}
              >
                <path
                  d='M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.78 7.78 5.5 5.5 0 017.78-7.78zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4'
                  stroke='currentColor'
                  strokeWidth='1.5'
                  strokeLinecap='round'
                  strokeLinejoin='round'
                  {...s}
                />
              </svg>
              <span {...s}>
                {t('agent.apiDoc.wenDang.zuJian.dingLan.dingLan.manageApiKeys')}
              </span>
            </Button>
          </div>
          {d.persistentPlatforms ? (
            <div className='xz-pingtai' {...platformScope}>
              <span className='xz-title' {...platformScope}>
                {t('components.keHuDuanXiaZai.xuanZeXiTong')}
              </span>
              <div className='xz-list' {...platformScope}>
                {['windows', 'macos-arm64'].map((key) => (
                  <Button
                    type='button'
                    variant='ghost'
                    key={key}
                    className={`xz-chip${platform === key ? ' active' : ''}`}
                    aria-pressed={platform === key}
                    onClick={() => setPlatform(key)}
                    {...platformScope}
                  >
                    <svg
                      className='xz-icon'
                      viewBox='0 0 16 16'
                      fill='currentColor'
                      aria-hidden='true'
                      {...platformScope}
                    >
                      <path
                        d={
                          key === 'windows'
                            ? 'M7.3 2.2v5.3H1.4V3zm0 6.3v5.3L1.4 13V8.5zm.9-6.4L15 1v6.5H8.2zm6.8 6.4V15l-6.8-.9V8.5z'
                            : 'M10.9 8.4c0-1.3.7-2.1 1.6-2.6-.5-.8-1.4-1.2-2.5-1.3-1-.1-2 .6-2.5.6s-1.3-.6-2.2-.6c-1.1 0-2.2.7-2.8 1.7-1.2 2.1-.3 5.2.9 6.9.6.8 1.3 1.8 2.2 1.7.9 0 1.2-.5 2.3-.5s1.4.5 2.3.5 1.5-.8 2.1-1.6c.4-.6.7-1.2.9-1.9-1.4-.5-2.3-1.7-2.3-2.9zM9.3 3.4c.5-.6.8-1.4.7-2.2-.7 0-1.6.5-2.1 1.1-.5.5-.9 1.4-.7 2.2.8.1 1.6-.4 2.1-1.1z'
                        }
                        {...platformScope}
                      />
                    </svg>
                    <span className='xz-name' {...platformScope}>
                      {t(
                        key === 'windows'
                          ? 'components.keHuDuanXiaZai.pingTai.windows'
                          : 'components.keHuDuanXiaZai.pingTai.macosArm64'
                      )}
                    </span>
                    {recommended === key ? (
                      <span className='xz-rec' {...platformScope}>
                        {t('components.keHuDuanXiaZai.tuiJian')}
                      </span>
                    ) : null}
                  </Button>
                ))}
              </div>
              {platform === 'macos-arm64' ? (
                <span className='xz-hint' {...platformScope}>
                  {t('components.keHuDuanXiaZai.macShouCiDaKai')}
                </span>
              ) : null}
            </div>
          ) : null}
          <p id='desktop-local-notice' className='desktop-local-notice'>
            {t('sourceDesktop.local')}
          </p>
          <div className='desktop-local-actions'>
            <Button
              type='button'
              variant='ghost'
              onClick={() => setDetailsOpen(true)}
            >
              {t('sourceDesktop.details')}
            </Button>
            <Button
              type='button'
              variant='ghost'
              onClick={() => {
                void copyToClipboard(d.sourceUrl)
              }}
            >
              {t(
                copiedText === d.sourceUrl
                  ? 'sourceDesktop.copied'
                  : 'sourceDesktop.copySource'
              )}
            </Button>
            <Button
              type='button'
              variant='ghost'
              aria-pressed={paused || reducedMotion}
              disabled={reducedMotion}
              onClick={() => setPaused((value) => !value)}
            >
              {t(
                paused || reducedMotion
                  ? 'sourceDesktop.play'
                  : 'sourceDesktop.pause'
              )}
            </Button>
          </div>
        </section>
      </div>
      {d.decorations.map((node, index) => (
        <div
          key={JSON.stringify(node)}
          className={`corner-decor ${index ? 'top-right' : 'bottom-left'}`}
          aria-hidden='true'
          {...s}
        >
          <SourceSvg node={node} scope={d.scope} />
        </div>
      ))}
      <Dialog
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        title={t('sourceDesktop.details')}
      >
        <p>{t('sourceDesktop.detailsBody')}</p>
        <p className='desktop-source-url'>{d.sourceUrl}</p>
        <Button
          type='button'
          onClick={() => {
            void copyToClipboard(d.sourceUrl)
          }}
        >
          {t('sourceDesktop.copySource')}
        </Button>
      </Dialog>
    </div>
  )
}
