import {
  Check,
  Image,
  Mic,
  Plus,
  Video,
  Sparkles,
  Play,
  Pencil,
  X,
  UserRound,
  ShieldCheck,
} from 'lucide-react'
import { useRef, useState, type CSSProperties } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'

import { MODELS } from '../../data/catalog'
import { getDemoChannels } from '../../data/channels'
import { useT } from '../common'
import { Dialog } from '../dialog'
import { avatarProductIds, avatarScriptSegments } from './avatar-helpers'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

import '../../source-avatar-original.css'
import '../../source-avatar-workspace.css'

export interface AvatarWorkspaceProps extends IndependentFamilyProps {
  onOpenUpload: () => void
  onOpenAssets: () => void
  isUploading?: boolean
}
const sy = { 'data-v-34a96efe': '' },
  hero = { 'data-v-b906d6a3': '' },
  card = { 'data-v-f2fcb5ce': '' }
const bd = { 'data-v-764d0d68': '' },
  grid = { 'data-v-eb98af2d': '' },
  portrait = { 'data-v-86aecf50': '' },
  work = { 'data-v-34a8ee8d': '' }
const sampleUrl = '/llm-demo/fixtures/portrait.jpg'
const artwork = '/llm-demo/source/avatar/'
const example = { 'data-v-871f3174': '' }
const tutorial = { 'data-v-346bc021': '' }
// Public tutorial data copied from ShuZiRen-CfHpXhAL.js G; never a user's avatar record.
const tutorialData = [
  {
    text: '早上想喝杯新鲜果汁，但传统榨汁机笨重又难洗？上班族的健康早餐其实有更简单的解法。',
    outfit: '身穿简约通勤职业装，站在明亮现代风格的办公室茶水间',
    action: '微笑着直视镜头，语气亲切提出痛点',
    seconds: 7.5,
  },
  {
    text: '就是这个便携榨汁杯，水果放进去双击启动，三十秒就能喝到细腻果汁。通用USB充电，充满电能榨好几杯。',
    outfit: '手里拿着一款小巧高颜值的便携榨汁杯',
    action: '单手拿起榨汁杯向镜头正面展示，配合另一只手轻点机身示意操作',
    seconds: 9.5,
  },
  {
    text: '喝完加水一键自动冲洗，盖上盖子直接塞进包里带走。想随时随地补充维生素，赶紧点击下方链接带走它！',
    outfit: '把榨汁杯装进随身托特包中展示便携性',
    action: '做出拧盖并指向屏幕左下方的引导手势，笑容自信热情',
    seconds: 9.1,
  },
]
const heroCards = [
  { depth: 22, rotate: -9, delay: 0, period: 7 },
  { depth: 30, rotate: 7, delay: 1.4, period: 8 },
  { depth: 40, rotate: -4, delay: 0.7, period: 6.5 },
]
const heroObjects = [
  {
    name: 'fudong_xingxing',
    style: { '--shen': '40px', top: '7%', right: '56%', width: '2.5rem' },
    float: { '--gs-piao-y': '-10px', animationDelay: '.4s' },
  },
  {
    name: 'fudong_yinfu',
    style: { '--shen': '52px', bottom: '9%', right: '46%', width: '2.9rem' },
    float: { '--gs-piao-y': '-14px', animationDelay: '1.3s' },
  },
  {
    name: 'fudong_guangchen',
    style: {
      '--shen': '28px',
      bottom: '-7%',
      right: '24%',
      width: '8.5rem',
      opacity: 0.75,
    },
    float: { '--gs-piao-y': '-6px', animationDelay: '.8s' },
  },
]
const sampleId = 'avatar-local-sample'
const workTypes = [
  ['speech', 'kouBo'],
  ['commerce', 'daiHuo'],
  ['creative', 'chuangYi'],
] as const
const ratios = [
  ['9:16', 'shuPing'],
  ['16:9', 'hengPing'],
  ['1:1', 'fangPing'],
] as const

