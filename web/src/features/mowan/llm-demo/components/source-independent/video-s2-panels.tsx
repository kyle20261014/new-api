import { Dialog as Primitive } from '@base-ui/react/dialog'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Globe,
  Image as ImageIcon,
  Languages,
  Video,
  X,
} from 'lucide-react'
import { useState, useRef, type ReactNode } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog as DialogRoot,
  DialogClose,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

import { MODELS } from '../../data/catalog'
import { getDemoChannels } from '../../data/channels'
import type {
  IndependentNode,
  IndependentOutput,
} from '../../data/source-independent-state'
import { VIDEO_MODEL_CONFIGS } from '../../data/video-models'
import type { SourceVideoS2MessageKey } from '../../i18n/source-video-s2-messages'
import { extensionForMime } from '../../lib/format'
import {
  allowedParamOptions,
  paramLabel,
  paramOption,
} from '../../lib/param-display'
import { useT } from '../common'
import {
  VIDEO_S2_LANGUAGES,
  VIDEO_S2_STRATEGIES,
  videoS2Count,
  type VideoS2Form,
} from './video-s2-helpers'

const scope = (id: string) => ({ [`data-v-${id}`]: '' }),
  settings = scope('5398071e'),
  guide = scope('324782d9'),
  viewer = scope('7a8d6bff')
