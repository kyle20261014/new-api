import { AudioLines, Clapperboard, Film } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import { MODELS } from '../../data/catalog'
import {
  MUSIC_HERO_ASSETS,
  normalizeMusicLyrics,
  musicShotDraft,
  validMusicShot,
} from '../../data/source-independent-music'
import {
  isSourceIndependentSnapshot,
  type IndependentNode,
} from '../../data/source-independent-state'
import { musicKey as independentKey } from '../../i18n/source-independent-music-messages'
import { newId } from '../../lib/format'
import { deleteAgentRunWithTasks } from '../../lib/task-engine'
import { useDemoStore, type AgentRun } from '../../store'
import { useT } from '../common'
import { Dialog } from '../dialog'
import { independentScope as scope } from './source-scope'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

import '../../source-independent-music.css'

interface MusicProps extends IndependentFamilyProps {
  onOpenUpload: () => void
  onOpenAssets: () => void
  onNewTask: () => void
}
const RUN_STATUS = {
  pending: 'ind.processing',
  complete: 'ind.results',
  error: 'ind.generationFailed',
} as const
const HERO_CARDS = [
  { depth: 24, rotation: -8, delay: 0, period: 7, number: '01' },
  { depth: 34, rotation: 6, delay: 1.4, period: 8, number: '07' },
  { depth: 46, rotation: -3, delay: 0.7, period: 6.5, number: '12' },
]
const CAPABILITY_ICONS = [AudioLines, Clapperboard, Film]
export function MusicWorkspace(props: MusicProps) {
  const { t, n } = useT(),
    f = props.state.form
  const runs = useDemoStore((state) => state.agentRuns)
  const activeId = useDemoStore((state) => state.activeAgentRunId)
  const assets = useDemoStore((state) => state.assets)
  const [setup, setSetup] = useState(false)
  const [tutorial, setTutorial] = useState(false)
  const [importError, setImportError] = useState('')
  const [playhead, setPlayhead] = useState(0)
  const [heroError, setHeroError] = useState(false)
  const [deleting, setDeleting] = useState<AgentRun | null>(null)
  const [preview, setPreview] = useState<AgentRun | null>(null)
  const audio = useRef<HTMLAudioElement>(null),
    lyricsInput = useRef<HTMLInputElement>(null)
  const importEpoch = useRef(0)
  useEffect(() => {
    importEpoch.current++
    setImportError('')
  }, [activeId])
  useEffect(
    () => () => {
      importEpoch.current++
    },
    []
  )
  const s = scope(props.id, 'BianJiYe'),
    home = scope(props.id, 'ShouYe'),
    modal = scope(props.id, 'XinJianTanChuang')
  const track = props.materials.find((material) => material.kind === 'audio')
  const duration = track?.duration ?? 0
  const shots = props.state.nodes.filter((node) => node.stage === 'mv-shot')
  const workId = (run: AgentRun) =>
    String(run.independent?.form.mvWorkId || run.id)
  const ownRuns = [
    ...new Map(
      runs
        .filter(
          (run) =>
            run.agentId === props.id &&
            isSourceIndependentSnapshot(run.independent)
        )
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((run) => [workId(run), run])
    ).values(),
  ].sort((a, b) => b.createdAt - a.createdAt)
  const started = f.mvStarted === true
  const update = (id: string, change: Partial<IndependentNode>) =>
    props.patch({
      nodes: props.state.nodes.map((node) =>
        node.id === id ? { ...node, ...change } : node
      ),
    })
  const parameter = (node: IndependentNode, key: string, value: string) =>
    update(node.id, { params: { ...node.params, [key]: value } })
  const outputUrl = (nodeId: string, kind: 'image' | 'video') => {
    const output = props.state.outputs.find(
      (item) => item.nodeId === nodeId && item.kind === kind
    )
    const asset = assets.find((item) => item.id === output?.assetId)
    const url = asset?.url ?? output?.url
    return url && (!url.startsWith('blob:') || asset?.url) ? url : undefined
  }
  const createDraft = () => {
    const nodes = musicShotDraft(
      String(f.lyrics ?? ''),
      duration,
      String(f.rhythm ?? 'medium')
    ).map((shot): IndependentNode => ({
      id: newId('mv-shot'),
      stage: 'mv-shot',
      kind: 'image',
      text: shot.text,
      x: 0,
      y: 0,
      params: {
        start: String(shot.start),
        end: String(shot.end),
        visual: shot.text,
        section: 'verse',
      },
    }))
    const snapshot = {
      ...props.state,
      nodes: [
        ...props.state.nodes.filter((node) => node.stage !== 'mv-shot'),
        ...nodes,
      ],
      form: { ...f, mvStarted: true, mvWorkId: f.mvWorkId || newId('mv-work') },
      tab: 'storyboard',
    }
    const store = useDemoStore.getState()
    const current = store.agentRuns.find(
      (run) =>
        run.id === activeId &&
        run.agentId === props.id &&
        isSourceIndependentSnapshot(run.independent)
    )
    if (current) props.patch(snapshot)
    else {
      const id = newId('independent-mv')
      store.addAgentRun({
        id,
        agentId: props.id,
        input: String(
          f.title || track?.name || t(independentKey('ind.music.title'))
        ),
        stage: 0,
        status: 'complete',
        automatic: false,
        createdAt: Date.now(),
        pages: nodes.length,
        independent: snapshot,
      })
      useDemoStore.setState({ activeAgentRunId: id })
    }
    setSetup(false)
  }
  const request = (kind: 'image' | 'video', node?: IndependentNode) => {
    if (
      node &&
      !validMusicShot(node.params?.start, node.params?.end, duration)
    ) {
      return
    }
    if (
      !node &&
      kind === 'video' &&
      (!shots.length ||
        shots.some(
          (shot) =>
            !validMusicShot(shot.params?.start, shot.params?.end, duration) ||
            !outputUrl(shot.id, 'video')
        ))
    ) {
      return
    }
    props.field('activeStage', node?.id ?? '')
    props.onRequestGenerate(kind)
  }
  const seek = (time: number) => {
    const bounded = Math.max(0, Math.min(duration, time))
    if (audio.current) audio.current.currentTime = bounded
    setPlayhead(bounded)
  }
  const importLyrics = async (file: File) => {
    const token = ++importEpoch.current
    if (!/\.(lrc|txt)$/i.test(file.name) || file.size > 512 * 1024) {
      setImportError(t(independentKey('ind.music.lyricFileLimit')))
      return
    }
    try {
      const bytes = await file.arrayBuffer()
      let text = new TextDecoder('utf-8').decode(bytes)
      if (text.includes('�')) text = new TextDecoder('gb18030').decode(bytes)
      const normalized = normalizeMusicLyrics(text)
      if (token !== importEpoch.current) return
      if (!normalized.trim()) {
        setImportError(t('ind.inputRequired'))
        return
      }
      props.field('lyrics', [...normalized].slice(0, 6000).join(''))
      setImportError('')
    } catch {
      if (token === importEpoch.current) setImportError(t('ind.uploadFailed'))
    }
  }
  const newWork = () => {
    props.onNewTask()
    setSetup(true)
  }
  const workMedia = (run: AgentRun, kind: 'image' | 'video') => {
    const output = run.independent?.outputs.find(
      (item) => item.kind === kind && (kind === 'image' || !item.nodeId)
    )
    const url =
      assets.find((asset) => asset.id === output?.assetId)?.url ?? output?.url
    return url &&
      (!url.startsWith('blob:') ||
        assets.some(
          (asset) => asset.id === output?.assetId && asset.url === url
        ))
      ? url
      : undefined
  }
  const openWork = (run: AgentRun) => {
    const current = useDemoStore
      .getState()
      .agentRuns.find((item) => item.id === run.id && item.agentId === props.id)
    if (!current || !isSourceIndependentSnapshot(current.independent)) return
    useDemoStore.setState({ activeAgentRunId: current.id })
    useDemoStore.getState().updateAgentRun(current.id, {
      independent: {
        ...current.independent,
        form: { ...current.independent.form, mvStarted: true },
      },
    })
    setPreview(null)
  }
  const deleteWork = () => {
    if (!deleting) return
    const store = useDemoStore.getState()
    const matches = store.agentRuns.filter(
      (run) =>
        run.agentId === props.id &&
        isSourceIndependentSnapshot(run.independent) &&
        workId(run) === workId(deleting)
    )
    for (const run of matches) {
      deleteAgentRunWithTasks(run.id)
    }
    setDeleting(null)
  }
  return (
    <div
      className='gs-yemian mv-yemian mv-zhuke independent-music'
      {...scope(props.id, 'YinYueMV')}
    >
      {!started ? (
        <div className='mv-sy gs-gundong' {...home}>
          <section
            className='mv-hero is-jinru'
            {...scope(props.id, 'HeroZhuTu')}
          >
            <div
              className='mv-hero-ceng mv-hero-bj'
              {...scope(props.id, 'HeroZhuTu')}
            >
              <img
                src={MUSIC_HERO_ASSETS.background}
                alt=''
                draggable={false}
                onError={() => setHeroError(true)}
                {...scope(props.id, 'HeroZhuTu')}
              />
            </div>
            <div
              className='mv-hero-guang'
              aria-hidden='true'
              {...scope(props.id, 'HeroZhuTu')}
            >
              <span
                className='mv-hero-guang-hong'
                {...scope(props.id, 'HeroZhuTu')}
              />
              <span
                className='mv-hero-guang-qing'
                {...scope(props.id, 'HeroZhuTu')}
              />
              <i
                className='mv-hero-shu mv-hero-shu--1'
                {...scope(props.id, 'HeroZhuTu')}
              />
              <i
                className='mv-hero-shu mv-hero-shu--2'
                {...scope(props.id, 'HeroZhuTu')}
              />
            </div>
            <div
              className='mv-hero-zhezhao'
              aria-hidden='true'
              {...scope(props.id, 'HeroZhuTu')}
            />
            <div
              className='mv-hero-ceng mv-hero-changpian'
              aria-hidden='true'
              {...scope(props.id, 'HeroZhuTu')}
            >
              <img
                src={MUSIC_HERO_ASSETS.record}
                alt=''
                draggable={false}
                onError={() => setHeroError(true)}
                {...scope(props.id, 'HeroZhuTu')}
              />
            </div>
            <div
              className='mv-hero-ceng mv-hero-kalie'
              {...scope(props.id, 'HeroZhuTu')}
            >
              {HERO_CARDS.map((card, index) => {
                const style: CSSProperties & {
                  '--shen': string
                  '--xuan': string
                } = {
                  '--shen': `${card.depth}px`,
                  '--xuan': `${card.rotation}deg`,
                }
                return (
                  <div
                    key={card.number}
                    className={`mv-hero-ka mv-hero-ka--${index + 1}`}
                    style={style}
                    {...scope(props.id, 'HeroZhuTu')}
                  >
                    <div
                      className='mv-hero-ka-nei'
                      style={{
                        animationDelay: `${card.delay}s`,
                        animationDuration: `${card.period}s`,
                      }}
                      {...scope(props.id, 'HeroZhuTu')}
                    >
                      <img
                        src={MUSIC_HERO_ASSETS.cards[index]}
                        alt=''
                        draggable={false}
                        onError={() => setHeroError(true)}
                        {...scope(props.id, 'HeroZhuTu')}
                      />
                      <span
                        className='mv-hero-ka-biao'
                        {...scope(props.id, 'HeroZhuTu')}
                      >
                        {card.number}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
            <div
              className='mv-hero-ceng mv-hero-renceng'
              {...scope(props.id, 'HeroZhuTu')}
            >
              <img
                className='mv-hero-ren'
                src={MUSIC_HERO_ASSETS.person}
                alt=''
                draggable={false}
                onError={() => setHeroError(true)}
                {...scope(props.id, 'HeroZhuTu')}
              />
            </div>
            <div className='mv-hero-wen' {...scope(props.id, 'HeroZhuTu')}>
              <span
                className='mv-hero-biaoqian'
                {...scope(props.id, 'HeroZhuTu')}
              >
                {t(independentKey('ind.music.badge'))}
              </span>
              <h1 {...scope(props.id, 'HeroZhuTu')}>
                {t(independentKey('ind.music.title'))}
              </h1>
              <p {...scope(props.id, 'HeroZhuTu')}>
                {t(independentKey('ind.music.subtitle'))}
              </p>
              <div className='mv-hero-caozuo' {...scope(props.id, 'HeroZhuTu')}>
                <Button
                  className='gs-anniu gs-anniu--zhu mv-hero-zhuanniu'
                  onClick={newWork}
                  {...scope(props.id, 'HeroZhuTu')}
                >
                  {t('ind.new')}
                </Button>
                <Button
                  className='gs-anniu mv-hero-cianniu'
                  variant='outline'
                  onClick={() => setTutorial(true)}
                  {...scope(props.id, 'HeroZhuTu')}
                >
                  {t(independentKey('ind.music.tutorial'))}
                </Button>
              </div>
              <ol
                className='mv-hero-liucheng'
                {...scope(props.id, 'HeroZhuTu')}
              >
                {(
                  [
                    'upload',
                    'visualBible',
                    'storyboard',
                    'composeVideo',
                  ] as const
                ).map((key, index) => (
                  <li key={key} {...scope(props.id, 'HeroZhuTu')}>
                    <span>{n(index + 1)}</span>
                    {t(
                      independentKey(
                        key === 'visualBible' || key === 'storyboard'
                          ? `ind.tab.${key}`
                          : `ind.${key}`
                      )
                    )}
                  </li>
                ))}
              </ol>
            </div>
          </section>
          {heroError && <p role='status'>{t('ind.assetUnavailable')}</p>}
          <section className='mv-sy-nengli' {...home}>
            {(['jieXi', 'fenJing', 'chengPian'] as const).map((key, index) => {
              const c = scope(props.id, 'NengLiKa'),
                Icon = CAPABILITY_ICONS[index]
              return (
                <article className='mv-nl mv-miaobian' key={key} {...c}>
                  <div className='mv-nl-bj' {...c}>
                    <img
                      src={MUSIC_HERO_ASSETS.capabilities[index]}
                      alt=''
                      loading='lazy'
                      draggable={false}
                      {...c}
                    />
                  </div>
                  <div className='mv-nl-zhezhao' aria-hidden='true' {...c} />
                  <div className='mv-nl-nei' {...c}>
                    <span className='mv-nl-hao' {...c}>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className='mv-nl-tubiao' aria-hidden='true' {...c}>
                      <Icon size={18} />
                    </span>
                    <strong>
                      {t(independentKey(`ind.music.cap.${key}.title`))}
                    </strong>
                    <p>
                      {t(independentKey(`ind.music.cap.${key}.description`))}
                    </p>
                    <ul>
                      {(['one', 'two', 'three'] as const).map((trait) => (
                        <li key={trait} {...c}>
                          {t(independentKey(`ind.music.cap.${key}.${trait}`))}
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              )
            })}
          </section>
          <section className='mv-sy-qu' {...home}>
            <header className='mv-sy-tou' {...home}>
              <h2>{t(independentKey('ind.music.myWorks'))}</h2>
              <Button onClick={newWork}>{t('ind.new')}</Button>
            </header>
            {ownRuns.length ? (
              <div className='mv-sy-wangge' {...home}>
                {ownRuns.map((run) => {
                  const c = scope(props.id, 'ZuoPinKa'),
                    cover = workMedia(run, 'image'),
                    video = workMedia(run, 'video')
                  const open = () => (video ? setPreview(run) : openWork(run))
                  return (
                    <article
                      className='mv-zk mv-miaobian'
                      key={run.id}
                      role='button'
                      tabIndex={0}
                      aria-label={String(
                        run.independent?.form.title || run.input
                      )}
                      onClick={open}
                      onKeyDown={(event) => {
                        if (
                          event.target === event.currentTarget &&
                          (event.key === 'Enter' || event.key === ' ')
                        ) {
                          event.preventDefault()
                          open()
                        }
                      }}
                      {...c}
                    >
                      <div className='mv-zk-tu' {...c}>
                        {cover ? (
                          <img src={cover} alt='' loading='lazy' {...c} />
                        ) : (
                          <div className='mv-zk-wutu' {...c}>
                            <span
                              className='mv-zk-wutu-pian'
                              aria-hidden='true'
                              {...c}
                            >
                              <Film size={34} strokeWidth={1.2} />
                            </span>
                          </div>
                        )}
                      </div>
                      <div
                        className='mv-zk-zhezhao'
                        aria-hidden='true'
                        {...c}
                      />
                      <span
                        className={`mv-zk-zhuangtai ${run.status === 'pending' ? 'is-zhong' : ''}`}
                        {...c}
                      >
                        {t(RUN_STATUS[run.status])}
                      </span>
                      <span className='mv-zk-bili' {...c}>
                        {String(run.independent?.form.ratio ?? '16:9')}
                      </span>
                      <div className='mv-zk-xinxi' {...c}>
                        <strong className='mv-zk-biaoti' {...c}>
                          {String(run.independent?.form.title || run.input)}
                        </strong>
                        <span className='mv-zk-fu' {...c}>
                          {n(
                            run.independent?.nodes.filter(
                              (node) => node.stage === 'mv-shot'
                            ).length ?? 0
                          )}{' '}
                          · {t('ind.tab.storyboard')}
                        </span>
                      </div>
                      <button
                        type='button'
                        className='mv-zk-shan'
                        aria-label={t('ind.delete')}
                        title={t('ind.delete')}
                        onClick={(event) => {
                          event.stopPropagation()
                          setDeleting(run)
                        }}
                        {...c}
                      >
                        <svg
                          viewBox='0 0 24 24'
                          width='16'
                          height='16'
                          aria-hidden='true'
                        >
                          <path
                            d='M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7'
                            fill='none'
                            stroke='currentColor'
                            strokeWidth='1.5'
                          />
                        </svg>
                      </button>
                    </article>
                  )
                })}
              </div>
            ) : (
              <div className='mv-sy-kong' {...home}>
                <img
                  className='mv-sy-kong-tu'
                  src={MUSIC_HERO_ASSETS.empty}
                  alt=''
                  loading='lazy'
                  {...home}
                />
                <p>{t(independentKey('ind.music.noWorks'))}</p>
                <Button onClick={newWork}>{t('ind.new')}</Button>
              </div>
            )}
          </section>
        </div>
      ) : (
        <section className='mv-bj' {...s}>
          <header className='mv-bj-ding' {...s}>
            <Button
              variant='ghost'
              onClick={() => props.field('mvStarted', false)}
            >
              {t(independentKey('ind.music.home'))}
            </Button>
            <Input
              className='mv-bj-biaoti'
              aria-label={t('ind.workTitle')}
              value={String(f.title ?? track?.name ?? '')}
              maxLength={50}
              onChange={(event) => props.field('title', event.target.value)}
              {...s}
            />
            <Button variant='outline' onClick={() => setSetup(true)}>
              {t(independentKey('ind.music.workSettings'))}
            </Button>
          </header>
          <div className='mv-bj-ti independent-music-editor' {...s}>
            <div className='mv-bj-zhu gs-gundong' {...s}>
              <section className='mv-sj' {...scope(props.id, 'ShengJingKa')}>
                <h3>{t('ind.tab.visualBible')}</h3>
                {(['visualBible', 'palette', 'story'] as const).map((key) => (
                  <label className='independent-field' key={key}>
                    <span>{t(independentKey(`ind.music.${key}`))}</span>
                    <Textarea
                      value={String(f[`mv.${key}`] ?? '')}
                      onChange={(event) =>
                        props.field(`mv.${key}`, event.target.value)
                      }
                    />
                  </label>
                ))}
              </section>
              <section className='mv-sz' {...scope(props.id, 'ShiJianZhou')}>
                {track && (
                  <audio
                    ref={audio}
                    controls
                    src={track.url}
                    preload='metadata'
                    onTimeUpdate={(event) =>
                      setPlayhead(event.currentTarget.currentTime)
                    }
                  />
                )}
                <div className='mv-sz-gui' {...scope(props.id, 'ShiJianZhou')}>
                  <div className='mv-sz-kuai-lie'>
                    {shots.map((node, index) => (
                      <Button
                        className={`mv-sz-kuai ${f.selectedMusicShot === node.id ? 'is-xuan' : ''}`}
                        key={node.id}
                        style={{
                          flexGrow: Math.max(
                            0.1,
                            Number(node.params?.end) -
                              Number(node.params?.start)
                          ),
                        }}
                        onClick={() => {
                          props.field('selectedMusicShot', node.id)
                          seek(Number(node.params?.start))
                        }}
                        {...scope(props.id, 'ShiJianZhou')}
                      >
                        {n(index + 1)}
                      </Button>
                    ))}
                  </div>
                  <input
                    type='range'
                    min={0}
                    max={duration}
                    step={0.1}
                    value={Math.min(duration, playhead)}
                    aria-label={t('ind.tab.timeline')}
                    onChange={(event) => seek(event.target.valueAsNumber)}
                  />
                </div>
              </section>
              <div className='mv-bj-jinglie' {...s}>
                {shots.map((node, index) => {
                  const c = scope(props.id, 'JingTouKa'),
                    image = outputUrl(node.id, 'image'),
                    video = outputUrl(node.id, 'video'),
                    valid = validMusicShot(
                      node.params?.start,
                      node.params?.end,
                      duration
                    )
                  return (
                    <article
                      className={`mv-jt ${f.selectedMusicShot === node.id ? 'is-xuan' : ''}`}
                      key={node.id}
                      {...c}
                    >
                      <div className='mv-jt-zuo' {...c}>
                        <span className='mv-jt-hao' {...c}>
                          {n(index + 1)}
                        </span>
                        <div className='mv-jt-shijian' {...c}>
                          {(['start', 'end'] as const).map((key) => (
                            <label key={key}>
                              <span>{t(independentKey(`ind.${key}`))}</span>
                              <Input
                                className='mv-jt-shi-shuru'
                                type='number'
                                min={0}
                                max={duration}
                                step={0.1}
                                value={node.params?.[key] ?? '0'}
                                onChange={(event) => {
                                  if (
                                    Number.isFinite(event.target.valueAsNumber)
                                  ) {
                                    parameter(
                                      node,
                                      key,
                                      String(event.target.valueAsNumber)
                                    )
                                  }
                                }}
                                {...c}
                              />
                            </label>
                          ))}
                        </div>
                        <Button
                          variant='ghost'
                          onClick={() =>
                            props.patch({
                              nodes: props.state.nodes.filter(
                                (item) => item.id !== node.id
                              ),
                              outputs: props.state.outputs.filter(
                                (output) => output.nodeId !== node.id
                              ),
                            })
                          }
                        >
                          {t('ind.delete')}
                        </Button>
                      </div>
                      <div className='mv-jt-zhong' {...c}>
                        <Textarea
                          className='gs-shuru mv-jt-geci'
                          aria-label={t('ind.lyrics')}
                          value={node.text}
                          maxLength={300}
                          onChange={(event) =>
                            update(node.id, { text: event.target.value })
                          }
                          {...c}
                        />
                        <Textarea
                          className='gs-shuru gs-gundong mv-jt-miaoshu'
                          aria-label={t('ind.visualPrompt')}
                          value={node.params?.visual ?? ''}
                          onChange={(event) =>
                            parameter(node, 'visual', event.target.value)
                          }
                          {...c}
                        />
                        {!valid && <p role='alert'>{t('ind.rangeInvalid')}</p>}
                      </div>
                      <div className='mv-jt-you' {...c}>
                        <section className='mv-jt-xiang' {...c}>
                          <h3>{t('ind.firstFrame')}</h3>
                          {image ? (
                            <img src={image} alt={node.text} />
                          ) : (
                            <div className='mv-jt-tu-kong' {...c}>
                              {t('ind.waiting')}
                            </div>
                          )}
                          <Button
                            disabled={!valid}
                            onClick={() => request('image', node)}
                          >
                            {t('ind.generate')}
                          </Button>
                        </section>
                        <section className='mv-jt-xiang' {...c}>
                          <h3>{t('ind.tab.video')}</h3>
                          {video ? (
                            <video src={video} controls preload='metadata' />
                          ) : (
                            <p>{t('ind.waiting')}</p>
                          )}
                          <Button
                            disabled={!valid || !image}
                            onClick={() => request('video', node)}
                          >
                            {t('ind.generate')}
                          </Button>
                        </section>
                      </div>
                    </article>
                  )
                })}
              </div>
              <section
                className='mv-cp'
                {...scope(props.id, 'ChengPianMianBan')}
              >
                <header className='mv-cp-tou'>
                  <h3>{t('ind.composeVideo')}</h3>
                  <Button
                    disabled={
                      !shots.length ||
                      shots.some(
                        (node) =>
                          !validMusicShot(
                            node.params?.start,
                            node.params?.end,
                            duration
                          ) || !outputUrl(node.id, 'video')
                      )
                    }
                    onClick={() => request('video')}
                  >
                    {t('ind.composeVideo')}
                  </Button>
                </header>
                {props.state.outputs
                  .filter(
                    (output) =>
                      output.kind === 'video' && !output.nodeId && output.url
                  )
                  .map((output) => (
                    <video
                      key={output.id}
                      src={output.url}
                      controls
                      preload='metadata'
                    />
                  ))}
                <p>{t('ind.localSample')}</p>
              </section>
            </div>
            <aside className='mv-bj-ce gs-gundong' {...s}>
              <section className='mv-bj-moxing' {...s}>
                <h3>{t('ind.model.chat')}</h3>
                {(['chat', 'image', 'video'] as const).map((category) => (
                  <label className='independent-field' key={category}>
                    <span>{t(independentKey(`ind.model.${category}`))}</span>
                    <select
                      value={String(
                        f[`model.${category}`] ??
                          MODELS.find((model) => model.category === category)
                            ?.id ??
                          ''
                      )}
                      onChange={(event) =>
                        props.field(`model.${category}`, event.target.value)
                      }
                    >
                      {MODELS.filter(
                        (model) => model.category === category
                      ).map((model) => (
                        <option key={model.id} value={model.id}>
                          {model.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </section>
              <section className='mv-bj-buchong' {...s}>
                <h3>{t('ind.instruction')}</h3>
                <Textarea
                  value={String(f.prompt ?? '')}
                  maxLength={3000}
                  onChange={(event) =>
                    props.field('prompt', event.target.value)
                  }
                />
                <p>{t(independentKey('ind.music.draftBoundary'))}</p>
                <Button
                  disabled={!track || !String(f.lyrics ?? '').trim()}
                  onClick={createDraft}
                >
                  {t(independentKey('ind.music.rebuildShots'))}
                </Button>
              </section>
            </aside>
          </div>
        </section>
      )}
      <Dialog
        open={setup}
        onOpenChange={setSetup}
        title={t(independentKey('ind.music.newWork'))}
        footer={
          <>
            <Button variant='outline' onClick={() => setSetup(false)}>
              {t('ind.cancel')}
            </Button>
            <Button
              disabled={!track || !duration || !String(f.lyrics ?? '').trim()}
              onClick={createDraft}
            >
              {t(independentKey('ind.music.create'))}
            </Button>
          </>
        }
      >
        <div className='mv-xj' {...modal}>
          <section className='mv-xj-zu' {...modal}>
            <div className='mv-xj-qiehuan' role='tablist' {...modal}>
              <Button
                role='tab'
                aria-selected={f.musicSource !== 'library'}
                onClick={() => props.field('musicSource', 'upload')}
              >
                {t('ind.upload')}
              </Button>
              <Button
                role='tab'
                aria-selected={f.musicSource === 'library'}
                onClick={() => props.field('musicSource', 'library')}
              >
                {t(independentKey('ind.music.myMusic'))}
              </Button>
            </div>
            {track ? (
              <div className='mv-xj-geka' {...modal}>
                <div className='mv-xj-geka-wen' {...modal}>
                  <strong>{track.name}</strong>
                  <audio controls src={track.url} preload='metadata' />
                </div>
                <Button
                  variant='ghost'
                  onClick={() =>
                    props.patch({
                      materials: props.state.materials.filter(
                        (material) => material.id !== track.id
                      ),
                    })
                  }
                >
                  {t('ind.remove')}
                </Button>
              </div>
            ) : (
              <Button
                className='mv-xj-tuofang'
                onClick={
                  f.musicSource === 'library'
                    ? props.onOpenAssets
                    : props.onOpenUpload
                }
                {...modal}
              >
                <span className='mv-xj-tuofang-tu' {...modal}>
                  <svg
                    viewBox='0 0 24 24'
                    width='32'
                    height='32'
                    aria-hidden='true'
                  >
                    <path
                      d='M12 17V3M7 8l5-5 5 5M4 16v5h16v-5'
                      fill='none'
                      stroke='currentColor'
                      strokeWidth='1.5'
                    />
                  </svg>
                </span>
                {t('ind.upload')}
              </Button>
            )}
            <p>{t('ind.audioLimits')}</p>
          </section>
          <section className='mv-xj-zu' {...modal}>
            <div className='mv-xj-biaoqian' {...modal}>
              <span>{t('ind.lyrics')}</span>
              <Button
                variant='ghost'
                onClick={() => lyricsInput.current?.click()}
              >
                {t(independentKey('ind.music.importLyrics'))}
              </Button>
              <span className='mv-xj-jishu'>
                {n([...String(f.lyrics ?? '')].length)} / {n(6000)}
              </span>
            </div>
            <input
              ref={lyricsInput}
              hidden
              type='file'
              accept='.lrc,.txt,text/plain'
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void importLyrics(file)
              }}
            />
            <Textarea
              className='gs-shuru gs-gundong mv-xj-geci'
              aria-label={t('ind.lyrics')}
              value={String(f.lyrics ?? '')}
              onChange={(event) =>
                props.field(
                  'lyrics',
                  [...event.target.value].slice(0, 6000).join('')
                )
              }
              {...modal}
            />
            {importError && <p role='alert'>{importError}</p>}
          </section>
          <div className='mv-xj-liang' {...modal}>
            <label className='independent-field'>
              <span>{t('ind.ratio')}</span>
              <select
                value={String(f.ratio)}
                onChange={(event) => props.field('ratio', event.target.value)}
              >
                {['16:9', '9:16', '1:1'].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className='independent-choices'>
              <legend>{t('ind.rhythm')}</legend>
              {(['slow', 'medium', 'fast'] as const).map((value) => (
                <Button
                  key={value}
                  aria-pressed={f.rhythm === value}
                  onClick={() => props.field('rhythm', value)}
                >
                  {t(independentKey(`ind.rhythm.${value}`))}
                </Button>
              ))}
            </fieldset>
          </div>
          <section className='mv-xj-zu'>
            <h3>{t(independentKey('ind.music.singer'))}</h3>
            <p>{t(independentKey('ind.music.singerBoundary'))}</p>
            <Input
              value={String(f.musicSinger ?? '')}
              onChange={(event) =>
                props.field('musicSinger', event.target.value)
              }
              aria-label={t(independentKey('ind.music.singer'))}
            />
          </section>
          <label className='mv-xj-zu independent-field'>
            <span>{t('ind.style')}</span>
            <Input
              value={String(f.musicStyle ?? '')}
              maxLength={500}
              onChange={(event) =>
                props.field('musicStyle', event.target.value)
              }
            />
          </label>
        </div>
      </Dialog>
      <Dialog
        open={tutorial}
        onOpenChange={setTutorial}
        title={t(independentKey('ind.music.tutorial'))}
      >
        <p>{t(independentKey('ind.music.draftBoundary'))}</p>
        <p>{t('ind.localSample')}</p>
      </Dialog>
      <Dialog
        open={Boolean(preview)}
        onOpenChange={(open) => {
          if (!open) setPreview(null)
        }}
        title={t(independentKey('ind.music.preview'))}
        footer={
          <Button
            onClick={() => {
              if (preview) openWork(preview)
            }}
          >
            {t(independentKey('ind.music.open'))}
          </Button>
        }
      >
        {preview && (
          <video
            className='independent-music-preview'
            controls
            src={workMedia(preview, 'video')}
            preload='metadata'
          />
        )}
        <p>{t('ind.localSample')}</p>
      </Dialog>
      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
        title={t('ind.delete')}
        footer={
          <>
            <Button variant='outline' onClick={() => setDeleting(null)}>
              {t('ind.cancel')}
            </Button>
            <Button onClick={deleteWork}>{t('ind.delete')}</Button>
          </>
        }
      >
        <p>{t(independentKey('ind.music.deleteWork'))}</p>
        <strong>
          {String(deleting?.independent?.form.title || deleting?.input || '')}
        </strong>
      </Dialog>
    </div>
  )
}
