import { useRef, useState } from 'react'

import { Button } from '@/components/ui/button'

import type { FixtureEntry } from '../../data/artifacts'
import { extensionForMime } from '../../lib/format'
import { useT } from '../common'

const THEMES = [
  {
    key: 'weiXinLv',
    color: '7,193,96',
    background: '#ffffff',
    text: '#333333',
  },
  {
    key: 'nuanCheng',
    color: '232,120,40',
    background: '#fffaf5',
    text: '#3b3128',
  },
  {
    key: 'moLvGuoFeng',
    color: '31,92,69',
    background: '#faf6ec',
    text: '#3a3a33',
  },
  {
    key: 'zangLan',
    color: '30,64,124',
    background: '#ffffff',
    text: '#2b2f38',
  },
  {
    key: 'meiFen',
    color: '214,84,120',
    background: '#fffafb',
    text: '#3a3035',
  },
  { key: 'shiMo', color: '58,58,66', background: '#ffffff', text: '#333333' },
] as const

export function SourceImagePreview({
  kind,
  title,
  text,
  images,
  createdAt,
  onPreview,
  onCopy,
}: {
  kind: 'note' | 'pictureBook' | 'article'
  title: string
  text: string
  images: FixtureEntry[]
  createdAt: number
  onPreview: (url: string) => void
  onCopy: () => void
}) {
  const { t, n } = useT()
  const [page, setPage] = useState(0)
  const [followed, setFollowed] = useState(false)
  const [themeIndex, setThemeIndex] = useState(0)
  const carousel = useRef<HTMLDivElement>(null)
  const active = Math.min(page, Math.max(images.length - 1, 0))
  const image = images[active]
  const scopes = {
    note: 'data-v-96798053',
    pictureBook: 'data-v-38882180',
    article: 'data-v-7aa7ba88',
  }
  const scope = { [scopes[kind]]: '' }
  const theme = THEMES[themeIndex] ?? THEMES[0]
  const date = new Date(createdAt)
  const dateLabel = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  const move = (index: number) => {
    setPage(index)
    carousel.current?.scrollTo?.({
      left: index * carousel.current.clientWidth,
      behavior: 'smooth',
    })
  }
  const download = (className: string) =>
    image ? (
      <Button
        {...scope}
        variant='ghost'
        className={className}
        render={
          <a
            href={image.url}
            download={`local-image-${active + 1}.${extensionForMime(image.mime)}`}
          />
        }
      >
        <svg
          viewBox='0 0 24 24'
          width='14'
          height='14'
          fill='none'
          aria-hidden='true'
        >
          <path
            d='M12 3v12M7 11l5 5 5-5M5 21h14'
            stroke='currentColor'
            strokeWidth='1.8'
            strokeLinecap='round'
            strokeLinejoin='round'
          />
        </svg>
        <span>{t('agent.shengTuS2.huaBu.xiaZai')}</span>
      </Button>
    ) : (
      <Button {...scope} variant='ghost' className={className} disabled>
        {t('agent.shengTuS2.huaBu.xiaZai')}
      </Button>
    )
  const previewImage = (className?: string) =>
    image ? (
      <img
        {...scope}
        className={className}
        src={image.url}
        alt={title}
        loading='lazy'
        draggable={false}
        role='button'
        tabIndex={0}
        onClick={() => onPreview(image.url)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onPreview(image.url)
          }
        }}
      />
    ) : null

  if (kind === 'pictureBook') {
    return (
      <div {...scope} className='hb-yl'>
        <div {...scope} className='hb-yl-toolbar'>
          <div {...scope} className='hb-yl-toolbar-tip'>
            {t('agent.shengTuS2.huiben.yuLan.gongJuTiao')} ·{' '}
            {t('sourceImage.localNote')}
          </div>
          {download('hb-yl-dabao')}
        </div>
        {image ? (
          <>
            <div {...scope} className='hb-yl-shu'>
              <Button
                {...scope}
                variant='ghost'
                className='hb-yl-fan hb-yl-fan-zuo'
                disabled={active <= 0}
                aria-label={t('agent.shengTuS2.huiben.yuLan.shangYiYe')}
                onClick={() => move(active - 1)}
              >
                <svg
                  viewBox='0 0 24 24'
                  width='20'
                  height='20'
                  fill='none'
                  aria-hidden='true'
                >
                  <path
                    d='M15 5l-7 7 7 7'
                    stroke='currentColor'
                    strokeWidth='2'
                    strokeLinecap='round'
                    strokeLinejoin='round'
                  />
                </svg>
              </Button>
              <div {...scope} className='hb-yl-yemian'>
                <div {...scope} className='hb-yl-zhuangding' />
                {previewImage('hb-yl-tu')}
                <div {...scope} className='hb-yl-yema'>
                  {active === 0
                    ? t('agent.shengTuS2.huiben.yuLan.fengMian')
                    : t('agent.shengTuS2.huiben.yuLan.diJiYe', {
                        n: n(active),
                      })}{' '}
                  · {n(active + 1)}/{n(images.length)}
                </div>
              </div>
              <Button
                {...scope}
                variant='ghost'
                className='hb-yl-fan hb-yl-fan-you'
                disabled={active >= images.length - 1}
                aria-label={t('agent.shengTuS2.huiben.yuLan.xiaYiYe')}
                onClick={() => move(active + 1)}
              >
                <svg
                  viewBox='0 0 24 24'
                  width='20'
                  height='20'
                  fill='none'
                  aria-hidden='true'
                >
                  <path
                    d='M9 5l7 7-7 7'
                    stroke='currentColor'
                    strokeWidth='2'
                    strokeLinecap='round'
                    strokeLinejoin='round'
                  />
                </svg>
              </Button>
            </div>
            <div {...scope} className='hb-yl-wengao'>
              <div {...scope} className='hb-yl-wengao-tou'>
                <span {...scope} className='hb-yl-wengao-biao'>
                  {t('agent.shengTuS2.huiben.yuLan.benYeWenGao')}
                </span>
                <span {...scope} className='hb-yl-shuming'>
                  {title}
                </span>
              </div>
              <p {...scope} className='hb-yl-wengao-wen'>
                {text}
              </p>
            </div>
            <div {...scope} className='hb-yl-suolue'>
              {images.map((item, index) => (
                <Button
                  key={item.id}
                  {...scope}
                  variant='ghost'
                  className={`hb-yl-suolue-xiang${active === index ? ' hb-yl-suolue-active' : ''}`}
                  aria-pressed={active === index}
                  onClick={() => move(index)}
                >
                  <img
                    {...scope}
                    src={item.url}
                    alt={n(index + 1)}
                    loading='lazy'
                  />
                  <span {...scope} className='hb-yl-suolue-hao'>
                    {index === 0
                      ? t('agent.shengTuS2.huiben.yuLan.fengMian')
                      : n(index)}
                  </span>
                </Button>
              ))}
            </div>
          </>
        ) : (
          <div {...scope} className='hb-yl-kong'>
            <svg
              viewBox='0 0 48 48'
              width='44'
              height='44'
              fill='none'
              aria-hidden='true'
            >
              <path
                d='M24 13.5C20.5 10.2 15.8 9 10.5 9.4A2.5 2.5 0 0 0 8 11.9v22.4a2.4 2.4 0 0 0 2.6 2.4c4.9-.4 9.4.7 12.6 3.6a1.2 1.2 0 0 0 1.6 0c3.2-2.9 7.7-4 12.6-3.6a2.4 2.4 0 0 0 2.6-2.4V11.9a2.5 2.5 0 0 0-2.5-2.5C32.2 9 27.5 10.2 24 13.5ZM24 13.5v26.4'
                stroke='currentColor'
                strokeWidth='1.6'
                strokeLinejoin='round'
              />
            </svg>
            <span>{t('agent.shengTuS2.huiben.yuLan.tuKong')}</span>
          </div>
        )}
      </div>
    )
  }

  if (kind === 'note') {
    return (
      <div {...scope} className='xhs-yl'>
        <div {...scope} className='xhs-yl-toolbar'>
          <div {...scope} className='xhs-yl-toolbar-tip'>
            {t('agent.shengTuS2.xiaohongshu.yuLan.gongJuTiao')} ·{' '}
            {t('sourceImage.localNote')}
          </div>
          {download('xhs-yl-download')}
        </div>
        <div {...scope} className='xhs-phone'>
          <span {...scope} className='xhs-phone-jian xhs-phone-jian-jingyin' />
          <span
            {...scope}
            className='xhs-phone-jian xhs-phone-jian-yinliang1'
          />
          <span
            {...scope}
            className='xhs-phone-jian xhs-phone-jian-yinliang2'
          />
          <span {...scope} className='xhs-phone-jian xhs-phone-jian-dianyuan' />
          <div {...scope} className='xhs-phone-ping'>
            <PhoneStatus kind='xhs' />
            <div {...scope} className='xhs-dinglan'>
              <svg
                {...scope}
                className='xhs-dinglan-fanhui'
                viewBox='0 0 24 24'
                fill='none'
                width='20'
                height='20'
                aria-hidden='true'
              >
                <path
                  d='M15 18l-6-6 6-6'
                  stroke='currentColor'
                  strokeWidth='2'
                  strokeLinecap='round'
                />
              </svg>
              <span {...scope} className='xhs-dinglan-touxiang'>
                <img src='/llm-demo/source/xiaohongshu.svg' alt='' />
              </span>
              <span {...scope} className='xhs-dinglan-ming'>
                {t('agent.shengTuS2.xiaohongshu.yuLan.boZhuNiCheng')}
              </span>
              <Button
                {...scope}
                variant='ghost'
                className='xhs-dinglan-guanzhu'
                aria-pressed={followed}
                onClick={() => setFollowed(!followed)}
              >
                {t('agent.shengTuS2.xiaohongshu.yuLan.guanZhu')}
              </Button>
              <svg
                {...scope}
                className='xhs-dinglan-fenxiang'
                viewBox='0 0 24 24'
                fill='none'
                width='19'
                height='19'
                aria-hidden='true'
              >
                <path
                  d='M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13'
                  stroke='currentColor'
                  strokeWidth='1.8'
                  strokeLinecap='round'
                />
              </svg>
            </div>
            <div {...scope} className='xhs-neirong'>
              {image ? (
                <div {...scope} className='xhs-lunbo-wai'>
                  <div
                    {...scope}
                    className='xhs-lunbo'
                    ref={carousel}
                    onScroll={(event) => {
                      const width = event.currentTarget.clientWidth
                      if (width) {
                        setPage(
                          Math.min(
                            Math.round(event.currentTarget.scrollLeft / width),
                            images.length - 1
                          )
                        )
                      }
                    }}
                  >
                    {images.map((item) => (
                      <div key={item.id} {...scope} className='xhs-lunbo-ye'>
                        <img
                          {...scope}
                          src={item.url}
                          alt={title}
                          draggable={false}
                          loading='lazy'
                          role='button'
                          tabIndex={0}
                          onClick={() => onPreview(item.url)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') onPreview(item.url)
                          }}
                        />
                      </div>
                    ))}
                  </div>
                  <span {...scope} className='xhs-lunbo-jishu'>
                    {n(active + 1)}/{n(images.length)}
                  </span>
                  {images.length > 1 ? (
                    <div {...scope} className='xhs-lunbo-dian'>
                      {images.map((item, index) => (
                        <Button
                          key={item.id}
                          {...scope}
                          variant='ghost'
                          className={`xhs-lunbo-dian-ge${active === index ? ' xhs-lunbo-dian-huo' : ''}`}
                          aria-label={`${t('sourceImage.preview')} ${n(index + 1)}`}
                          aria-pressed={active === index}
                          onClick={() => move(index)}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div {...scope} className='xhs-lunbo-kong'>
                  {t('agent.shengTuS2.xiaohongshu.yuLan.tuKong')}
                </div>
              )}
              <div {...scope} className='xhs-wenzi'>
                <h3 {...scope} className='xhs-wenzi-biaoti'>
                  {title}
                </h3>
                <p {...scope} className='xhs-wenzi-zhengwen'>
                  {text}
                </p>
                <div {...scope} className='xhs-wenzi-shijian'>
                  {t('agent.shengTuS2.xiaohongshu.yuLan.bianJiYu')} {dateLabel}
                </div>
              </div>
              <div {...scope} className='xhs-fenge' />
              <div {...scope} className='xhs-pinglun-zhanwei'>
                {t('agent.shengTuS2.xiaohongshu.yuLan.pingLunZhanWei')}
              </div>
            </div>
            <div {...scope} className='xhs-dibulan'>
              <span {...scope} className='xhs-dibulan-shuru'>
                {t('agent.shengTuS2.xiaohongshu.yuLan.shuoDianShenMe')}
              </span>
              <span {...scope} className='xhs-dibulan-xiang'>
                <svg
                  viewBox='0 0 24 24'
                  fill='none'
                  width='19'
                  height='19'
                  aria-hidden='true'
                >
                  <path
                    d='M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z'
                    stroke='currentColor'
                    strokeWidth='1.7'
                  />
                </svg>
                {n(128)}
              </span>
              <span {...scope} className='xhs-dibulan-xiang'>
                <svg
                  viewBox='0 0 24 24'
                  fill='none'
                  width='19'
                  height='19'
                  aria-hidden='true'
                >
                  <path
                    d='m12 3 2.78 5.63 6.22.9-4.5 4.39 1.06 6.2L12 17.2l-5.56 2.92 1.06-6.2L3 9.53l6.22-.9L12 3z'
                    stroke='currentColor'
                    strokeWidth='1.7'
                  />
                </svg>
                {n(56)}
              </span>
              <span {...scope} className='xhs-dibulan-xiang'>
                <svg
                  viewBox='0 0 24 24'
                  fill='none'
                  width='19'
                  height='19'
                  aria-hidden='true'
                >
                  <path
                    d='M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z'
                    stroke='currentColor'
                    strokeWidth='1.7'
                  />
                </svg>
                {n(8)}
              </span>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div {...scope} className='gzh-yl'>
      <div {...scope} className='gzh-yl-toolbar'>
        <div {...scope} className='gzh-yl-toolbar-tip'>
          {t('agent.shengTuS2.gongzhonghao.yuLan.gongJuTiao')} ·{' '}
          {t('sourceImage.localNote')}
        </div>
        <div {...scope} className='gzh-yl-toolbar-niu'>
          <Button
            {...scope}
            variant='ghost'
            className='gzh-yl-niu'
            onClick={onCopy}
          >
            {t('agent.shengTuS2.gongzhonghao.yuLan.fuZhiMarkdown')}
          </Button>
          {download('gzh-yl-niu')}
        </div>
        <div
          {...scope}
          className='gzh-yl-zhuti'
          role='group'
          aria-label={t('agent.shengTuS2.gongzhonghao.paiBanZhuTi.biaoTi')}
        >
          <span {...scope} className='gzh-yl-zhuti-biao'>
            {t('agent.shengTuS2.gongzhonghao.paiBanZhuTi.biaoTi')}
          </span>
          {THEMES.map((item, index) => (
            <Button
              key={item.key}
              {...scope}
              variant='ghost'
              aria-pressed={themeIndex === index}
              className={`gzh-yl-zhuti-ge${themeIndex === index ? ' gzh-yl-zhuti-huo' : ''}`}
              onClick={() => setThemeIndex(index)}
            >
              <span
                {...scope}
                className='gzh-yl-zhuti-se'
                style={{
                  background: `rgb(${item.color})`,
                  boxShadow: `inset 0 0 0 3px ${item.background}`,
                }}
              />
              <span {...scope} className='gzh-yl-zhuti-ming'>
                {t(`agent.shengTuS2.gongzhonghao.paiBanZhuTi.ming.${item.key}`)}
              </span>
            </Button>
          ))}
        </div>
      </div>
      <div {...scope} className='gzh-phone'>
        <span {...scope} className='gzh-phone-jian gzh-phone-jian-jingyin' />
        <span {...scope} className='gzh-phone-jian gzh-phone-jian-yinliang1' />
        <span {...scope} className='gzh-phone-jian gzh-phone-jian-yinliang2' />
        <span {...scope} className='gzh-phone-jian gzh-phone-jian-dianyuan' />
        <div {...scope} className='gzh-phone-ping'>
          <PhoneStatus kind='gzh' />
          <div {...scope} className='gzh-dinglan'>
            <svg
              {...scope}
              className='gzh-dinglan-fanhui'
              viewBox='0 0 24 24'
              fill='none'
              width='20'
              height='20'
              aria-hidden='true'
            >
              <path
                d='M15 18l-6-6 6-6'
                stroke='currentColor'
                strokeWidth='2'
                strokeLinecap='round'
              />
            </svg>
            <span {...scope} className='gzh-dinglan-zhan' />
            <svg
              {...scope}
              className='gzh-dinglan-gengduo'
              viewBox='0 0 24 24'
              width='20'
              height='20'
              fill='currentColor'
              aria-hidden='true'
            >
              <circle cx='5' cy='12' r='2' />
              <circle cx='12' cy='12' r='2' />
              <circle cx='19' cy='12' r='2' />
            </svg>
          </div>
          <div {...scope} className='gzh-neirong'>
            {image ? (
              <div {...scope} className='gzh-fengmian'>
                <div {...scope} className='gzh-fengmian-biao'>
                  <span>
                    {t('agent.shengTuS2.gongzhonghao.yuLan.fengMian')}
                  </span>
                  <span {...scope} className='gzh-fengmian-tishi'>
                    {t('agent.shengTuS2.gongzhonghao.yuLan.fengMianTiShi')}
                  </span>
                </div>
                {previewImage()}
                {images.length > 1 ? (
                  <div {...scope} className='gzh-fengmian-houxuan'>
                    {images.map((item, index) => (
                      <Button
                        key={item.id}
                        {...scope}
                        variant='ghost'
                        className={`gzh-fengmian-houxuan-ge${active === index ? ' gzh-fengmian-houxuan-huo' : ''}`}
                        aria-label={`${t('sourceImage.preview')} ${n(index + 1)}`}
                        aria-pressed={active === index}
                        onClick={() => setPage(index)}
                      >
                        <img {...scope} src={item.url} alt='' loading='lazy' />
                      </Button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
            <h1 {...scope} className='gzh-biaoti'>
              {title}
            </h1>
            <div {...scope} className='gzh-zuozhe-hang'>
              <span {...scope} className='gzh-zuozhe-ming'>
                {t('agent.shengTuS2.gongzhonghao.yuLan.zhangHaoMing')}
              </span>
              <span {...scope} className='gzh-zuozhe-riqi'>
                {dateLabel}
              </span>
              <span {...scope} className='gzh-zuozhe-zishu'>
                {t('agent.shengTuS2.gongzhonghao.yuLan.ziShu', {
                  n: n(text.length),
                })}
              </span>
            </div>
            <div
              {...scope}
              className='gzh-zhengwen'
              style={{ background: theme.background, color: theme.text }}
            >
              <p style={{ borderLeft: `4px solid rgb(${theme.color})` }}>
                {text}
              </p>
            </div>
            <div {...scope} className='gzh-jiewei'>
              <span>
                {t('agent.shengTuS2.gongzhonghao.yuLan.yueDu', { n: n(128) })}
              </span>
              <span {...scope} className='gzh-jiewei-dian'>
                ·
              </span>
              <span>
                {t('agent.shengTuS2.gongzhonghao.yuLan.zaiKan', { n: n(8) })}
              </span>
            </div>
          </div>
          <div {...scope} className='gzh-dibulan'>
            <span {...scope} className='gzh-dibulan-shuru'>
              {t('agent.shengTuS2.gongzhonghao.yuLan.xieLiuYan')}
            </span>
            <span {...scope} className='gzh-dibulan-xiang'>
              {n(128)}
            </span>
            <span {...scope} className='gzh-dibulan-xiang'>
              {n(8)}
            </span>
            <span {...scope} className='gzh-dibulan-xiang'>
              <svg
                viewBox='0 0 24 24'
                fill='none'
                width='19'
                height='19'
                aria-hidden='true'
              >
                <path
                  d='M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13'
                  stroke='currentColor'
                  strokeWidth='1.7'
                />
              </svg>
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

function PhoneStatus({ kind }: { kind: 'xhs' | 'gzh' }) {
  const scope = { [kind === 'xhs' ? 'data-v-96798053' : 'data-v-7aa7ba88']: '' }
  return (
    <>
      <div {...scope} className={`${kind}-phone-dao`} />
      <div {...scope} className={`${kind}-zhuangtailan`}>
        <span {...scope} className={`${kind}-ztl-shijian`}>
          9:41
        </span>
        <span {...scope} className={`${kind}-ztl-you`}>
          <svg
            viewBox='0 0 18 12'
            width='15'
            height='10'
            fill='currentColor'
            aria-hidden='true'
          >
            <rect x='0' y='8' width='3' height='4' rx='.8' />
            <rect x='4.5' y='5.5' width='3' height='6.5' rx='.8' />
            <rect x='9' y='3' width='3' height='9' rx='.8' />
            <rect x='13.5' y='.5' width='3' height='11.5' rx='.8' />
          </svg>
          <span {...scope} className={`${kind}-ztl-dianchi`}>
            <span {...scope} className={`${kind}-ztl-dianchi-liang`} />
          </span>
        </span>
      </div>
    </>
  )
}