interface PanelProps {
  mode: 'settings' | 'guide' | 'viewer' | 'shot-params'
  form: VideoS2Form
  busy: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onSave?: (form: VideoS2Form) => void
  output?: IndependentOutput
  outputs?: IndependentOutput[]
  onNavigate?: (output: IndependentOutput) => void
  onRegenerate?: (output: IndependentOutput) => void
  node?: IndependentNode
  onNodeChange?: (values: Record<string, string>) => void
}
function SourcePopup(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'settings' | 'guide'
  title: string
  description: string
  children: ReactNode
  footer?: ReactNode
}) {
  const { t } = useT()
  const config = {
    scope: settings,
    overlay: 'sps2-sz-zhezhao',
    panel: 'sps2-sz-mianban',
    header: 'sps2-sz-tou',
    title: 'sps2-sz-biaoti',
    description: 'sps2-sz-fubiao',
    body: 'sps2-sz-shen',
    footer: 'sps2-sz-jiao',
    close: 'sps2-sz-guanbi',
  }
  if (props.mode === 'guide') {
    return (
      <DialogRoot open={props.open} onOpenChange={props.onOpenChange}>
        <DialogPortal className='source-agent-host s2-piaoceng source-video-s2-portal'>
          <DialogOverlay
            forceRender
            className='guide-overlay'
            {...scope('4fe70dd4')}
          />
          <Primitive.Popup
            className='guide-container source-video-s2-popup'
            {...scope('4fe70dd4')}
          >
            <DialogClose
              render={
                <Button
                  variant='ghost'
                  className='close-btn'
                  aria-label={t('agent.shiPinS2.gongGong.guanBi')}
                />
              }
              {...scope('4fe70dd4')}
            >
              <svg
                width='20'
                height='20'
                viewBox='0 0 24 24'
                fill='none'
                {...scope('4fe70dd4')}
              >
                <path
                  d='M18 6L6 18M6 6l12 12'
                  stroke='currentColor'
                  strokeWidth='2'
                  strokeLinecap='round'
                  {...scope('4fe70dd4')}
                />
              </svg>
            </DialogClose>
            <div className='guide-scroll' {...scope('4fe70dd4')}>
              {props.children}
            </div>
          </Primitive.Popup>
        </DialogPortal>
      </DialogRoot>
    )
  }
  return (
    <DialogRoot open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPortal className='source-agent-host s2-piaoceng source-video-s2-portal'>
        <DialogOverlay
          forceRender
          className={config.overlay}
          {...config.scope}
        />
        <Primitive.Popup
          className={`${config.panel} source-video-s2-popup`}
          {...config.scope}
        >
          <div className={config.header} {...config.scope}>
            <div {...config.scope}>
              <DialogTitle
                render={<h2 />}
                className={config.title}
                {...config.scope}
              >
                {props.title}
              </DialogTitle>
              <DialogDescription
                className={config.description}
                {...config.scope}
              >
                {props.description}
              </DialogDescription>
            </div>
            <DialogClose
              render={
                <Button
                  variant='ghost'
                  className={config.close}
                  aria-label={t('agent.shiPinS2.gongGong.guanBi')}
                />
              }
              {...config.scope}
            >
              <X size={16} strokeWidth={1.8} />
            </DialogClose>
          </div>
          <div className={config.body} {...config.scope}>
            {props.children}
          </div>
          {props.footer && (
            <div className={config.footer} {...config.scope}>
              {props.footer}
            </div>
          )}
        </Primitive.Popup>
      </DialogPortal>
    </DialogRoot>
  )
}
function SettingsPanel(props: PanelProps) {
  const { t, n } = useT()
  const p = (key: string) =>
    t(`agent.shiPinS2.sheZhi.${key}` as SourceVideoS2MessageKey)
  const [draft, setDraft] = useState(props.form),
    [discard, setDiscard] = useState(false)
  const dirty = JSON.stringify(draft) !== JSON.stringify(props.form)
  const set = (key: string, value: string | number | boolean) => {
    if (!props.busy) setDraft((current) => ({ ...current, [key]: value }))
  }
  const close = (open: boolean) => {
    if (!open && dirty) {
      setDiscard(true)
      return
    }
    props.onOpenChange?.(open)
  }
  const chatChannels = getDemoChannels(String(draft.videoS2ChatModel ?? ''))
  const title = p('biaoTi')
  return (
    <>
      <SourcePopup
        mode='settings'
        open={!!props.open}
        onOpenChange={close}
        title={title}
        description={p('fuBiaoTi')}
        footer={
          <>
            <Button
              variant='ghost'
              className='sps2-sz-ci-anniu'
              onClick={() => close(false)}
              {...settings}
            >
              {t('agent.shiPinS2.gongGong.quXiao')}
            </Button>
            <Button
              variant='ghost'
              className='sps2-sz-zhu-anniu'
              disabled={props.busy || !dirty}
              onClick={() => {
                if (!props.busy) {
                  props.onSave?.({
                    ...draft,
                    videoS2Count: videoS2Count(draft.videoS2Count),
                  })
                }
              }}
              {...settings}
            >
              {p('baoCun')}
            </Button>
          </>
        }
      >
        <div className='sps2-sz-liangLie' {...settings}>
          <section className='sps2-sz-lie' {...settings}>
            <h3 className='sps2-sz-lie-biao' {...settings}>
              {p('fenZuMoXingYuYuYan')}
            </h3>
            {(
              [
                [
                  'chat',
                  'videoS2ChatModel',
                  'duiHuaMoXing',
                  'duiHuaMoXingShuoMing',
                ],
                [
                  'video',
                  'videoS2VideoModel',
                  'shiPinMoXing',
                  'shiPinMoXingShuoMing',
                ],
                [
                  'image',
                  'videoS2ImageModel',
                  'tuPianMoXing',
                  'tuPianMoXingShuoMing',
                ],
              ] as const
            ).map(([category, key, label, note]) => (
              <div className='sps2-sz-ka' key={key} {...settings}>
                <label className='sps2-sz-ka-biao' {...settings}>
                  {category === 'image' && <ImageIcon size={14} />}{' '}
                  {category === 'video' && <Video size={14} />}
                  <span>{p(label)}</span>
                  <NativeSelect
                    className='sps2-sz-moxing-chufa'
                    value={String(draft[key] ?? '')}
                    disabled={props.busy}
                    onChange={(event) => {
                      if (props.busy) return
                      setDraft((current) => ({
                        ...current,
                        [key]: event.target.value,
                        ...(category === 'chat'
                          ? { videoS2ChatChannel: '' }
                          : {}),
                      }))
                    }}
                    {...settings}
                  >
                    {MODELS.filter((model) => model.category === category).map(
                      (model) => (
                        <NativeSelectOption key={model.id} value={model.id}>
                          {model.name}
                        </NativeSelectOption>
                      )
                    )}
                  </NativeSelect>
                </label>
                <div className='sps2-sz-ka-shuo' {...settings}>
                  {p(note)}
                </div>
                {category === 'chat' && (
                  <label className='sps2-sz-ka-biao' {...settings}>
                    {t('videoS2.channel')}
                    <NativeSelect
                      className='sps2-sz-shuru'
                      value={String(draft.videoS2ChatChannel ?? '')}
                      disabled={props.busy}
                      onChange={(event) =>
                        set('videoS2ChatChannel', event.target.value)
                      }
                      {...settings}
                    >
                      <NativeSelectOption value=''>
                        {p('duiHuaQuDaoGenSui')}
                      </NativeSelectOption>
                      {chatChannels.map((channel) => (
                        <NativeSelectOption key={channel.id} value={channel.id}>
                          {channel.name}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </label>
                )}
              </div>
            ))}
            <div className='sps2-sz-ka' {...settings}>
              <div className='sps2-sz-ka-biao' {...settings}>
                <Languages size={14} />
                {p('tiShiCiYuYan')}
              </div>
              <div className='sps2-sz-ka-shuo' {...settings}>
                {p('tiShiCiYuYanShuoMing')}
              </div>
              <div
                className='sps2-sz-chip-zu'
                role='group'
                aria-label={p('tiShiCiYuYan')}
                {...settings}
              >
                {VIDEO_S2_LANGUAGES.map(([value, key]) => (
                  <Button
                    key={value}
                    variant='ghost'
                    className={`sps2-sz-chip ${draft.videoS2PromptLanguage === value ? 'sps2-sz-chip-huo' : ''}`}
                    aria-pressed={draft.videoS2PromptLanguage === value}
                    disabled={props.busy}
                    onClick={() => set('videoS2PromptLanguage', value)}
                    {...settings}
                  >
                    {p(key)}
                  </Button>
                ))}
              </div>
              <Input
                className='sps2-sz-shuru sps2-sz-yuyan-shuru'
                maxLength={50}
                aria-label={p('ziDingYiYuYan')}
                placeholder={p('ziDingYiYuYanZhanWei')}
                value={
                  VIDEO_S2_LANGUAGES.some(
                    ([value]) => value === draft.videoS2PromptLanguage
                  )
                    ? ''
                    : String(draft.videoS2PromptLanguage ?? '')
                }
                disabled={props.busy}
                onChange={(event) =>
                  set('videoS2PromptLanguage', event.target.value.slice(0, 50))
                }
                {...settings}
              />
            </div>
          </section>
          <section className='sps2-sz-lie' {...settings}>
            <h3 className='sps2-sz-lie-biao' {...settings}>
              {p('fenZuDiaoDuYuGongJu')}
            </h3>
            <div className='sps2-sz-ka' {...settings}>
              <label className='sps2-sz-ka-biao' {...settings}>
                {p('zhiNengDiaoDu')}
                <NativeSelect
                  className='sps2-sz-moxing-chufa'
                  value={String(draft.videoS2Strategy)}
                  disabled={props.busy}
                  onChange={(event) =>
                    set('videoS2Strategy', event.target.value)
                  }
                  {...settings}
                >
                  {VIDEO_S2_STRATEGIES.map(([value, key]) => (
                    <NativeSelectOption key={value} value={value}>
                      {p(key)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              <div className='sps2-sz-ka-shuo' {...settings}>
                {p('zhiNengDiaoDuShuoMing')}
              </div>
            </div>
            <div className='sps2-sz-ka' {...settings}>
              <div className='sps2-sz-ka-biao' {...settings}>
                {p('tongYongGongJu')}
              </div>
              {(
                [
                  ['videoS2Search', 'lianWangSouSuo', 'lianWangSouSuoShuoMing'],
                  ['videoS2Scrape', 'wangYeTaYin', 'wangYeTaYinShuoMing'],
                ] as const
              ).map(([key, label, note]) => (
                <label key={key} className='sps2-sz-gongju-hang' {...settings}>
                  <Globe className='sps2-sz-gongju-tubiao' size={14} />
                  <span className='sps2-sz-gongju-wen' {...settings}>
                    <span className='sps2-sz-gongju-ming' {...settings}>
                      {p(label)}
                    </span>
                    <span className='sps2-sz-gongju-shuo' {...settings}>
                      {p(note)}
                    </span>
                  </span>
                  <Button
                    variant='ghost'
                    className={`sps2-sz-kaiguan ${draft[key] ? 'sps2-sz-kaiguan-kai' : ''}`}
                    role='switch'
                    aria-label={p(label)}
                    aria-checked={!!draft[key]}
                    disabled={props.busy}
                    onClick={() => set(key, !draft[key])}
                    {...settings}
                  >
                    <span className='sps2-sz-kaiguan-qiu' {...settings} />
                  </Button>
                </label>
              ))}
            </div>
            <div className='sps2-sz-ka' {...settings}>
              <div className='sps2-sz-ka-biao' {...settings}>
                {p('chuPianCanShu')}
              </div>
              <div className='sps2-sz-canshu-kuai' {...settings}>
                <div className='sps2-sz-canshu-ming' {...settings}>
                  {p('moRenTiaoShu')}
                </div>
                <div className='sps2-sz-chip-zu' {...settings}>
                  {[1, 3, 5, 10, 20].map((count) => (
                    <Button
                      key={count}
                      variant='ghost'
                      className={`sps2-sz-chip ${draft.videoS2Count === count ? 'sps2-sz-chip-huo' : ''}`}
                      aria-pressed={draft.videoS2Count === count}
                      disabled={props.busy}
                      onClick={() => set('videoS2Count', count)}
                      {...settings}
                    >
                      {n(count)}
                    </Button>
                  ))}
                </div>
                <Input
                  className='sps2-sz-shuru'
                  type='number'
                  min={1}
                  max={20}
                  aria-label={p('moRenTiaoShu')}
                  value={videoS2Count(draft.videoS2Count)}
                  disabled={props.busy}
                  onChange={(event) =>
                    set('videoS2Count', videoS2Count(event.target.value, 1))
                  }
                  {...settings}
                />
              </div>
              <div className='sps2-sz-canshu-kuai' {...settings}>
                <div className='sps2-sz-canshu-ming' {...settings}>
                  {p('fenBianLvShangXian')}
                </div>
                <div className='sps2-sz-chip-zu' {...settings}>
                  {['', '480p', '720p', '1080p'].map((value) => (
                    <Button
                      key={value}
                      variant='ghost'
                      className={`sps2-sz-chip ${draft.videoS2Resolution === value ? 'sps2-sz-chip-huo' : ''}`}
                      aria-pressed={draft.videoS2Resolution === value}
                      disabled={props.busy}
                      onClick={() => set('videoS2Resolution', value)}
                      {...settings}
                    >
                      {value || p('buXian')}
                    </Button>
                  ))}
                </div>
              </div>
              <div className='sps2-sz-canshu-kuai' {...settings}>
                <div className='sps2-sz-canshu-ming' {...settings}>
                  {p('shiChangShangXian')}
                </div>
                <div className='sps2-sz-chip-zu' {...settings}>
                  {[0, 5, 10, 15, 20, 25, 30].map((value) => (
                    <Button
                      key={value}
                      variant='ghost'
                      className={`sps2-sz-chip ${draft.videoS2Duration === value ? 'sps2-sz-chip-huo' : ''}`}
                      aria-pressed={draft.videoS2Duration === value}
                      disabled={props.busy}
                      onClick={() => set('videoS2Duration', value)}
                      {...settings}
                    >
                      {value ? t('videoS2.seconds', { n: value }) : p('buXian')}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          </section>
          <p className='sps2-sz-ka-shuo' {...settings}>
            {t('videoS2.catalogNote')}
          </p>
        </div>
      </SourcePopup>
      <ConfirmDialog
        open={discard}
        onOpenChange={setDiscard}
        title={p('weiBaoCunBiaoTi')}
        desc={p('weiBaoCunNeiRong')}
        confirmText={p('weiBaoCunFangQi')}
        cancelBtnText={t('agent.shiPinS2.gongGong.quXiao')}
        className='source-video-s2-confirm'
        handleConfirm={() => {
          setDiscard(false)
          props.onOpenChange?.(false)
        }}
      />
    </>
  )
}
const guideShapes = {
  team: (
    <>
      <path d='M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2' {...guide} />
      <circle cx='9' cy='7' r='4' {...guide} />
      <path
        d='M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75'
        {...guide}
      />
    </>
  ),
  crown: <path d='M2 20h20M4 20V9l4 3 4-8 4 8 4-3v11' {...guide} />,
  microphone: (
    <>
      <path
        d='M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z'
        {...guide}
      />
      <path d='M19 10v2a7 7 0 0 1-14 0v-2' {...guide} />
      <line x1='12' y1='19' x2='12' y2='23' {...guide} />
      <line x1='8' y1='23' x2='16' y2='23' {...guide} />
    </>
  ),
  clock: (
    <>
      <circle cx='12' cy='12' r='9' {...guide} />
      <path d='M12 7v5l3 3' {...guide} />
    </>
  ),
  star: (
    <path
      d='M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 21 12 17.27 5.82 21 7 14.14l-5-4.87 6.91-1.01L12 2z'
      {...guide}
    />
  ),
  image: (
    <>
      <rect x='3' y='3' width='18' height='18' rx='2' {...guide} />
      <circle cx='8.5' cy='8.5' r='1.5' {...guide} />
      <path d='M21 15l-5-5L5 21' {...guide} />
    </>
  ),
  video: (
    <>
      <path d='M23 7l-7 5 7 5V7z' {...guide} />
      <rect x='1' y='5' width='15' height='14' rx='2' {...guide} />
    </>
  ),
  bolt: <polygon points='13 2 3 14 12 14 11 22 21 10 12 10 13 2' {...guide} />,
}
function guideSvg(kind: keyof typeof guideShapes, strokeWidth = 1.6) {
  return (
    <svg
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
      {...guide}
    >
      {guideShapes[kind]}
    </svg>
  )
}
function GuidePanel(props: PanelProps) {
  const { t } = useT()
  const icons = ['image', 'video', 'bolt'] as const
  const p = (key: string) =>
    t(
      `agent.shiPinS2.dianshang.qiShiYe.wanFaShuoMing.${key}` as SourceVideoS2MessageKey
    )
  const members = [
    'zongJian',
    'fangTan',
    'jianDing',
    'dongCha',
    'maiDian',
    'wenAn',
    'guiHua',
    'tiShiCi',
    'daoYan',
    'shiPinTiShi',
    'zhiJian',
  ]
  return (
    <SourcePopup
      mode='guide'
      open={!!props.open}
      onOpenChange={(open) => props.onOpenChange?.(open)}
      title={p('biaoTi')}
      description={p('fuBiaoTi')}
    >
      <div className='sps2-wf' {...guide}>
        <section className='sps2-wf-hero' {...guide}>
          <div className='sps2-wf-hero-guang' {...guide} />
          <div className='sps2-wf-meixian' {...guide}>
            <span className='sps2-wf-meixian-dian' {...guide} />
            <span {...guide}>{p('meiXian')}</span>
          </div>
          <DialogTitle render={<h2 />} className='sps2-wf-biaoti' {...guide}>
            {p('biaoTi')}
          </DialogTitle>
          <DialogDescription className='sps2-wf-fubiaoti' {...guide}>
            {p('fuBiaoTi')}
          </DialogDescription>
          <div className='sps2-wf-biaoqian-hang' {...guide}>
            {['quanTao', 'wenAn', 'keKong'].map((key) => (
              <span key={key} className='sps2-wf-biaoqian' {...guide}>
                {p(`biaoQian.${key}`)}
              </span>
            ))}
          </div>
        </section>
        <section className='sps2-wf-qu' {...guide}>
          <div className='sps2-wf-qu-tou' {...guide}>
            <div className='sps2-wf-qu-icon sps2-wf-icon-tuandui' {...guide}>
              {guideSvg('team')}
            </div>
            <h3 className='sps2-wf-qu-biaoti' {...guide}>
              {p('tuanDui.biaoTi')}
            </h3>
          </div>
          <p className='sps2-wf-qu-miaoshu' {...guide}>
            {p('tuanDui.miaoShu')}
          </p>
          <div className='sps2-wf-zongjian' {...guide}>
            <div className='sps2-wf-zongjian-hui' {...guide} />
            <div className='sps2-wf-zongjian-tou' {...guide}>
              {guideSvg('crown')}
            </div>
            <div className='sps2-wf-zongjian-shen' {...guide}>
              <div className='sps2-wf-zongjian-ming' {...guide}>
                <span {...guide}>{p('tuanDui.chengYuan.zongJianMing')}</span>
                <span className='sps2-wf-zongjian-pai' {...guide}>
                  {t(
                    'agent.shiPinS2.dianshang.qiShiYe.tuanDui.zhuGuanBiaoQian'
                  )}
                </span>
              </div>
              <div className='sps2-wf-zongjian-zhi' {...guide}>
                {p('tuanDui.chengYuan.zongJianZhi')}
              </div>
            </div>
          </div>
          <div className='sps2-wf-yuangong-grid' {...guide}>
            {members.slice(1).map((key, index) => (
              <div key={key} className='sps2-wf-yuangong' {...guide}>
                <div className='sps2-wf-yuangong-hao' {...guide}>
                  {String(index + 1).padStart(2, '0')}
                </div>
                <div className='sps2-wf-yuangong-shen' {...guide}>
                  <div className='sps2-wf-yuangong-ming' {...guide}>
                    {p(`tuanDui.chengYuan.${key}Ming`)}
                  </div>
                  <div className='sps2-wf-yuangong-zhi' {...guide}>
                    {p(`tuanDui.chengYuan.${key}Zhi`)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className='sps2-wf-zhongdian-qu' {...guide}>
          <div className='sps2-wf-zhongdian-guang' {...guide} />
          <div className='sps2-wf-zhongdian-nei' {...guide}>
            <div className='sps2-wf-zhongdian-tou' {...guide}>
              <div className='sps2-wf-zhongdian-icon' {...guide}>
                {guideSvg('microphone', 2)}
              </div>
              <h3 className='sps2-wf-zhongdian-biaoti' {...guide}>
                {p('zhongDian.biaoTi')}
              </h3>
              <span className='sps2-wf-zhongdian-badge' {...guide}>
                HOT
              </span>
            </div>
            <p className='sps2-wf-zhongdian-miao' {...guide}>
              {p('zhongDian.miaoShu')}
            </p>
            <div className='sps2-wf-zhongdian-lizi' {...guide}>
              <div className='sps2-wf-lizi-biaoti' {...guide}>
                {p('zhongDian.liZiBiaoTi')}
              </div>
              <div className='sps2-wf-lizi-lie' {...guide}>
                {[1, 2].map((index) => (
                  <div className='sps2-wf-lizi-xiang' key={index} {...guide}>
                    <div className='sps2-wf-lizi-yu' {...guide}>
                      <span className='sps2-wf-lizi-role' {...guide}>
                        YOU
                      </span>
                      <span className='sps2-wf-lizi-wen' {...guide}>
                        {p(`zhongDian.liZi${index}YuYan`)}
                      </span>
                    </div>
                    <div className='sps2-wf-lizi-hua' {...guide}>
                      <svg
                        viewBox='0 0 24 24'
                        fill='none'
                        stroke='currentColor'
                        strokeWidth='2'
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        className='sps2-wf-lizi-arrow'
                        {...guide}
                      >
                        <polyline points='9 18 15 12 9 6' {...guide} />
                      </svg>
                    </div>
                    <div className='sps2-wf-lizi-da' {...guide}>
                      <span className='sps2-wf-lizi-role-ai' {...guide}>
                        AI
                      </span>
                      <span className='sps2-wf-lizi-wen-ai' {...guide}>
                        {p(`zhongDian.liZi${index}JieGuo`)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
        <section className='sps2-wf-qu' {...guide}>
          <div className='sps2-wf-qu-tou' {...guide}>
            <div className='sps2-wf-qu-icon sps2-wf-icon-liucheng' {...guide}>
              {guideSvg('clock')}
            </div>
            <h3 className='sps2-wf-qu-biaoti' {...guide}>
              {p('liuCheng.biaoTi')}
            </h3>
            <span className='sps2-wf-qu-jiao' {...guide}>
              {p('liuCheng.fuBiaoTi')}
            </span>
          </div>
          <div className='sps2-wf-bu-lie' {...guide}>
            {[1, 2, 3, 4, 5, 6].map((index) => {
              const part = Math.floor((index - 1) / 2)
              return (
                <div
                  className={`sps2-wf-bu sps2-wf-bu-jieduan-${part}`}
                  key={index}
                  {...guide}
                >
                  <div className='sps2-wf-bu-zuo' {...guide}>
                    <div className='sps2-wf-bu-hao' {...guide}>
                      {String(index).padStart(2, '0')}
                    </div>
                    {index < 6 && (
                      <div className='sps2-wf-bu-xian' {...guide} />
                    )}
                  </div>
                  <div className='sps2-wf-bu-ka' {...guide}>
                    <div className='sps2-wf-bu-ka-tou' {...guide}>
                      <span className='sps2-wf-bu-jieduan-pai' {...guide}>
                        {p(
                          `liuCheng.jieDuan.${['zhunBei', 'xieZuo', 'jiaoFu'][part]}`
                        )}
                      </span>
                      <h4 className='sps2-wf-bu-biaoti' {...guide}>
                        {p(`liuCheng.bu${index}BiaoTi`)}
                      </h4>
                    </div>
                    <p className='sps2-wf-bu-miaoshu' {...guide}>
                      {p(`liuCheng.bu${index}MiaoShu`)}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
        <section className='sps2-wf-qu' {...guide}>
          <div className='sps2-wf-qu-tou' {...guide}>
            <div className='sps2-wf-qu-icon sps2-wf-icon-liangdian' {...guide}>
              {guideSvg('star')}
            </div>
            <h3 className='sps2-wf-qu-biaoti' {...guide}>
              {p('liangDian.biaoTi')}
            </h3>
          </div>
          <div className='sps2-wf-liangdian-grid' {...guide}>
            {['canKaoTu', 'jingTou', 'bingFa'].map((key, index) => (
              <div
                className={`sps2-wf-liangdian sps2-wf-liangdian-${index}`}
                key={key}
                {...guide}
              >
                <div className='sps2-wf-liangdian-icon' {...guide}>
                  {guideSvg(icons[index] ?? 'image')}
                </div>
                <h4 className='sps2-wf-liangdian-biaoti' {...guide}>
                  {p(`liangDian.${key}BiaoTi`)}
                </h4>
                <p className='sps2-wf-liangdian-miaoshu' {...guide}>
                  {p(`liangDian.${key}MiaoShu`)}
                </p>
              </div>
            ))}
          </div>
        </section>
        <section className='sps2-wf-jieyu' {...guide}>
          <div className='sps2-wf-jieyu-guang' {...guide} />
          <p {...guide}>{p('jieYu')}</p>
        </section>
        <p {...guide}>{t('videoS2.localNote')}</p>
      </div>
    </SourcePopup>
  )
}
function ShotParameters(props: PanelProps) {
  const { t, language } = useT()
  const node = props.node
  if (!node) return null
  const modelId =
    node.params?.model ?? String(props.form.videoS2VideoModel ?? '')
  const values = { ...node.params }
  const fields =
    VIDEO_MODEL_CONFIGS[modelId]?.fields.filter((field) =>
      ['resolution', 'aspect', 'version', 'mode'].includes(field.key)
    ) ?? []
  return (
    <div className='sps2-canshu-panel' {...scope('80e6c0ac')}>
      {fields.map((field) => (
        <label
          key={field.key}
          className='sps2-canshu-hang'
          {...scope('80e6c0ac')}
        >
          <span className='sps2-canshu-ming' {...scope('80e6c0ac')}>
            {paramLabel(field, language)}
          </span>
          <NativeSelect
            className='sps2-canshu-select'
            aria-label={paramLabel(field, language)}
            disabled={props.busy}
            value={values[field.key] ?? field.defaultValue}
            onChange={(event) => {
              if (!props.busy) {
                props.onNodeChange?.({ [field.key]: event.target.value })
              }
            }}
            {...scope('80e6c0ac')}
          >
            <NativeSelectOption value=''>
              {t('agent.shiPinS2.sheZhi.buXian')}
            </NativeSelectOption>
            {allowedParamOptions(field, values).map((value) => (
              <NativeSelectOption value={value} key={value}>
                {paramOption(value, language)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      ))}
      {!fields.length && <span>{t('videoS2.noCapabilities')}</span>}
    </div>
  )
}
function SourcePlayer(props: PanelProps) {
  const { t } = useT(),
    player = useRef<HTMLVideoElement>(null),
    image = useRef<HTMLImageElement>(null)
  const [failed, setFailed] = useState(false)
  const output = props.output
  if (!output) return null
  const css = scope('905a8e1b')
  const list = props.outputs?.some((item) => item.id === output.id)
    ? props.outputs
    : [output]
  const index = list.findIndex((item) => item.id === output.id)
  const navigate = (delta: number) => {
    const next = list[index + delta]
    if (next) props.onNavigate?.(next)
  }
  return (
    <DialogRoot
      open={!!props.open}
      onOpenChange={(open) => props.onOpenChange?.(open)}
    >
      <DialogPortal className='source-agent-host s2-piaoceng source-video-s2-portal'>
        <DialogOverlay forceRender className='video-player-modal' {...css} />
        <Primitive.Popup
          className={`video-container source-video-s2-popup${failed ? ' video-container-error' : ''}`}
          {...css}
          onKeyDown={(event) => {
            if (
              event.key === 'PageUp' ||
              (event.key === 'ArrowLeft' && event.shiftKey)
            ) {
              event.preventDefault()
              navigate(-1)
            }
            if (
              event.key === 'PageDown' ||
              (event.key === 'ArrowRight' && event.shiftKey)
            ) {
              event.preventDefault()
              navigate(1)
            }
          }}
        >
          <DialogTitle render={<h2 />} className='sr-only'>
            {t('agent.shiPinS2.huaBu.fangDa')}
          </DialogTitle>
          <DialogDescription className='sr-only'>
            {output.text || t('videoS2.localPreview')}
          </DialogDescription>
          <DialogClose
            render={
              <Button
                variant='ghost'
                className='close-button'
                aria-label={t(
                  'video.gongGongZuJian.boFangQi.boFangQi.closeEsc'
                )}
              />
            }
            {...css}
          >
            <X size={26} strokeWidth={2.2} {...css} />
          </DialogClose>
          <Button
            variant='ghost'
            className='download-button'
            aria-label={t(
              'video.gongGongZuJian.boFangQi.boFangQi.downloadVideo'
            )}
            render={
              <a
                href={output.url}
                download={`s2-${output.id}.${extensionForMime(output.mime ?? 'video/mp4', 'mp4')}`}
              />
            }
            {...css}
          >
            <Download size={21} strokeWidth={2.1} {...css} />
          </Button>
          {index > 0 && (
            <Button
              variant='ghost'
              className='nav-button nav-button-prev'
              aria-label={t('components.shiPinBoFangQi.shangYiGe')}
              onClick={() => navigate(-1)}
              {...css}
            >
              <ChevronLeft size={26} strokeWidth={2.2} {...css} />
            </Button>
          )}
          {index < list.length - 1 && (
            <Button
              variant='ghost'
              className='nav-button nav-button-next'
              aria-label={t('components.shiPinBoFangQi.xiaYiGe')}
              onClick={() => navigate(1)}
              {...css}
            >
              <ChevronRight size={26} strokeWidth={2.2} {...css} />
            </Button>
          )}
          {output.kind === 'video' ? (
            <video
              ref={player}
              className='video-player'
              src={output.url}
              controls
              playsInline
              preload='metadata'
              onError={() => setFailed(true)}
              onLoadedMetadata={() => setFailed(false)}
              {...css}
            />
          ) : (
            <img
              ref={image}
              className='video-player'
              src={output.url}
              alt={output.text ?? ''}
              onError={() => setFailed(true)}
              {...css}
            />
          )}
          {failed && (
            <div className='error-overlay' role='alert' {...css}>
              <span className='error-text' {...css}>
                {t('agent.shiPinS2.gongGong.caoZuoShiBai')}
              </span>
              <Button
                variant='ghost'
                onClick={() => {
                  setFailed(false)
                  if (player.current) player.current.load()
                  else if (image.current) image.current.src = output.url ?? ''
                }}
              >
                {t('common.retry')}
              </Button>
            </div>
          )}
        </Primitive.Popup>
        {props.onRegenerate && output.nodeId && (
          <div className='spck-caozuo-tiao' {...viewer}>
            <Button
              variant='ghost'
              className='spck-chongsheng-niu'
              disabled={props.busy}
              onClick={() => {
                if (!props.busy) props.onRegenerate?.(output)
              }}
              {...viewer}
            >
              <svg
                viewBox='0 0 14 14'
                width='13'
                height='13'
                fill='none'
                aria-hidden='true'
                {...viewer}
              >
                <path
                  d='M12 7A5 5 0 1 1 10.5 3.4M10.5 1v2.8H7.7'
                  stroke='currentColor'
                  strokeWidth='1.3'
                  strokeLinecap='round'
                  strokeLinejoin='round'
                  {...viewer}
                />
              </svg>
              {t('agent.shiPinS2.huaBu.chongXinShengCheng')}
            </Button>
          </div>
        )}
      </DialogPortal>
    </DialogRoot>
  )
}
export function VideoS2Panels(props: PanelProps) {
  if (props.mode === 'shot-params') return <ShotParameters {...props} />
  if (!props.open) return null
  if (props.mode === 'settings') return <SettingsPanel {...props} />
  if (props.mode === 'guide') return <GuidePanel {...props} />
  return <SourcePlayer key={props.output?.id} {...props} />
}
