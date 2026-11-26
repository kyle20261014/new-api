import {
  ArrowUpRight,
  Check,
  FileSpreadsheet,
  FileText,
  Layers,
  LoaderCircle,
  Plus,
  Presentation,
  Quote,
  Scale,
  Settings2,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import {
  createReportPreview,
  advanceReportPreview,
  reportSceneState,
  type ReportPreview,
} from '../lib/source-report-preview'
import type { AttachmentRef } from '../types'
import { useT } from './common'

import '../source-report-original.css'
import '../source-report-adapter.css'

const q = { 'data-v-0b4ce2ce': '' }
const upload = { 'data-v-59ff40ad': '' }
const hud = { 'data-v-9598fbd5': '' }
const artwork = '/llm-demo/source/report/'
interface ReportScene {
  gengXin: (state: ReturnType<typeof reportSceneState>) => void
  xiaoHui: () => void
}
interface ReportSceneModule {
  zhiChiWebGL: () => boolean
  YanJiuChangJing: new (
    element: HTMLElement,
    options: { liangSe: boolean }
  ) => ReportScene
}
const sceneUrl = `${artwork}scene/changJing-BfXQcYer.js`
const templates = [
  { value: '财报分析', key: 'caiBao', image: 'caibao' },
  { value: '行业研报', key: 'hangYe', image: 'hangye' },
  { value: '竞品对比', key: 'jingPin', image: 'jingpin' },
  { value: '招投标审查', key: 'zhaoBiao', image: 'zhaobiao' },
  { value: '政策解读', key: 'zhengCe', image: 'zhengce' },
  { value: '通用研读', key: 'tongYong', image: 'tongyong' },
] as const
const stages = [
  { key: 'jieXi', code: 'PARSE' },
  { key: 'guiHua', code: 'PLAN' },
  { key: 'chouQu', code: 'EXTRACT' },
  { key: 'heYan', code: 'VERIFY' },
  { key: 'zhuanXie', code: 'COMPOSE' },
] as const

interface Props {
  goal: string
  onGoal: (value: string) => void
  template: string
  onTemplate: (value: string) => void
  materials: AttachmentRef[]
  onRemove: (id: string) => void
  onFiles: (files: File[]) => Promise<void>
  onConfigure: () => void
  onStart: () => void
  busy: boolean
  error: string
}

export function SourceReportScene({
  state: suppliedState,
}: {
  state?: ReportPreview
}) {
  const { t } = useT()
  const [marketingPreview, setPreview] = useState(createReportPreview)
  const preview = suppliedState ?? marketingPreview
  const previewRef = useRef(preview)
  const canvasRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<ReportScene | null>(null)
  const [sceneStatus, setSceneStatus] = useState<
    'loading' | 'webgl' | 'fallback'
  >('loading')
  useEffect(() => {
    if (
      suppliedState ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return
    }
    const timer = window.setInterval(
      () => setPreview((value) => advanceReportPreview(value)),
      420
    )
    return () => window.clearInterval(timer)
  }, [suppliedState])
  useEffect(() => {
    previewRef.current = preview
    sceneRef.current?.gengXin(reportSceneState(preview))
  }, [preview])
  useEffect(() => {
    let alive = true
    let themeObserver: MutationObserver | undefined
    const load = async () => {
      try {
        const module: ReportSceneModule = await import(
          /* webpackIgnore: true */ sceneUrl
        )
        if (!alive || !canvasRef.current) return
        if (
          typeof module.zhiChiWebGL !== 'function' ||
          typeof module.YanJiuChangJing !== 'function' ||
          !module.zhiChiWebGL()
        ) {
          setSceneStatus('fallback')
          return
        }
        const initialize = () => {
          if (!alive || !canvasRef.current) return
          sceneRef.current?.xiaoHui()
          sceneRef.current = null
          try {
            sceneRef.current = new module.YanJiuChangJing(canvasRef.current, {
              liangSe: document.documentElement.classList.contains('light'),
            })
            sceneRef.current.gengXin(reportSceneState(previewRef.current))
            setSceneStatus('webgl')
          } catch {
            const failedScene = sceneRef.current
            sceneRef.current = null
            failedScene?.xiaoHui()
            setSceneStatus('fallback')
          }
        }
        initialize()
        themeObserver = new MutationObserver(initialize)
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['class'],
        })
      } catch {
        if (alive) setSceneStatus('fallback')
      }
    }
    void load()
    return () => {
      alive = false
      themeObserver?.disconnect()
      sceneRef.current?.xiaoHui()
      sceneRef.current = null
    }
  }, [])
  // Source's HUD counters are a marketing preview, never extracted document evidence.
  const stage = (
    { 解析: 0, 规划: 1, 抽取: 2, 核验: 3, 撰写: 4, 完成: 4 } as const
  )[preview.jieDuan]
  const completed = preview.kuai.filter(
    (item) => item.zhuangTai === '已完成' || item.zhuangTai === '失败'
  ).length
  const legends = [
    ['dai', 'agent.baoGaoYanDu.changJing.daiChouQu'],
    ['zhong', 'agent.baoGaoYanDu.changJing.chouQuZhong'],
    ['wan', 'agent.baoGaoYanDu.changJing.yiWanCheng'],
    ['shi', 'agent.baoGaoYanDu.changJing.shiBai'],
  ] as const
  return (
    <div
      className={`yjcj jd-${preview.jieDuan === '完成' ? 'DONE' : stages[stage].code}`}
      data-renderer={sceneStatus}
      {...hud}
    >
      <div
        ref={canvasRef}
        className='yjcj-canvas'
        aria-hidden='true'
        {...hud}
      />
      {sceneStatus === 'fallback' ? (
        <img
          className='yjcj-jiangji'
          src={`${artwork}hero_bg.webp`}
          alt=''
          aria-hidden='true'
          {...hud}
        />
      ) : null}
      <div className='hud hud-zs' {...hud}>
        <span className='hud-ma' {...hud}>
          STAGE {String(stage + 1).padStart(2, '0')}
        </span>
        <span className='hud-fen' {...hud}>
          /
        </span>
        <span className='hud-jd' {...hud}>
          {stages[stage].code}
        </span>
        <span className='hud-deng' aria-hidden='true' {...hud} />
      </div>
      <div className='hud hud-ys' {...hud}>
        {legends.map(([kind, key]) => (
          <span className='tl' key={kind} {...hud}>
            <i className={`tl-k tl-${kind}`} {...hud} />
            {t(key)}
          </span>
        ))}
      </div>
      <div className='hud hud-zx' {...hud}>
        {[
          ['CHUNKS', suppliedState ? '—' : `${completed}/88`],
          ['EVIDENCE', suppliedState ? '—' : String(preview.zhengJu)],
          ['CONFLICT', suppliedState ? '—' : String(preview.chongTu)],
        ].map(([key, value]) => (
          <div className='dushu' key={key} {...hud}>
            <span className='ds-k' {...hud}>
              {key}
            </span>
            <span className='ds-v' {...hud}>
              {value}
            </span>
          </div>
        ))}
      </div>
      <div className='hud hud-yx' {...hud}>
        <svg
          className='biaochi'
          viewBox='0 0 120 14'
          aria-hidden='true'
          {...hud}
        >
          <path d='M1 3v8M1 7h118M30.5 5v4M60 3v8M89.5 5v4M119 3v8' {...hud} />
        </svg>
        <span {...hud}>{t('agent.baoGaoYanDu.changJing.biLi')}</span>
      </div>
      <svg className='zhunxin' viewBox='0 0 40 40' aria-hidden='true' {...hud}>
        <path d='M20 2v10M20 28v10M2 20h10M28 20h10' {...hud} />
        <circle cx='20' cy='20' r='5' {...hud} />
      </svg>
    </div>
  )
}