export function AvatarWorkspace(props: AvatarWorkspaceProps) {
  const { t } = useT()
  const f = props.state.form
  const [modal, setModal] = useState<'avatar' | 'work' | 'tutorial' | ''>('')
  const [library, setLibrary] = useState(false)
  const [newPortrait, setNewPortrait] = useState(false)
  const [voice, setVoice] = useState(false)
  const [detail, setDetail] = useState(false)
  const [filter, setFilter] = useState('')
  const [candidate, setCandidate] = useState('')
  const [step, setStep] = useState(1)
  const [portraitName, setPortraitName] = useState('')
  const heroRef = useRef<HTMLElement>(null)
  const tutorialVideo = useRef<HTMLVideoElement>(null)
  const portraitMaterial = props.materials.find(
    (item) =>
      item.id === f.avatarPortraitId || item.assetId === f.avatarPortraitId
  )
  const selectedUrl =
    f.avatarSelected === sampleId ? sampleUrl : portraitMaterial?.url
  const productIds = avatarProductIds(f.avatarProductIds)
  const products = props.materials.filter(
    (item) =>
      productIds.includes(item.id) ||
      (!!item.assetId && productIds.includes(item.assetId))
  )
  const segments = props.state.nodes.filter(
    (node) => node.stage === 'avatar-script'
  )
  const isVirtual = f.avatarType !== 'real'
  const canSave =
    !!String(f.avatarName ?? '').trim() &&
    !!selectedUrl &&
    !!f.voice &&
    !!f.consent &&
    (!isVirtual || !!f.avatarDeclaration)
  const stored = !!f.avatarSaved
  const prompt = String(f.prompt ?? '')
  const scriptManual = f.scriptMode === 'manual'
  const channels = getDemoChannels(String(f.avatarChatModel ?? 'chat-001'))
  const typeKey = workTypes.find((item) => item[0] === f.type)?.[1] ?? 'kouBo'
  const upload = (role: 'portrait' | 'product', assets = false) => {
    props.field('avatar', role)
    if (assets) props.onOpenAssets()
    else props.onOpenUpload()
  }
  const choose = () => {
    if (!candidate) return
    const type = candidate === sampleId ? 'virtual' : 'real'
    props.patch({
      form: {
        ...f,
        avatarSelected: candidate,
        avatarType: type,
        avatarPortraitId:
          candidate === sampleId ? String(f.avatarPortraitId ?? '') : candidate,
        avatarDeclaration: type === 'virtual' && !!f.avatarDeclaration,
      },
    })
    setLibrary(false)
  }
  const saveAvatar = () => {
    if (canSave && isVirtual && !props.isUploading) {
      props.field('avatarSaved', true)
      setModal('')
    }
  }
  const openWork = () => {
    if (props.isUploading) return
    setStep(1)
    setModal('work')
  }
  const splitScript = () => {
    if (!prompt.trim() || props.isUploading) return
    const next = avatarScriptSegments(prompt)
    props.patch({
      nodes: [
        ...props.state.nodes.filter((node) => node.stage !== 'avatar-script'),
        ...next,
      ],
      form: { ...f, title: [...(next[0]?.text ?? '')].slice(0, 20).join('') },
    })
    setStep(2)
  }
  const updateSegment = (id: string, text: string, outfit?: string) =>
    props.patch({
      nodes: props.state.nodes.map((node) =>
        node.id === id
          ? {
              ...node,
              text,
              params: {
                ...node.params,
                avatarOutfit: outfit ?? node.params?.avatarOutfit ?? '',
              },
            }
          : node
      ),
    })
  const createWork = () => {
    if (
      !canSave ||
      props.isUploading ||
      !segments.some((node) => node.text.trim())
    ) {
      return
    }
    setModal('')
    props.onRequestGenerate('video')
  }
  const close = (
    <Button
      variant='ghost'
      className='gs-anniu gs-anniu--wei'
      onClick={() => setModal('')}
    >
      {t('avatar.cancel')}
    </Button>
  )
  const items = [
    { id: sampleId, url: sampleUrl, type: 'virtual', name: t('avatar.sample') },
    ...props.materials
      .filter(
        (item) =>
          item.kind === 'image' &&
          !productIds.includes(item.id) &&
          !productIds.includes(item.assetId ?? '')
      )
      .map((item) => ({
        id: item.assetId ?? item.id,
        url: item.url,
        type: 'real',
        name: item.name,
      })),
  ]
  const visibleItems = items.filter((item) => !filter || item.type === filter)
  return (
    <div className='gs-yemian szr-zhuke source-avatar' data-v-8e898280=''>
      <div className='szr-sy gs-gundong' {...sy}>
        <section
          ref={heroRef}
          className='szr-hero is-jinru'
          {...hero}
          onMouseMove={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            if (!bounds.width || !bounds.height) return
            event.currentTarget.style.setProperty(
              '--px',
              (((event.clientX - bounds.left) / bounds.width) * 2 - 1).toFixed(
                3
              )
            )
            event.currentTarget.style.setProperty(
              '--py',
              (((event.clientY - bounds.top) / bounds.height) * 2 - 1).toFixed(
                3
              )
            )
          }}
          onMouseLeave={() => {
            heroRef.current?.style.setProperty('--px', '0')
            heroRef.current?.style.setProperty('--py', '0')
          }}
        >
          <div
            className='szr-hero-ceng szr-hero-bj'
            style={{ '--shen': '8px' } as CSSProperties}
            {...hero}
          >
            <img
              src={`${artwork}hero_bg.webp`}
              alt=''
              draggable={false}
              {...hero}
            />
          </div>
          <div className='szr-hero-guang' aria-hidden='true' {...hero}>
            <span className='szr-hero-guang-jin' {...hero} />
            <span className='szr-hero-guang-zi' {...hero} />
          </div>
          <div className='szr-hero-zhezhao' aria-hidden='true' {...hero} />
          <div
            className='szr-hero-ceng szr-hero-kalie'
            aria-hidden='true'
            {...hero}
          >
            {heroCards.map((item, index) => (
              <div
                key={item.depth}
                className={`szr-hero-ka szr-hero-ka--${index + 1}`}
                style={
                  {
                    '--shen': `${item.depth}px`,
                    '--xuan': `${item.rotate}deg`,
                  } as CSSProperties
                }
                {...hero}
              >
                <img
                  src={`${artwork}ka_${index + 1}.webp`}
                  alt=''
                  draggable={false}
                  style={{
                    animationDelay: `${item.delay}s`,
                    animationDuration: `${item.period}s`,
                  }}
                  {...hero}
                />
              </div>
            ))}
          </div>
          <div
            className='szr-hero-ceng szr-hero-renceng'
            style={{ '--shen': '16px' } as CSSProperties}
            aria-hidden='true'
            {...hero}
          >
            <div className='szr-hero-shengbo' {...hero}>
              {[0, 1, 2].map((index) => (
                <span
                  key={index}
                  style={{ animationDelay: `${index * 1.1}s` }}
                  {...hero}
                />
              ))}
            </div>
            <img
              className='szr-hero-ren'
              src={`${artwork}hero_ren.webp`}
              alt=''
              draggable={false}
              {...hero}
            />
          </div>
          <div
            className='szr-hero-ceng szr-hero-qianjing'
            aria-hidden='true'
            {...hero}
          >
            {heroObjects.map((item) => (
              <div
                key={item.name}
                className='szr-hero-wujian'
                style={item.style as CSSProperties}
                {...hero}
              >
                <img
                  src={`${artwork}${item.name}.webp`}
                  alt=''
                  draggable={false}
                  style={item.float as CSSProperties}
                  {...hero}
                />
              </div>
            ))}
          </div>
          <div className='szr-hero-wen' {...hero}>
            <span className='szr-hero-biaoqian' {...hero}>
              <Sparkles size={12} />
              {t('agent.shuZiRen.shouYe.biaoQian')}
            </span>
            <h1 {...hero}>{t('agent.shuZiRen.shouYe.biaoTi')}</h1>
            <p {...hero}>{t('agent.shuZiRen.shouYe.fuBiaoTi')}</p>
            <div className='szr-hero-caozuo' {...hero}>
              <Button
                className='gs-anniu gs-anniu--zhu szr-hero-zhuanniu'
                {...hero}
                onClick={() => setModal('avatar')}
              >
                <Plus size={15} />
                {t('agent.shuZiRen.shouYe.xinJianShuZiRen')}
              </Button>
              <Button
                variant='ghost'
                className='gs-anniu szr-hero-cianniu'
                {...hero}
                onClick={() => setModal('tutorial')}
              >
                <Play size={15} />
                {t('agent.shuZiRen.shouYe.kanJiaoCheng')}
              </Button>
            </div>
            <ol className='szr-hero-liucheng' {...hero}>
              {(
                ['jianRen', 'xieJiaoBen', 'shengCheng', 'chengPian'] as const
              ).map((key, index) => (
                <li key={key} {...hero}>
                  <span {...hero}>{index + 1}</span>
                  {t(`agent.shuZiRen.shouYe.liuCheng.${key}`)}
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section className='szr-al' {...example}>
          <button
            type='button'
            className='szr-al-bofang'
            aria-label={t('agent.shuZiRen.anLi.kanJiaoCheng')}
            onClick={() => setModal('tutorial')}
            {...example}
          >
            <video
              src={`${artwork}chengpian.mp4`}
              poster={`${artwork}poster.webp`}
              muted
              loop
              playsInline
              preload='none'
              aria-hidden='true'
              {...example}
            />
            <span className='szr-al-bofang-an' {...example}>
              <Play size={16} />
            </span>
          </button>
          <div className='szr-al-wen' {...example}>
            <span className='szr-al-biaoqian' {...example}>
              <Sparkles size={12} />
              {t('agent.shuZiRen.anLi.biaoQian')}
            </span>
            <h2 {...example}>{t('agent.shuZiRen.anLi.biaoTi')}</h2>
            <p {...example}>
              {t('agent.shuZiRen.anLi.shuoMing', { n: 3, miao: 26 })}
            </p>
            <div className='szr-al-zhen' {...example}>
              {[1, 2, 3].map((index) => (
                <img
                  key={index}
                  src={`${artwork}sz${index}.webp`}
                  alt=''
                  loading='lazy'
                  {...example}
                />
              ))}
            </div>
            <ol className='szr-al-bu' {...example}>
              {(
                [
                  'jianRen',
                  'xieJiaoBen',
                  'huanZhuang',
                  'duiKouXing',
                  'chengPian',
                ] as const
              ).map((key) => (
                <li key={key} {...example}>
                  {t(`agent.shuZiRen.anLi.bu.${key}`)}
                </li>
              ))}
            </ol>
            <Button
              variant='ghost'
              className='gs-anniu gs-anniu--ci szr-al-anniu'
              onClick={() => setModal('tutorial')}
              {...example}
            >
              <Play size={14} />
              {t('agent.shuZiRen.anLi.kanJiaoCheng')}
            </Button>
          </div>
        </section>
        <p className='source-avatar-note' role='note'>
          {t('avatar.local')}
        </p>
        <section className='szr-sy-qu' {...sy}>
          <h2 {...sy}>{t('agent.shuZiRen.shouYe.woDeShuZiRen')}</h2>
          {stored ? (
            <div className='szr-sy-wangge' {...sy}>
              <article className='szr-rk' {...card}>
                <div className='szr-rk-tu' {...card}>
                  <Button
                    variant='ghost'
                    className='source-avatar-card-preview'
                    aria-label={t('avatar.preview')}
                    onClick={() => setDetail(true)}
                  >
                    <img
                      src={selectedUrl}
                      alt={String(f.avatarName)}
                      {...card}
                    />
                  </Button>
                  <span className='szr-rk-jiaobiao' {...card}>
                    {t(
                      isVirtual
                        ? 'agent.shuZiRen.shouYe.xuNi'
                        : 'agent.shuZiRen.shouYe.zhenRen'
                    )}
                  </span>
                </div>
                <div className='szr-rk-xinxi' {...card}>
                  <strong
                    className='szr-rk-ming'
                    title={String(f.avatarName)}
                    {...card}
                  >
                    {String(f.avatarName)}
                  </strong>
                  <span className='szr-rk-yinse' {...card}>
                    <Mic size={10} />
                    {t('avatar.voice')}
                  </span>
                </div>
                <div className='szr-rk-caozuo' {...card}>
                  <Button
                    className='gs-anniu gs-anniu--zhu gs-anniu--xiao szr-rk-zhu'
                    {...card}
                    onClick={openWork}
                    disabled={props.isUploading}
                  >
                    <Video size={13} />
                    {t('agent.shuZiRen.shouYe.zuoShiPin')}
                  </Button>
                  <Button
                    variant='ghost'
                    className='gs-anniu gs-anniu--wei gs-anniu--xiao'
                    {...card}
                    aria-label={t('agent.shuZiRen.shouYe.bianJi')}
                    onClick={() => setModal('avatar')}
                  >
                    <Pencil size={13} />
                  </Button>
                </div>
              </article>
            </div>
          ) : (
            <div className='szr-sy-kong' {...sy}>
              <img
                className='szr-sy-kong-tu'
                src={`${artwork}kong_shuziren.webp`}
                alt=''
                {...sy}
              />
              <p {...sy}>{t('agent.shuZiRen.shouYe.kongShuZiRen')}</p>
              <Button
                variant='ghost'
                className='gs-anniu gs-anniu--ci'
                {...sy}
                onClick={() => setModal('avatar')}
              >
                <Plus size={14} />
                {t('agent.shuZiRen.shouYe.xinJianShuZiRen')}
              </Button>
            </div>
          )}
        </section>
        <section className='szr-sy-qu' {...sy}>
          <h2 {...sy}>{t('agent.shuZiRen.shouYe.woDeZuoPin')}</h2>
          {props.state.outputs.some((output) => output.kind === 'video') ? (
            <div className='szr-sy-zplie' {...sy}>
              {props.state.outputs
                .filter((output) => output.kind === 'video' && output.url)
                .map((output) => (
                  <article
                    className='szr-zk'
                    data-v-c1d4494c=''
                    key={output.id}
                  >
                    <video
                      controls
                      src={output.url}
                      aria-label={String(
                        f.title || t('agent.shuZiRen.shouYe.woDeZuoPin')
                      )}
                    />
                    <div className='szr-zk-xinxi' data-v-c1d4494c=''>
                      <strong>{String(f.title)}</strong>
                      <p>{t('avatar.localWorks')}</p>
                    </div>
                  </article>
                ))}
            </div>
          ) : (
            <div className='szr-sy-kong szr-sy-kong--xiao' {...sy}>
              <img
                className='szr-sy-kong-tu szr-sy-kong-tu--xiao'
                src={`${artwork}fudong_changjiban.webp`}
                alt=''
                {...sy}
              />
              <p {...sy}>{t('agent.shuZiRen.shouYe.kongZuoPin')}</p>
            </div>
          )}
        </section>
      </div>
      <Dialog
        open={modal === 'avatar'}
        onOpenChange={(open) => {
          if (!open) setModal('')
        }}
        title={t(
          stored
            ? 'agent.shuZiRen.shuZiRen.biaoTiBianJi'
            : 'agent.shuZiRen.shuZiRen.biaoTiXinJian'
        )}
        description={t('agent.shuZiRen.shuZiRen.fuBiaoTi')}
        contentClassName='source-avatar-dialog'
        footer={
          <>
            {close}
            <Button
              className='gs-anniu gs-anniu--zhu'
              disabled={!canSave || !isVirtual || props.isUploading}
              onClick={saveAvatar}
            >
              {t('agent.shuZiRen.shuZiRen.baoCun')}
            </Button>
          </>
        }
      >
        <div className='szr-bd' {...bd}>
          <label className='szr-bd-hang' {...bd}>
            <span className='szr-bd-biaoqian' {...bd}>
              {t('agent.shuZiRen.shuZiRen.mingCheng')}
            </span>
            <Input
              className='gs-shuru'
              {...bd}
              maxLength={30}
              value={String(f.avatarName ?? '')}
              placeholder={t('agent.shuZiRen.shuZiRen.mingChengZhanWei')}
              onChange={(event) =>
                props.field('avatarName', event.target.value)
              }
            />
          </label>
          <div className='szr-bd-liang' {...bd}>
            <section className='szr-bd-ka' {...bd}>
              <header className='szr-bd-ka-tou' {...bd}>
                <UserRound size={15} />
                <span {...bd}>{t('agent.shuZiRen.shuZiRen.xingXiang')}</span>
              </header>
              <Button
                variant='ghost'
                className='szr-bd-xingxiang'
                {...bd}
                aria-label={t('agent.shuZiRen.shuZiRen.xuanXingXiang')}
                onClick={() => {
                  setCandidate(String(f.avatarSelected ?? ''))
                  setLibrary(true)
                }}
              >
                {selectedUrl ? (
                  <img src={selectedUrl} alt='' {...bd} />
                ) : (
                  <span className='szr-bd-kong' {...bd}>
                    <Image size={22} />
                    {t('agent.shuZiRen.shuZiRen.xuanXingXiang')}
                  </span>
                )}
              </Button>
              <p className='szr-bd-tishi' {...bd}>
                {t('agent.shuZiRen.shuZiRen.xingXiangTiShi')}
              </p>
              {isVirtual ? (
                <label className='szr-bd-gouxuan' {...bd}>
                  <Input
                    type='checkbox'
                    checked={!!f.avatarDeclaration}
                    onChange={(event) =>
                      props.field('avatarDeclaration', event.target.checked)
                    }
                  />
                  <span {...bd}>
                    {t('agent.shuZiRen.shuZiRen.xuNiShengMing')}
                  </span>
                </label>
              ) : (
                <p className='szr-bd-tishi' {...bd}>
                  {t('avatar.notAvailable')}
                </p>
              )}
            </section>
            <section className='szr-bd-ka' {...bd}>
              <header className='szr-bd-ka-tou' {...bd}>
                <Mic size={15} />
                <span {...bd}>{t('agent.shuZiRen.shuZiRen.shengYin')}</span>
              </header>
              <Button
                variant='ghost'
                className='szr-bd-yinse'
                {...bd}
                onClick={() => setVoice(true)}
              >
                <span className='szr-bd-kong' {...bd}>
                  <Mic size={20} />
                  {t(
                    f.voice
                      ? 'avatar.voice'
                      : 'agent.shuZiRen.shuZiRen.xuanShengYin'
                  )}
                </span>
              </Button>
              <p className='szr-bd-tishi' {...bd}>
                {t('agent.shuZiRen.shuZiRen.shengYinTiShi')}
              </p>
              <div className='szr-bd-yusu' {...bd}>
                <span {...bd}>{t('agent.shuZiRen.shuZiRen.yuSu')}</span>
                <Input
                  type='range'
                  min={0.5}
                  max={2}
                  step={0.05}
                  aria-label={t('agent.shuZiRen.shuZiRen.yuSu')}
                  value={Number(f.speed ?? 1)}
                  onChange={(event) =>
                    props.field('speed', Number(event.target.value))
                  }
                />
                <output>{Number(f.speed ?? 1).toFixed(2)}x</output>
              </div>
            </section>
          </div>
          <label className='szr-bd-gouxuan szr-bd-shouquan' {...bd}>
            <Input
              type='checkbox'
              checked={!!f.consent}
              onChange={(event) => props.field('consent', event.target.checked)}
            />
            <span {...bd}>
              {t('agent.shuZiRen.shuZiRen.shouQuanShengMing')}
            </span>
          </label>
          <p role='note'>{t('avatar.local')}</p>
        </div>
      </Dialog>
      <Dialog
        open={library}
        onOpenChange={setLibrary}
        title={t('agent.shuZiRen.shuZiRen.xuanXingXiang')}
        description={t('avatar.local')}
        contentClassName='source-avatar-dialog source-avatar-dialog-wide'
        footer={
          <>
            <Button
              variant='ghost'
              className='gs-anniu gs-anniu--wei'
              onClick={() => setLibrary(false)}
            >
              {t('avatar.cancel')}
            </Button>
            <Button
              className='gs-anniu gs-anniu--zhu'
              disabled={!candidate}
              onClick={choose}
            >
              {t('avatar.confirm')}
            </Button>
          </>
        }
      >
        <div className='szr-xk' {...grid}>
          <div className='szr-xk-ding' {...grid}>
            <div
              className='szr-xk-yeqian'
              role='group'
              aria-label={t('agent.shuZiRen.shuZiRen.xingXiang')}
              {...grid}
            >
              {(
                [
                  ['', 'all'],
                  ['real', 'real'],
                  ['virtual', 'virtual'],
                ] as const
              ).map(([value, key]) => (
                <Button
                  key={key}
                  variant='ghost'
                  className={`szr-xk-yeqian-xiang ${filter === value ? 'is-xuan' : ''}`}
                  {...grid}
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value ?? '')}
                >
                  {t(`video.seedance2XingXiang.${key}`)}
                </Button>
              ))}
            </div>
            <Button
              className='gs-anniu gs-anniu--ci gs-anniu--xiao'
              {...grid}
              onClick={() => setNewPortrait(true)}
            >
              <Plus size={14} />
              {t('video.seedance2XingXiang.add')}
            </Button>
          </div>
          {visibleItems.length ? (
            <div className='szr-xk-wangge' {...grid}>
              {visibleItems.map((item) => (
                <Button
                  key={item.id}
                  variant='ghost'
                  className={`szr-xk-ka ${candidate === item.id ? 'is-xuan' : ''}`}
                  {...grid}
                  aria-label={item.name}
                  aria-pressed={candidate === item.id}
                  onClick={() => setCandidate(item.id)}
                >
                  <div className='szr-xk-tu' {...grid}>
                    <img src={item.url} alt='' loading='lazy' {...grid} />
                    <span className='szr-xk-leixing' {...grid}>
                      {t(
                        item.type === 'virtual'
                          ? 'video.seedance2XingXiang.virtualBadge'
                          : 'video.seedance2XingXiang.realBadge'
                      )}
                    </span>
                    {candidate === item.id && (
                      <span className='szr-xk-gou' {...grid}>
                        <Check size={12} />
                      </span>
                    )}
                  </div>
                  <div className='szr-xk-di' {...grid}>
                    <span className='szr-xk-ming' title={item.name} {...grid}>
                      {item.name}
                    </span>
                  </div>
                </Button>
              ))}
            </div>
          ) : (
            <div className='szr-xk-kong' {...grid}>
              <p {...grid}>{t('video.seedance2XingXiang.empty')}</p>
              <Button
                className='gs-anniu gs-anniu--zhu gs-anniu--xiao'
                {...grid}
                onClick={() => setNewPortrait(true)}
              >
                {t('video.seedance2XingXiang.add')}
              </Button>
            </div>
          )}
        </div>
      </Dialog>
      <Dialog
        open={newPortrait}
        onOpenChange={setNewPortrait}
        title={t('video.seedance2XingXiang.newTitle')}
        description={t('avatar.local')}
        contentClassName='source-avatar-dialog'
        footer={
          <Button
            className='gs-anniu gs-anniu--wei'
            onClick={() => setNewPortrait(false)}
          >
            {t('avatar.close')}
          </Button>
        }
      >
        <div className='szr-xj' {...portrait}>
          <div
            className='szr-xj-leixing'
            role='group'
            aria-label={t('agent.shuZiRen.shuZiRen.xingXiang')}
            {...portrait}
          >
            {(['virtual', 'real'] as const).map((type) => (
              <Button
                key={type}
                variant='ghost'
                className={`szr-xj-leixing-ka ${String(f.avatarType ?? 'virtual') === type ? 'is-xuan' : ''}`}
                {...portrait}
                aria-pressed={String(f.avatarType ?? 'virtual') === type}
                aria-label={t(`video.seedance2XingXiang.${type}`)}
                onClick={() => props.field('avatarType', type)}
              >
                <ShieldCheck size={16} />
                <strong {...portrait}>
                  {t(
                    type === 'virtual'
                      ? 'video.seedance2XingXiang.virtual'
                      : 'video.seedance2XingXiang.real'
                  )}
                </strong>
                <span {...portrait}>
                  {t(
                    type === 'virtual'
                      ? 'video.seedance2XingXiang.virtualHint'
                      : 'video.seedance2XingXiang.realHint'
                  )}
                </span>
              </Button>
            ))}
          </div>
          <div className='szr-xj-zu' {...portrait}>
            <span className='szr-xj-biaoqian' {...portrait}>
              {t('video.seedance2XingXiang.portrait')}
            </span>
            <div className='szr-xj-tu-hang' {...portrait}>
              <Button
                variant='ghost'
                className={`szr-xj-tu ${portraitMaterial ? 'has-tu' : ''}`}
                {...portrait}
                aria-label={t('video.seedance2XingXiang.selectImage')}
                onClick={() => upload('portrait')}
              >
                {portraitMaterial ? (
                  <img src={portraitMaterial.url} alt='' {...portrait} />
                ) : (
                  <span className='szr-xj-tu-kong' {...portrait}>
                    <Image size={22} />
                    {t('video.seedance2XingXiang.selectImage')}
                  </span>
                )}
              </Button>
              <div className='szr-xj-tu-shuo' {...portrait}>
                <p {...portrait}>{t('avatar.local')}</p>
                <Button
                  variant='ghost'
                  className='gs-anniu gs-anniu--xiao'
                  onClick={() => upload('portrait', true)}
                >
                  {t('avatar.library')}
                </Button>
              </div>
            </div>
          </div>
          <label className='szr-xj-zu' {...portrait}>
            <span className='szr-xj-biaoqian' {...portrait}>
              {t('video.seedance2XingXiang.name')}
            </span>
            <Input
              className='gs-shuru'
              {...portrait}
              maxLength={50}
              value={portraitName}
              onChange={(event) => setPortraitName(event.target.value)}
              placeholder={t('video.seedance2XingXiang.namePlaceholder')}
            />
          </label>
          {f.avatarType === 'real' && (
            <p className='szr-xj-tishi' {...portrait}>
              <ShieldCheck size={14} />
              {t('video.seedance2XingXiang.realCompliance')}
            </p>
          )}
          <Button disabled className='gs-anniu gs-anniu--zhu'>
            {t(
              f.avatarType === 'real'
                ? 'video.seedance2XingXiang.startAuth'
                : 'avatar.notAvailable'
            )}
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={voice}
        onOpenChange={setVoice}
        title={t('agent.shuZiRen.shuZiRen.xuanShengYin')}
        description={t('avatar.local')}
        footer={
          <Button
            className='gs-anniu gs-anniu--zhu'
            onClick={() => {
              props.field('voice', 'local-sample')
              setVoice(false)
            }}
          >
            {t('avatar.confirm')}
          </Button>
        }
      >
        <Button
          variant='ghost'
          aria-pressed={f.voice === 'local-sample'}
          onClick={() => props.field('voice', 'local-sample')}
        >
          <Mic size={20} />
          {t('avatar.voice')}
        </Button>
        <audio
          controls
          src='/llm-demo/fixtures/voice.mp3'
          aria-label={t('avatar.voice')}
        />
      </Dialog>
      <Dialog
        open={detail}
        onOpenChange={setDetail}
        title={t('avatar.preview')}
        description={t('avatar.local')}
        footer={
          <Button
            className='gs-anniu gs-anniu--zhu'
            onClick={() => {
              setDetail(false)
              openWork()
            }}
          >
            {t('agent.shuZiRen.shouYe.zuoShiPin')}
          </Button>
        }
      >
        <img
          className='source-avatar-detail'
          src={selectedUrl}
          alt={String(f.avatarName ?? '')}
        />
        <p>{String(f.avatarName ?? '')}</p>
        <p>{t('avatar.voice')}</p>
      </Dialog>
      <Dialog
        open={modal === 'work'}
        onOpenChange={(open) => {
          if (!open) setModal('')
        }}
        title={t('agent.shuZiRen.xinJian.biaoTi')}
        description={t('agent.shuZiRen.xinJian.fuBiaoTi', {
          ming: String(f.avatarName ?? ''),
        })}
        contentClassName='source-avatar-dialog source-avatar-dialog-wide'
        footer={
          <>
            {step === 2 && (
              <span className='szr-xj-di-tishi' {...work}>
                {t('agent.shuZiRen.xinJian.zongJi', {
                  n: segments.length,
                  max: 20,
                  miao: Math.round(
                    segments.reduce(
                      (sum, item) => sum + [...item.text.trim()].length / 4.5,
                      0
                    )
                  ),
                })}
              </span>
            )}
            {step === 2 && (
              <Button
                variant='ghost'
                className='gs-anniu gs-anniu--wei'
                onClick={() => setStep(1)}
              >
                {t('agent.shuZiRen.xinJian.shangYiBu')}
              </Button>
            )}
            {step === 1 ? (
              <Button
                className='gs-anniu gs-anniu--zhu'
                disabled={!prompt.trim() || props.isUploading}
                onClick={splitScript}
              >
                {t(
                  scriptManual
                    ? 'agent.shuZiRen.xinJian.xiaYiBu'
                    : 'avatar.localScript'
                )}
              </Button>
            ) : (
              <Button
                className='gs-anniu gs-anniu--zhu'
                disabled={
                  !canSave ||
                  props.isUploading ||
                  !segments.some((node) => node.text.trim())
                }
                onClick={createWork}
              >
                {t('agent.shuZiRen.xinJian.chuangJian')}
              </Button>
            )}
          </>
        }
      >
        <div className='szr-xj' {...work}>
          {step === 1 ? (
            <>
              <div className='szr-xj-zu' {...work}>
                <span className='szr-xj-biaoqian' {...work}>
                  {t('agent.shuZiRen.xinJian.leiXing')}
                </span>
                <div className='szr-xj-leixing' {...work}>
                  {workTypes.map(([value, key]) => (
                    <Button
                      key={value}
                      variant='ghost'
                      className={`szr-xj-leixing-ka ${f.type === value ? 'is-xuan' : ''}`}
                      aria-pressed={f.type === value}
                      aria-label={t(`agent.shuZiRen.leiXing.${key}`)}
                      {...work}
                      onClick={() => props.field('type', value)}
                    >
                      <Video size={18} />
                      <strong {...work}>
                        {t(`agent.shuZiRen.leiXing.${key}`)}
                      </strong>
                      <span {...work}>
                        {t(`agent.shuZiRen.leiXing.${key}ShuoMing`)}
                      </span>
                    </Button>
                  ))}
                </div>
              </div>
              <div className='szr-xj-zu szr-xj-heng' {...work}>
                <label className='szr-xj-ziduan' {...work}>
                  <span className='szr-xj-biaoqian' {...work}>
                    {t('agent.shuZiRen.xinJian.biLi')}
                  </span>
                  <NativeSelect
                    value={String(f.ratio ?? '9:16')}
                    onChange={(event) =>
                      props.field('ratio', event.target.value)
                    }
                  >
                    {ratios.map(([value, key]) => (
                      <NativeSelectOption key={value} value={value}>
                        {value} {t(`agent.shuZiRen.biLi.${key}`)}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </label>
                <div className='szr-xj-ziduan' {...work}>
                  <span className='szr-xj-biaoqian' {...work}>
                    {t('agent.shuZiRen.xinJian.jiaoBen')}
                  </span>
                  <div
                    className='szr-xj-qiehuan'
                    role='group'
                    aria-label={t('agent.shuZiRen.xinJian.jiaoBen')}
                    {...work}
                  >
                    {(['ai', 'manual'] as const).map((mode) => (
                      <Button
                        variant='ghost'
                        key={mode}
                        className={f.scriptMode === mode ? 'is-xuan' : ''}
                        {...work}
                        aria-pressed={f.scriptMode === mode}
                        onClick={() => props.field('scriptMode', mode)}
                      >
                        {t(
                          mode === 'ai'
                            ? 'agent.shuZiRen.xinJian.aiXie'
                            : 'agent.shuZiRen.xinJian.ziJiXie'
                        )}
                      </Button>
                    ))}
                  </div>
                </div>
                {!scriptManual && (
                  <label className='szr-xj-ziduan' {...work}>
                    <span className='szr-xj-biaoqian' {...work}>
                      {t('agent.shuZiRen.xinJian.shiChang')}
                    </span>
                    <NativeSelect
                      value={Number(f.duration ?? 30)}
                      onChange={(event) =>
                        props.field('duration', Number(event.target.value))
                      }
                    >
                      {[15, 30, 60, 90, 120].map((value) => (
                        <NativeSelectOption key={value} value={value}>
                          {t('agent.shuZiRen.xinJian.miao', { n: value })}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </label>
                )}
              </div>
              {!scriptManual && (
                <div className='szr-xj-zu' {...work}>
                  <label>
                    <span>{t('agent.shuZiRen.moXing.jiaoBen')}</span>
                    <NativeSelect
                      value={String(f.avatarChatModel ?? 'chat-001')}
                      onChange={(event) =>
                        props.patch({
                          form: {
                            ...f,
                            avatarChatModel: event.target.value,
                            avatarChatChannel: '',
                          },
                        })
                      }
                    >
                      {MODELS.filter((model) => model.category === 'chat').map(
                        (model) => (
                          <NativeSelectOption key={model.id} value={model.id}>
                            {model.name}
                          </NativeSelectOption>
                        )
                      )}
                    </NativeSelect>
                  </label>
                  <NativeSelect
                    aria-label={t('agent.shuZiRen.moXing.biaoTi')}
                    value={String(f.avatarChatChannel ?? '')}
                    onChange={(event) =>
                      props.field('avatarChatChannel', event.target.value)
                    }
                  >
                    <NativeSelectOption value=''>
                      {t('avatar.local')}
                    </NativeSelectOption>
                    {channels.map((channel) => (
                      <NativeSelectOption key={channel.id} value={channel.id}>
                        {channel.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              )}
              <label className='szr-xj-zu' {...work}>
                <span className='szr-xj-biaoqian' {...work}>
                  {t(
                    scriptManual
                      ? 'agent.shuZiRen.xinJian.taiCiQuanWen'
                      : 'agent.shuZiRen.xinJian.xuQiu'
                  )}
                </span>
                <Textarea
                  className='gs-shuru gs-gundong szr-xj-wenben'
                  {...work}
                  aria-label={t(
                    scriptManual
                      ? 'agent.shuZiRen.xinJian.taiCiQuanWen'
                      : 'agent.shuZiRen.xinJian.xuQiu'
                  )}
                  maxLength={scriptManual ? 6000 : 2000}
                  value={prompt}
                  onChange={(event) =>
                    props.field('prompt', event.target.value)
                  }
                  placeholder={t(
                    scriptManual
                      ? 'agent.shuZiRen.xinJian.taiCiZhanWei'
                      : `agent.shuZiRen.xinJian.xuQiuZhanWei.${typeKey}`
                  )}
                />
                <span className='szr-xj-tishi' {...work}>
                  {t(
                    scriptManual
                      ? 'agent.shuZiRen.xinJian.shouXieTiShi'
                      : 'avatar.local'
                  )}
                </span>
              </label>
              {f.type === 'commerce' && (
                <div className='szr-xj-zu' {...work}>
                  <span className='szr-xj-biaoqian' {...work}>
                    {t('agent.shuZiRen.xinJian.shangPinTu', { n: 2 })}
                  </span>
                  <div className='szr-xj-tulie' {...work}>
                    {products.map((item) => (
                      <div className='szr-xj-tu' key={item.id} {...work}>
                        <img src={item.url} alt={item.name} {...work} />
                        <Button
                          variant='ghost'
                          className='szr-xj-tu-shan'
                          {...work}
                          aria-label={t('avatar.remove')}
                          onClick={() =>
                            props.field(
                              'avatarProductIds',
                              JSON.stringify(
                                productIds.filter(
                                  (id) => id !== item.id && id !== item.assetId
                                )
                              )
                            )
                          }
                        >
                          <X size={12} />
                        </Button>
                      </div>
                    ))}
                    {products.length < 2 && (
                      <Button
                        variant='ghost'
                        className='szr-xj-tu szr-xj-tu-jia'
                        {...work}
                        onClick={() => upload('product')}
                      >
                        <Plus size={18} />
                        <span {...work}>
                          {t('agent.shuZiRen.xinJian.shangChuan')}
                        </span>
                      </Button>
                    )}
                  </div>
                  <span className='szr-xj-tishi' {...work}>
                    {t('agent.shuZiRen.xinJian.shangPinTuTiShi')}
                  </span>
                </div>
              )}
            </>
          ) : (
            <>
              <label className='szr-xj-zu' {...work}>
                <span className='szr-xj-biaoqian' {...work}>
                  {t('agent.shuZiRen.xinJian.zuoPinBiaoTi')}
                </span>
                <Input
                  className='gs-shuru'
                  {...work}
                  maxLength={50}
                  value={String(f.title ?? '')}
                  onChange={(event) => props.field('title', event.target.value)}
                />
              </label>
              <div className='szr-xj-duanlie gs-gundong' {...work}>
                {segments.map((node, index) => (
                  <div className='szr-xj-duan' key={node.id} {...work}>
                    <div className='szr-xj-duan-tou' {...work}>
                      <span className='szr-xj-duan-hao' {...work}>
                        {index + 1}
                      </span>
                      <span className='szr-xj-duan-miao' {...work}>
                        {t('agent.shuZiRen.xinJian.yueMiaoZi', {
                          zi: [...node.text.trim()].length,
                          max: 300,
                          n: Math.round([...node.text.trim()].length / 4.5),
                        })}
                      </span>
                      <Button
                        variant='ghost'
                        className='gs-anniu gs-anniu--wei gs-anniu--xiao'
                        {...work}
                        disabled={segments.length <= 1}
                        aria-label={t('agent.shuZiRen.xinJian.shanDuan')}
                        onClick={() =>
                          props.patch({
                            nodes: props.state.nodes.filter(
                              (item) => item.id !== node.id
                            ),
                          })
                        }
                      >
                        <X size={13} />
                      </Button>
                    </div>
                    <Textarea
                      className='gs-shuru gs-gundong szr-xj-duan-taici'
                      {...work}
                      maxLength={300}
                      rows={3}
                      aria-label={`${t('agent.shuZiRen.xinJian.taiCiQuanWen')} ${index + 1}`}
                      value={node.text}
                      onChange={(event) =>
                        updateSegment(node.id, event.target.value)
                      }
                    />
                    <Input
                      className='gs-shuru'
                      {...work}
                      maxLength={300}
                      aria-label={`${t('agent.shuZiRen.xinJian.zaoXingZhanWei')} ${index + 1}`}
                      value={node.params?.avatarOutfit ?? ''}
                      placeholder={t('agent.shuZiRen.xinJian.zaoXingZhanWei')}
                      onChange={(event) =>
                        updateSegment(node.id, node.text, event.target.value)
                      }
                    />
                  </div>
                ))}
                <Button
                  variant='ghost'
                  className='gs-anniu szr-xj-jiaduan'
                  {...work}
                  disabled={segments.length >= 20}
                  onClick={() =>
                    props.patch({
                      nodes: [
                        ...props.state.nodes,
                        {
                          id: `avatar-segment-${Math.max(0, ...segments.map((node) => Number(node.id.split('-').at(-1)) || 0)) + 1}`,
                          kind: 'text',
                          stage: 'avatar-script',
                          text: '',
                          x: 0,
                          y: segments.length * 80,
                          params: { avatarOutfit: '', avatarAction: '' },
                        },
                      ],
                    })
                  }
                >
                  <Plus size={14} />
                  {t('agent.shuZiRen.xinJian.jiaDuan')}
                </Button>
              </div>
              <p role='note'>{t('avatar.localWorks')}</p>
            </>
          )}
        </div>
      </Dialog>
      <Dialog
        open={modal === 'tutorial'}
        onOpenChange={(open) => {
          if (!open) setModal('')
        }}
        title={t('agent.shuZiRen.jiaoCheng.tanBiaoTi')}
        description={t('agent.shuZiRen.jiaoCheng.tanFuBiaoTi')}
        contentClassName='source-avatar-dialog source-avatar-dialog-wide'
        footer={
          <>
            {close}
            <Button
              className='gs-anniu gs-anniu--zhu'
              onClick={() => {
                setModal(stored ? 'work' : 'avatar')
                setStep(1)
              }}
            >
              <Sparkles size={14} />
              {t('agent.shuZiRen.jiaoCheng.zhaoZheZuo')}
            </Button>
          </>
        }
      >
        <div className='szr-jc' {...tutorial}>
          <aside className='szr-jc-zuo' {...tutorial}>
            <div className='szr-jc-bofang' {...tutorial}>
              <video
                ref={tutorialVideo}
                controls
                preload='none'
                src={`${artwork}chengpian.mp4`}
                poster={`${artwork}poster.webp`}
                aria-label={t('agent.shuZiRen.anLi.biaoTi')}
                {...tutorial}
              />
            </div>
            <p className='szr-jc-bofang-ming' {...tutorial}>
              上班族必备便携榨汁杯，30秒随时随地喝鲜汁
            </p>
            <div className='szr-jc-tongji' {...tutorial}>
              <span {...tutorial}>
                {t('agent.shuZiRen.jiaoCheng.tongJi.duan', { n: 3 })}
              </span>
              <span {...tutorial}>
                {t('agent.shuZiRen.jiaoCheng.tongJi.miao', { n: 26 })}
              </span>
              <span {...tutorial}>1080 × 1920</span>
            </div>
          </aside>
          <ol className='szr-jc-bulie' {...tutorial}>
            {(['bu1', 'bu2', 'bu3', 'bu4', 'bu5'] as const).map(
              (key, index) => (
                <li key={key} className='szr-jc-bu' {...tutorial}>
                  <span className='szr-jc-hao' {...tutorial}>
                    {index + 1}
                  </span>
                  <div className='szr-jc-nei' {...tutorial}>
                    <h3 {...tutorial}>
                      {t(`agent.shuZiRen.jiaoCheng.${key}.biaoTi`)}
                    </h3>
                    <p {...tutorial}>
                      {t(`agent.shuZiRen.jiaoCheng.${key}.shuoMing`, {
                        miao: index === 1 ? 30 : 16,
                        chang: 26,
                      })}
                    </p>
                    {key === 'bu1' && (
                      <>
                        <div className='szr-jc-ren' {...tutorial}>
                          <img
                            src={`${artwork}xingxiang.webp`}
                            alt=''
                            loading='lazy'
                            {...tutorial}
                          />
                          <dl {...tutorial}>
                            <div {...tutorial}>
                              <dt {...tutorial}>
                                {t('agent.shuZiRen.jiaoCheng.ziDuan.mingCheng')}
                              </dt>
                              <dd {...tutorial}>测试主播小美</dd>
                            </div>
                            <div {...tutorial}>
                              <dt {...tutorial}>
                                {t('agent.shuZiRen.jiaoCheng.ziDuan.xingXiang')}
                              </dt>
                              <dd {...tutorial}>
                                {t(
                                  'agent.shuZiRen.jiaoCheng.bu1.xuNiXingXiang'
                                )}
                              </dd>
                            </div>
                            <div {...tutorial}>
                              <dt {...tutorial}>
                                {t('agent.shuZiRen.jiaoCheng.ziDuan.shengYin')}
                              </dt>
                              <dd {...tutorial}>小何 2.0 · 1.0x</dd>
                            </div>
                          </dl>
                        </div>
                        <p className='szr-jc-tishi' {...tutorial}>
                          {t('agent.shuZiRen.jiaoCheng.bu1.tiShi')}
                        </p>
                      </>
                    )}
                    {key === 'bu2' && (
                      <>
                        <blockquote className='szr-jc-yinyong' {...tutorial}>
                          推荐一款便携榨汁杯：30秒出汁、USB充电、一键清洗，适合上班族，结尾引导下单
                        </blockquote>
                        <p className='szr-jc-xiaobiao' {...tutorial}>
                          {t('agent.shuZiRen.jiaoCheng.bu2.jieGuo', { n: 3 })}
                        </p>
                        <ol className='szr-jc-taici' {...tutorial}>
                          {tutorialData.map((item) => (
                            <li key={item.text} {...tutorial}>
                              {item.text}
                            </li>
                          ))}
                        </ol>
                      </>
                    )}
                    {key === 'bu3' && (
                      <>
                        <div className='szr-jc-zhenlie' {...tutorial}>
                          {tutorialData.map((item, i) => (
                            <figure key={item.text} {...tutorial}>
                              <img
                                src={`${artwork}sz${i + 1}.webp`}
                                alt=''
                                loading='lazy'
                                {...tutorial}
                              />
                              <figcaption {...tutorial}>
                                <b {...tutorial}>{i + 1}</b>
                                {item.outfit}
                              </figcaption>
                            </figure>
                          ))}
                        </div>
                        <p className='szr-jc-tishi' {...tutorial}>
                          {t('agent.shuZiRen.jiaoCheng.bu3.tiShi')}
                        </p>
                      </>
                    )}
                    {key === 'bu4' && (
                      <>
                        <ul className='szr-jc-peiyin' {...tutorial}>
                          {tutorialData.map((item, i) => (
                            <li key={item.text} {...tutorial}>
                              <span className='szr-jc-peiyin-hao' {...tutorial}>
                                {i + 1}
                              </span>
                              <span
                                className='szr-jc-peiyin-miao'
                                {...tutorial}
                              >
                                {t('agent.shuZiRen.jiaoCheng.tongJi.miao', {
                                  n: item.seconds,
                                })}
                              </span>
                              <span
                                className='szr-jc-peiyin-dong'
                                {...tutorial}
                              >
                                {item.action}
                              </span>
                            </li>
                          ))}
                        </ul>
                        <p className='szr-jc-tishi' {...tutorial}>
                          {t('agent.shuZiRen.jiaoCheng.bu4.tiShi')}
                        </p>
                      </>
                    )}
                    {key === 'bu5' && (
                      <Button
                        variant='ghost'
                        className='gs-anniu gs-anniu--ci gs-anniu--xiao'
                        {...tutorial}
                        onClick={() => {
                          const video = tutorialVideo.current
                          if (!video) return
                          video.currentTime = 0
                          video.scrollIntoView({
                            behavior: 'smooth',
                            block: 'center',
                          })
                          void video.play().catch(() => undefined)
                        }}
                      >
                        <Play size={13} />
                        {t('agent.shuZiRen.jiaoCheng.bu5.kanChengPian')}
                      </Button>
                    )}
                  </div>
                </li>
              )
            )}
          </ol>
        </div>
      </Dialog>
    </div>
  )
}
