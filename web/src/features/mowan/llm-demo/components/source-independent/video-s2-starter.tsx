import {
  BookOpen,
  Clock3,
  Image as ImageIcon,
  Play,
  Plus,
  ScanLine,
  Settings2,
  Upload,
  Video,
  Zap,
} from 'lucide-react'
import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import type { SourceVideoS2MessageKey } from '../../i18n/source-video-s2-messages'
import type { AttachmentRef } from '../../types'
import { useT } from '../common'
import {
  VIDEO_S2_FOCUS,
  VIDEO_S2_STYLES,
  videoS2ImageId,
  type VideoS2Form,
} from './video-s2-helpers'

const scope = (id: string) => ({ [`data-v-${id}`]: '' })
const starter = scope('d0e24d39'),
  hero = scope('309a9581'),
  template = scope('73e01336')
const art = (name: string) => `/llm-demo/source/video-s2/${name}.webp`
interface StarterProps {
  form: VideoS2Form
  images: AttachmentRef[]
  busy: boolean
  field: (key: string, value: string | number | boolean) => void
  onStart: () => void
  onUpload: () => void
  onAssets: () => void
  onSettings: () => void
  onHistory: () => void
  onNewTask: () => void
  onGuide: () => void
  onRemove: (id: string) => void
}
export function VideoS2Starter(props: StarterProps) {
  const { t, n } = useT()
  const p = (key: string) =>
    t(`agent.shiPinS2.dianshang.${key}` as SourceVideoS2MessageKey)
  const composer = useRef<HTMLDivElement>(null)
  const [padding, setPadding] = useState('11.5rem')
  const [scan, setScan] = useState(false)
  useLayoutEffect(() => {
    const element = composer.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const update = () => {
      const rootSize =
        Number.parseFloat(
          getComputedStyle(document.documentElement).fontSize
        ) || 16.8
      setPadding(`${element.offsetHeight + 2.75 * rootSize}px`)
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    update()
    return () => observer.disconnect()
  }, [])
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!props.busy) props.onStart()
  }
  const hide = (image: HTMLImageElement) => {
    image.style.visibility = 'hidden'
  }
  const clips = [
    { no: 1, depth: 24, tilt: -8, delay: 0, duration: 7 },
    { no: 2, depth: 34, tilt: 6, delay: -1.4, duration: 8 },
    { no: 3, depth: 46, tilt: -4, delay: -0.7, duration: 6.5 },
  ]
  return (
    <div
      className='qsy-moban-rongqi source-video-s2-starter'
      {...template}
      {...starter}
    >
      <div
        className='beijing-container'
        {...scope('ca18c9c6')}
        aria-hidden='true'
      >
        <div className='gradient-flow' {...scope('ca18c9c6')} />
        {[1, 2, 3].map((index) => (
          <div
            key={index}
            className={`gradient-orb orb-${index}`}
            {...scope('ca18c9c6')}
          />
        ))}
        <div className='grid-lines' {...scope('ca18c9c6')} />
      </div>
      <div className='renwu-panel' {...scope('9522009c')}>
        <Button
          variant='ghost'
          className='new-task-btn'
          onClick={props.onNewTask}
          {...scope('9522009c')}
        >
          <Plus size={14} />
          <span className='btn-text' {...scope('9522009c')}>
            {t('agent.shiPinS2.renWuGuanLi.xinRenWu')}
          </span>
        </Button>
        <div className='history-trigger' {...scope('9522009c')}>
          <Button
            variant='ghost'
            className='trigger-bar'
            onClick={props.onHistory}
            {...scope('9522009c')}
          >
            <Clock3 size={14} />
            <span className='trigger-text' {...scope('9522009c')}>
              {t('agent.shiPinS2.renWuGuanLi.liShi')}
            </span>
            <svg
              className='trigger-arrow'
              width='10'
              height='10'
              viewBox='0 0 24 24'
              fill='none'
              {...scope('9522009c')}
            >
              <path
                d='M6 9L12 15L18 9'
                stroke='currentColor'
                strokeWidth='2'
                strokeLinecap='round'
                {...scope('9522009c')}
              />
            </svg>
          </Button>
        </div>
      </div>
      <div
        className='content-wrapper'
        style={{ paddingBottom: padding }}
        {...template}
      >
        <div className='hero-section' {...template}>
          <div className='sps2-hero' {...starter}>
            <div className='cover-hero-box' {...hero}>
              <section
                className='cover-hero is-ready'
                {...hero}
                onMouseMove={(event) => {
                  const box = event.currentTarget.getBoundingClientRect()
                  if (box.width && box.height) {
                    event.currentTarget.style.setProperty(
                      '--px',
                      (
                        ((event.clientX - box.left) / box.width) * 2 -
                        1
                      ).toFixed(3)
                    )
                    event.currentTarget.style.setProperty(
                      '--py',
                      (
                        ((event.clientY - box.top) / box.height) * 2 -
                        1
                      ).toFixed(3)
                    )
                  }
                }}
                onMouseLeave={(event) => {
                  event.currentTarget.style.setProperty('--px', '0')
                  event.currentTarget.style.setProperty('--py', '0')
                }}
              >
                <div
                  className='cover-layer cover-bg'
                  style={{ '--depth': '8px' } as CSSProperties}
                  aria-hidden='true'
                  {...hero}
                >
                  <img
                    src={art('hero_bg')}
                    alt=''
                    draggable={false}
                    onError={(event) => hide(event.currentTarget)}
                    {...hero}
                  />
                </div>
                <div className='cover-glow' aria-hidden='true' {...hero}>
                  <span className='cover-glow-left' {...hero} />
                  <span className='cover-glow-right' {...hero} />
                  <i className='cover-beam' {...hero} />
                </div>
                <div className='cover-dust' aria-hidden='true' {...hero}>
                  {Array.from({ length: 16 }, (_, index) => (
                    <i
                      key={index}
                      style={{
                        left: `${40 + ((index * 41) % 58)}%`,
                        top: `${30 + ((index * 29) % 66)}%`,
                        animationDelay: `${-((index * 17) % 90) / 10}s`,
                        animationDuration: `${7 + ((index * 13) % 50) / 10}s`,
                      }}
                      {...hero}
                    />
                  ))}
                </div>
                <div className='cover-shade' aria-hidden='true' {...hero} />
                <div
                  className='cover-layer cover-presenter'
                  style={{ '--depth': '18px' } as CSSProperties}
                  aria-hidden='true'
                  {...hero}
                >
                  <img
                    src={art('hero_ren')}
                    alt=''
                    draggable={false}
                    onError={(event) => hide(event.currentTarget)}
                    {...hero}
                  />
                </div>
                {clips.map((clip) => (
                  <div
                    key={clip.no}
                    className={`cover-clip cover-clip--${clip.no}`}
                    style={
                      {
                        '--depth': `${clip.depth}px`,
                        '--tilt': `${clip.tilt}deg`,
                      } as CSSProperties
                    }
                    aria-hidden='true'
                    {...hero}
                  >
                    <div
                      className='cover-clip-inner'
                      style={{
                        animationDelay: `${clip.delay}s`,
                        animationDuration: `${clip.duration}s`,
                      }}
                      {...hero}
                    >
                      <img
                        src={art(`ka_${clip.no}`)}
                        alt=''
                        draggable={false}
                        {...hero}
                      />
                      <span className='cover-clip-no' {...hero}>
                        0{n(clip.no)}
                      </span>
                      <span className='cover-clip-play' {...hero}>
                        <Play size={13} fill='currentColor' />
                      </span>
                    </div>
                  </div>
                ))}
                <div className='cover-timeline' aria-hidden='true' {...hero}>
                  <Play size={12} fill='currentColor' />
                  <div className='cover-track' {...hero}>
                    <span className='cover-wave' {...hero}>
                      {Array.from({ length: 64 }, (_, index) => (
                        <i
                          key={index}
                          style={{
                            height: `${18 + (((index + 1) * 37) % 71)}%`,
                          }}
                          {...hero}
                        />
                      ))}
                    </span>
                    {[6, 34, 60, 84].map((left, index) => (
                      <img
                        key={left}
                        src={art(`ka_${(index % 3) + 1}`)}
                        style={{ left: `${left}%` }}
                        alt=''
                        draggable={false}
                        {...hero}
                      />
                    ))}
                    <span className='cover-playhead' {...hero} />
                  </div>
                </div>
                <div className='cover-text' {...hero}>
                  <span className='cover-badge' {...hero}>
                    <img
                      src='/llm-demo/source/dianshangs2.svg'
                      alt=''
                      {...hero}
                    />
                    {p('qiShiYe.badgeWenAn')}
                  </span>
                  <h1 className='cover-title' {...hero}>
                    <span className='cover-title-text' {...hero}>
                      {p('qiShiYe.heroBiaoTi')}
                    </span>
                    <span className='cover-version' {...hero}>
                      {p('qiShiYe.banBenJiaoBiao')}
                    </span>
                  </h1>
                  <p className='cover-desc' {...hero}>
                    {p('qiShiYe.heroMiaoShu')}
                  </p>
                  <div className='cover-actions' {...hero}>
                    <Button
                      variant='ghost'
                      className='cover-btn cover-btn--primary'
                      disabled={props.busy}
                      onClick={props.onUpload}
                    >
                      <Upload size={16} />
                      {p('qiShiYe.heroKaiShi')}
                    </Button>
                    <Button
                      variant='ghost'
                      className='cover-btn'
                      onClick={props.onGuide}
                    >
                      <BookOpen size={16} />
                      {p('qiShiYe.wanFaShuoMing.anNiuWenAn')}
                    </Button>
                  </div>
                  <ol className='cover-steps' {...hero}>
                    {['liJie', 'zhuiWen', 'jingXiu', 'piLiang'].map(
                      (key, index) => (
                        <li key={key} {...hero}>
                          <span {...hero}>{n(index + 1)}</span>
                          {p(`qiShiYe.nengLiTiao.${key}`)}
                        </li>
                      )
                    )}
                  </ol>
                </div>
              </section>
            </div>
          </div>
        </div>
        <div className='sps2-above-wrapper' {...starter}>
          <section className='sps2-caozuoqu' {...starter}>
            <div className='sps2-caozuoqu-guang' {...starter} />
            <img
              className='sps2-caozuoqu-tu'
              src={art('mianban')}
              alt=''
              aria-hidden='true'
              {...starter}
            />
            <header className='sps2-caozuoqu-tou' {...starter}>
              <div className='sps2-caozuoqu-icon' {...starter}>
                <svg
                  viewBox='0 0 24 24'
                  fill='none'
                  stroke='currentColor'
                  strokeWidth='1.8'
                  strokeLinecap='round'
                  strokeLinejoin='round'
                  {...starter}
                >
                  <path d='M13 2L3 14h7l-1 8 11-13h-7l1-7z' {...starter} />
                </svg>
              </div>
              <div className='sps2-caozuoqu-wen' {...starter}>
                <div className='sps2-caozuoqu-biaoti' {...starter}>
                  {p('qiShiYe.caoZuoQu.biaoTi')}
                </div>
                <div className='sps2-caozuoqu-fubiaoti' {...starter}>
                  {p('qiShiYe.caoZuoQu.fuBiaoTi')}
                </div>
              </div>
            </header>
            <div className='sps2-rukou' {...starter}>
              <div className='sps2-rukou-hang' {...starter}>
                <div className='sps2-rukou-biao' {...starter}>
                  <div className='sps2-rukou-icon-wrap' {...starter}>
                    <svg
                      className='sps2-rukou-icon'
                      viewBox='0 0 24 24'
                      fill='none'
                      stroke='currentColor'
                      strokeWidth='1.8'
                      strokeLinecap='round'
                      strokeLinejoin='round'
                      {...starter}
                    >
                      <rect
                        x='7'
                        y='3'
                        width='10'
                        height='18'
                        rx='2'
                        {...starter}
                      />
                      <path d='M11 18.5h2' {...starter} />
                    </svg>
                  </div>
                  <span className='sps2-rukou-biao-wen' {...starter}>
                    {p('canShuQu.huaMianFangXiang')}
                  </span>
                </div>
                <div className='sps2-rukou-qu' {...starter}>
                  <div
                    className='sps2-hsp-qie'
                    role='group'
                    aria-label={p('canShuQu.huaMianFangXiang')}
                    {...starter}
                  >
                    {[
                      ['竖屏', 'shuPing', 'shu', '9:16'],
                      ['横屏', 'hengPing', 'heng', '16:9'],
                    ].map(([value, key, shape, ratio]) => (
                      <Button
                        key={value}
                        variant='ghost'
                        className={`sps2-hsp-xiang ${props.form.videoS2Direction === value ? 'sps2-hsp-xiang-active' : ''}`}
                        aria-pressed={props.form.videoS2Direction === value}
                        disabled={props.busy}
                        onClick={() => props.field('videoS2Direction', value)}
                        {...starter}
                      >
                        <span
                          className={`sps2-hsp-kuang sps2-hsp-kuang-${shape}`}
                          {...starter}
                        />
                        <span {...starter}>{p(`canShuQu.${key}`)}</span>
                        <span className='sps2-hsp-bili' {...starter}>
                          {ratio}
                        </span>
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
              {(['style', 'focus'] as const).map((kind) => {
                const isStyle = kind === 'style',
                  key = isStyle ? 'videoS2Style' : 'videoS2Focus',
                  custom = isStyle ? 'videoS2StyleCustom' : 'videoS2FocusCustom'
                const label = p(
                    `canShuQu.${isStyle ? 'huaMianFengGe' : 'neiRongCeZhong'}`
                  ),
                  options = isStyle ? VIDEO_S2_STYLES : VIDEO_S2_FOCUS
                return (
                  <div className='sps2-rukou-hang' key={kind} {...starter}>
                    <div className='sps2-rukou-biao' {...starter}>
                      <div className='sps2-rukou-icon-wrap' {...starter}>
                        <svg
                          className='sps2-rukou-icon'
                          viewBox='0 0 24 24'
                          fill='none'
                          stroke='currentColor'
                          strokeWidth='1.8'
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          {...starter}
                        >
                          {isStyle ? (
                            <>
                              <path
                                d='M12 3a9 9 0 1 0 0 18 2.5 2.5 0 0 0 2.5-2.5c0-1.4 1.1-2.5 2.5-2.5H19a2 2 0 0 0 2-2 9 9 0 0 0-9-9z'
                                {...starter}
                              />
                              <circle cx='7.5' cy='10.5' r='1' {...starter} />
                              <circle cx='12' cy='7.5' r='1' {...starter} />
                              <circle cx='16.5' cy='10.5' r='1' {...starter} />
                            </>
                          ) : (
                            <>
                              <circle cx='12' cy='12' r='9' {...starter} />
                              <circle cx='12' cy='12' r='5' {...starter} />
                              <circle cx='12' cy='12' r='1.2' {...starter} />
                            </>
                          )}
                        </svg>
                      </div>
                      <span className='sps2-rukou-biao-wen' {...starter}>
                        {label}
                      </span>
                      <span className='sps2-rukou-sub' {...starter}>
                        {p('canShuQu.keXuan')}
                      </span>
                    </div>
                    <div className='sps2-rukou-qu' {...starter}>
                      <div
                        className='sps2-chip-qu'
                        role='group'
                        aria-label={label}
                        {...starter}
                      >
                        {options.map(([value, part]) => (
                          <Button
                            key={value}
                            variant='ghost'
                            className={`sps2-hsp-xiang sps2-chip ${props.form[key] === value ? 'sps2-hsp-xiang-active' : ''}`}
                            aria-pressed={props.form[key] === value}
                            disabled={props.busy}
                            onClick={() => props.field(key, value)}
                            {...starter}
                          >
                            {p(
                              `canShuQu.${isStyle ? 'fengGe' : 'ceZhong'}.${part}`
                            )}
                          </Button>
                        ))}
                        {props.form[key] === '自定义' && (
                          <Input
                            maxLength={30}
                            className='sps2-chip-input'
                            aria-label={label}
                            placeholder={p(
                              `canShuQu.${isStyle ? 'ziDingYiFengGeZhanWei' : 'ziDingYiCeZhongZhanWei'}`
                            )}
                            value={String(props.form[custom] ?? '')}
                            disabled={props.busy}
                            onChange={(event) =>
                              props.field(
                                custom,
                                event.target.value.slice(0, 30)
                              )
                            }
                            {...starter}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
          <section
            className='sps2-liangdian'
            aria-label={p('qiShiYe.wanFaShuoMing.liangDian.biaoTi')}
            {...starter}
          >
            {['canKaoTu', 'jingTou', 'bingFa'].map((key, index) => (
              <article
                className='highlight-card'
                key={key}
                {...scope('522de4e2')}
              >
                <div className='highlight-bg' {...scope('522de4e2')}>
                  <img
                    src={art(
                      ['bg_cankao', 'bg_jingtou', 'bg_bingfa'][index] ??
                        'bg_cankao'
                    )}
                    alt=''
                    loading='lazy'
                    {...scope('522de4e2')}
                  />
                </div>
                <div
                  className='highlight-shade'
                  aria-hidden='true'
                  {...scope('522de4e2')}
                />
                <span className='highlight-no' {...scope('522de4e2')}>
                  0{n(index + 1)}
                </span>
                <span className='highlight-icon' {...scope('522de4e2')}>
                  {index === 0 && <ImageIcon size={18} />}{' '}
                  {index === 1 && <Video size={18} />}{' '}
                  {index === 2 && <Zap size={18} />}
                </span>
                <strong {...scope('522de4e2')}>
                  {p(`qiShiYe.wanFaShuoMing.liangDian.${key}BiaoTi`)}
                </strong>
                <p {...scope('522de4e2')}>
                  {p(`qiShiYe.wanFaShuoMing.liangDian.${key}MiaoShu`)}
                </p>
              </article>
            ))}
          </section>
        </div>
      </div>
      <div
        className='bottom-input-wrapper'
        ref={composer}
        {...scope('bd07c7ad')}
      >
        <form
          className='bottom-container'
          onSubmit={submit}
          {...scope('bd07c7ad')}
        >
          <div className='top-section' {...scope('bd07c7ad')}>
            <div className='left-section' {...scope('bd07c7ad')}>
              <div className='cankaotu-container' {...scope('f636fbdd')}>
                {!props.images.length ? (
                  <Button
                    variant='ghost'
                    className='initial-upload'
                    aria-label={p('qiShiYe.shangPinTu')}
                    disabled={props.busy}
                    onClick={props.onUpload}
                    {...scope('f636fbdd')}
                  >
                    <div className='upload-placeholder' {...scope('f636fbdd')}>
                      <span className='plus-icon' {...scope('f636fbdd')}>
                        +
                      </span>
                      <span className='frame-label' {...scope('f636fbdd')}>
                        {p('qiShiYe.shangPinTu')}
                      </span>
                    </div>
                  </Button>
                ) : (
                  <div
                    className='image-stack-container is-expanded'
                    {...scope('f636fbdd')}
                  >
                    {props.images.map((image, index) => (
                      <div
                        key={videoS2ImageId(image)}
                        className='image-upload-card stacked-card has-image'
                        style={{
                          transform: `translateX(${(index * 56) / 16}rem) rotate(${index % 2 === 0 ? -8 : 8}deg)`,
                          zIndex: index + 1,
                        }}
                        {...scope('f636fbdd')}
                      >
                        <img
                          className='image-preview'
                          src={image.url}
                          alt={image.name}
                          {...scope('f636fbdd')}
                        />
                        <Button
                          variant='ghost'
                          className='delete-btn-expanded'
                          aria-label={`${t('agent.shiPinS2.gongGong.shanChu')} ${image.name}`}
                          disabled={props.busy}
                          onClick={() => props.onRemove(videoS2ImageId(image))}
                          {...scope('f636fbdd')}
                        >
                          ×
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className='right-section' {...scope('bd07c7ad')}>
              <div className='shurukuang-wrapper' {...scope('a6179c67')}>
                <Textarea
                  className='shurukuang-textarea'
                  aria-label={p('qiShiYe.shuRuZhanWei')}
                  placeholder={p('qiShiYe.shuRuZhanWei')}
                  value={String(props.form.prompt ?? '')}
                  disabled={props.busy}
                  onChange={(event) =>
                    props.field('prompt', event.target.value)
                  }
                  {...scope('a6179c67')}
                />
              </div>
            </div>
          </div>
          <div className='bottom-section' {...scope('bd07c7ad')}>
            <div
              className='bottom-action-slot bottom-action-left'
              {...scope('bd07c7ad')}
            >
              <Button
                variant='ghost'
                className='settings-btn'
                onClick={props.onSettings}
                aria-label={t('agent.shiPinS2.qiShiYe.sheZhi')}
              >
                <Settings2 size={15} />
              </Button>
              <Button
                variant='ghost'
                className='settings-btn'
                onClick={props.onGuide}
              >
                <BookOpen size={15} />
                {p('qiShiYe.wanFaShuoMing.anNiuWenAn')}
              </Button>
            </div>
            <div className='spacer' {...scope('bd07c7ad')} />
            <div
              className='bottom-action-slot bottom-action-right'
              {...scope('bd07c7ad')}
            >
              <Button
                variant='ghost'
                disabled={props.busy || props.images.length >= 9}
                onClick={props.onUpload}
              >
                <Plus size={14} />
                {p('qiShiYe.shangPinTu')}
              </Button>
              <Button
                variant='ghost'
                disabled={props.busy}
                onClick={props.onAssets}
              >
                <ImageIcon size={14} />
                {t('videoS2.assets')}
              </Button>
              <Button
                variant='ghost'
                onClick={() => setScan(!scan)}
                aria-label={t('videoS2.scan')}
              >
                <ScanLine size={15} />
              </Button>
            </div>
            <Button
              type='submit'
              variant='ghost'
              className='send-button'
              disabled={
                props.busy || props.images.length < 1 || props.images.length > 9
              }
              aria-label={p('qiShiYe.heroKaiShi')}
              {...scope('bd07c7ad')}
            >
              <svg
                viewBox='0 0 24 24'
                fill='currentColor'
                width='16'
                height='16'
              >
                <path d='M12 4l6 7h-4v9h-4v-9H6l6-7z' />
              </svg>
            </Button>
          </div>
          {scan && <p role='status'>{t('videoS2.scanUnavailable')}</p>}
        </form>
      </div>
    </div>
  )
}