export function SourceReportStart(props: Props) {
  const { t, n } = useT()
  const fileRef = useRef<HTMLInputElement>(null)
  const dragDepth = useRef(0)
  const [dragging, setDragging] = useState(false)
  const selected =
    templates.find((item) => item.value === props.template) ?? templates[0]
  return (
    <div className='qsy' {...q}>
      <section className='qsy-hero' {...q}>
        <img
          className='hero-bj'
          src={`${artwork}hero_bg.webp`}
          alt=''
          aria-hidden='true'
          {...q}
        />
        <div className='hero-zuo' {...q}>
          <div className='hero-biao' {...q}>
            <span className='hb-ma' {...q}>
              RD-01
            </span>
            <span className='hb-xian' {...q} />
            <span {...q}>{t('agent.baoGaoYanDu.qiShi.biaoQian')}</span>
          </div>
          <h1 className='hero-ti' {...q}>
            {t('agent.baoGaoYanDu.qiShi.biaoTi1')}
            <br {...q} />
            <em {...q}>{t('agent.baoGaoYanDu.qiShi.biaoTi2')}</em>
          </h1>
          <p className='hero-fu' {...q}>
            {t('agent.baoGaoYanDu.qiShi.fuBiaoTi')}
          </p>
          <ul className='hero-neng' {...q}>
            {(
              [
                { key: 'zhuYe', icon: Layers },
                { key: 'heYan', icon: Scale },
                { key: 'chuChu', icon: Quote },
              ] as const
            ).map((item) => (
              <li key={item.key} {...q}>
                <span className='hn-tu' {...q}>
                  <item.icon
                    size={15}
                    strokeWidth={1.5}
                    absoluteStrokeWidth
                    aria-hidden='true'
                    {...q}
                  />
                </span>
                <span className='hn-wen' {...q}>
                  <b {...q}>
                    {t(`agent.baoGaoYanDu.qiShi.nengLi.${item.key}.biaoTi`)}
                  </b>
                  <small {...q}>
                    {t(`agent.baoGaoYanDu.qiShi.nengLi.${item.key}.shuoMing`)}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className='hero-you' {...q}>
          <div className='hero-kuang' {...q}>
            {['j1', 'j2', 'j3', 'j4'].map((corner) => (
              <i key={corner} className={`jiao ${corner}`} {...q} />
            ))}
            <SourceReportScene />
          </div>
          <img
            className='hero-zhuti'
            src={`${artwork}hero_zhuti.webp`}
            alt=''
            aria-hidden='true'
            {...q}
          />
          <span className='hero-zhu' {...q}>
            {t('agent.baoGaoYanDu.qiShi.yanShiZhu')}
          </span>
        </div>
      </section>
      <section className='qsy-shu' {...q}>
        <header className='shu-tou' {...q}>
          <div {...q}>
            <span className='shu-ma' {...q}>
              FORM · RESEARCH BRIEF
            </span>
            <h2 {...q}>{t('agent.baoGaoYanDu.qiShi.renWuShu')}</h2>
          </div>
          <button
            type='button'
            className='shu-pz'
            onClick={props.onConfigure}
            {...q}
          >
            <Settings2 size={15} strokeWidth={1.5} absoluteStrokeWidth {...q} />
            <span {...q}>{t('agent.baoGaoYanDu.qiShi.moXingPeiZhi')}</span>
          </button>
        </header>
        <div className='shu-hang' {...q}>
          <div className='shu-hao' {...q}>
            <span {...q}>01</span>
          </div>
          <div className='shu-nei' {...q}>
            <h3 {...q}>{t('agent.baoGaoYanDu.qiShi.buZhou1')}</h3>
            <div
              className={`scq ${dragging ? 'is-tuo' : ''} ${props.materials.length ? 'you-wenjian' : ''}`}
              {...upload}
              onDragEnter={(event) => {
                event.preventDefault()
                if (event.dataTransfer.types.includes('Files')) {
                  dragDepth.current++
                  setDragging(true)
                }
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={(event) => {
                event.preventDefault()
                dragDepth.current = Math.max(0, dragDepth.current - 1)
                if (!dragDepth.current) setDragging(false)
              }}
              onDrop={(event) => {
                event.preventDefault()
                dragDepth.current = 0
                setDragging(false)
                if (!props.busy) {
                  void props.onFiles([...event.dataTransfer.files])
                }
              }}
            >
              <input
                ref={fileRef}
                type='file'
                className='scq-input'
                multiple
                accept='.pdf,.xlsx,.docx,.pptx,.csv,.txt,.md'
                disabled={props.busy}
                {...upload}
                onChange={(event) => {
                  const files = [...(event.target.files ?? [])]
                  event.target.value = ''
                  void props.onFiles(files)
                }}
              />
              {props.materials.length ? (
                <>
                  <ul className='scq-lie' {...upload}>
                    {props.materials.map((item, index) => {
                      const ext =
                        item.name.split('.').at(-1)?.toLowerCase() ?? 'txt'
                      let Icon = FileText
                      if (ext === 'csv' || ext === 'xlsx') {
                        Icon = FileSpreadsheet
                      } else if (ext === 'pptx') {
                        Icon = Presentation
                      }
                      return (
                        <li className='wj st-cheng' key={item.id} {...upload}>
                          <span className='wj-xu' {...upload}>
                            D{String(index + 1).padStart(2, '0')}
                          </span>
                          <span className={`wj-tu lx-${ext}`} {...upload}>
                            <Icon size={16} strokeWidth={1.5} {...upload} />
                          </span>
                          <span
                            className='wj-ming'
                            title={item.name}
                            {...upload}
                          >
                            {item.name}
                          </span>
                          <span className='wj-da' {...upload}>
                            {n(Number((item.size / 1024).toFixed(1)))} KB
                          </span>
                          <span className='wj-zt' {...upload}>
                            <Check size={14} {...upload} />
                          </span>
                          <button
                            type='button'
                            className='wj-shan'
                            aria-label={t('agent.baoGaoYanDu.shangChuan.yiChu')}
                            disabled={props.busy}
                            onClick={() => props.onRemove(item.id)}
                            {...upload}
                          >
                            <X size={14} {...upload} />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                  <div className='scq-cao' {...upload}>
                    {props.materials.length < 10 ? (
                      <button
                        type='button'
                        className='scq-tian'
                        disabled={props.busy}
                        onClick={() => fileRef.current?.click()}
                        {...upload}
                      >
                        <Plus size={14} {...upload} />
                        <span {...upload}>
                          {t('agent.baoGaoYanDu.shangChuan.jiXu')}
                        </span>
                      </button>
                    ) : null}
                    <span className='scq-tongji' {...upload}>
                      {t('agent.baoGaoYanDu.shangChuan.tongJi', {
                        n: props.materials.length,
                        max: 10,
                        size: `${n(Number((props.materials.reduce((sum, item) => sum + item.size, 0) / 1024).toFixed(1)))} KB`,
                      })}
                    </span>
                  </div>
                </>
              ) : (
                <button
                  type='button'
                  className='scq-kong'
                  disabled={props.busy}
                  onClick={() => fileRef.current?.click()}
                  {...upload}
                >
                  <img
                    className='scq-tu'
                    src={`${artwork}shangchuan.webp`}
                    alt=''
                    aria-hidden='true'
                    {...upload}
                  />
                  <span className='scq-zhu' {...upload}>
                    {t('agent.baoGaoYanDu.shangChuan.biaoTi')}
                  </span>
                  <span className='scq-fu' {...upload}>
                    {t('agent.baoGaoYanDu.shangChuan.shuoMing', { n: 10 })}
                  </span>
                  <span className='scq-geshi' {...upload}>
                    {['pdf', 'xlsx', 'docx', 'pptx', 'csv', 'md'].map((ext) => (
                      <i key={ext} className={`gs-${ext}`} {...upload}>
                        {ext.toUpperCase()}
                      </i>
                    ))}
                  </span>
                </button>
              )}
              {dragging ? (
                <div className='scq-tuo-ceng' {...upload}>
                  <UploadCloud size={26} {...upload} />
                  <span {...upload}>
                    {t('agent.baoGaoYanDu.shangChuan.songKai')}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        </div>
        <div className='shu-hang' {...q}>
          <div className='shu-hao' {...q}>
            <span {...q}>02</span>
          </div>
          <div className='shu-nei' {...q}>
            <h3 {...q}>
              {t('agent.baoGaoYanDu.qiShi.buZhou2')}{' '}
              <small {...q}>{t('agent.baoGaoYanDu.qiShi.keXuan')}</small>
            </h3>
            <div className='mubiao' {...q}>
              <textarea
                rows={3}
                maxLength={2000}
                value={props.goal}
                onChange={(event) => props.onGoal(event.target.value)}
                placeholder={t('agent.baoGaoYanDu.qiShi.muBiaoZhanWei')}
                aria-label={t('agent.baoGaoYanDu.qiShi.buZhou2')}
                {...q}
              />
              <span className='mb-ji' {...q}>
                {props.goal.length}/2000
              </span>
            </div>
            <div className='shili' {...q}>
              <span className='sl-biao' {...q}>
                {t('agent.baoGaoYanDu.qiShi.shiLi')}
              </span>
              {([1, 2, 3] as const).map((index) => (
                <button
                  key={index}
                  type='button'
                  className='sl'
                  onClick={() =>
                    props.onGoal(
                      t(
                        `agent.baoGaoYanDu.fanBen.${selected.key}.shiLi${index}`
                      )
                    )
                  }
                  {...q}
                >
                  {t(`agent.baoGaoYanDu.fanBen.${selected.key}.shiLi${index}`)}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className='shu-hang' {...q}>
          <div className='shu-hao' {...q}>
            <span {...q}>03</span>
          </div>
          <div className='shu-nei' {...q}>
            <h3 {...q}>{t('agent.baoGaoYanDu.qiShi.buZhou3')}</h3>
            <div
              className='fanben'
              role='group'
              aria-label={t('agent.baoGaoYanDu.qiShi.buZhou3')}
              {...q}
            >
              {templates.map((item) => (
                <button
                  key={item.key}
                  type='button'
                  className={`fb ${selected.key === item.key ? 'is-xuan' : ''}`}
                  aria-pressed={selected.key === item.key}
                  onClick={() => props.onTemplate(item.value)}
                  {...q}
                >
                  <img
                    src={`${artwork}fanben_${item.image}.webp`}
                    alt=''
                    aria-hidden='true'
                    {...q}
                  />
                  <span className='fb-meng' {...q} />
                  <span className='fb-gou' {...q}>
                    <Check size={12} {...q} />
                  </span>
                  <span className='fb-wen' {...q}>
                    <b {...q}>
                      {t(`agent.baoGaoYanDu.fanBen.${item.key}.mingCheng`)}
                    </b>
                    <small {...q}>
                      {t(`agent.baoGaoYanDu.fanBen.${item.key}.miaoShu`)}
                    </small>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
        {props.error ? <p role='alert'>{props.error}</p> : null}
        <footer className='shu-di' {...q}>
          <p className='di-shuo' {...q}>
            <ShieldCheck size={14} {...q} />
            <span {...q}>{t('agent.baoGaoYanDu.qiShi.feiYongShuoMing')}</span>
          </p>
          <button
            type='button'
            className='kaishi'
            disabled={props.busy || !props.materials.length}
            onClick={props.onStart}
            {...q}
          >
            {props.busy ? (
              <LoaderCircle className='xz' size={16} {...q} />
            ) : (
              <ArrowUpRight size={16} {...q} />
            )}
            <span {...q}>
              {t(
                props.busy
                  ? 'agent.baoGaoYanDu.qiShi.chuangJianZhong'
                  : 'agent.baoGaoYanDu.qiShi.kaiShi'
              )}
            </span>
          </button>
        </footer>
      </section>
      <section className='qsy-liu' {...q}>
        <header {...q}>
          <span className='shu-ma' {...q}>
            FIG. 1
          </span>
          <h2 {...q}>{t('agent.baoGaoYanDu.qiShi.liuChengBiaoTi')}</h2>
        </header>
        <ol className='liu' {...q}>
          {stages.map((item, index) => (
            <li key={item.key} {...q}>
              <span className='liu-ma' {...q}>
                {String(index + 1).padStart(2, '0')} · {item.code}
              </span>
              <b {...q}>{t(`agent.baoGaoYanDu.jieDian.${item.key}.biaoTi`)}</b>
              <small {...q}>
                {t(`agent.baoGaoYanDu.jieDian.${item.key}.jieShao`)}
              </small>
              {index < stages.length - 1 ? (
                <i className='liu-jian' {...q} />
              ) : null}
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
