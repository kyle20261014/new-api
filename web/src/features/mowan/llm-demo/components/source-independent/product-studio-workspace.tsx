import {
  ArrowRight,
  BookOpen,
  Box,
  Check,
  ChevronRight,
  CloudUpload,
  Download,
  Expand,
  History,
  Image as ImageIcon,
  ImagePlus,
  Images,
  LayoutTemplate,
  Layers,
  LoaderCircle,
  Package,
  Plus,
  Settings2,
  ShieldCheck,
  Sparkles,
  SquareDashed,
  Trash2,
  UserRound,
  WandSparkles,
} from 'lucide-react'
import { useRef, useState, type CSSProperties } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'

import { MODELS } from '../../data/catalog'
import { getDemoChannels } from '../../data/channels'
import type { SourceProductStudioMessageKey } from '../../i18n/source-product-studio-messages'
import { attachmentFromAsset } from '../../lib/asset-use'
import { extensionForMime } from '../../lib/format'
import { useDemoStore } from '../../store'
import { useT } from '../common'
import { ProductStudioDialog as Dialog } from './product-studio-dialog'
import {
  PRODUCT_TOOLS,
  PRODUCT_CATEGORIES,
  PRODUCT_PERSONAS,
  PRODUCT_PLATFORMS,
  PRODUCT_STYLES,
  productBatchError,
  productBatchIds,
  productRecords,
  productMaterialId,
  productTemplates,
  type ProductRecord,
  type ProductTemplate,
  type ProductTool,
} from './product-studio-helpers'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

import '../../source-product-studio-workspace.css'

const PREFIX = 'agent.shangPinTuGongFang'
type SourceKey =
  Extract<
    SourceProductStudioMessageKey,
    `agent.shangPinTuGongFang.${string}`
  > extends `agent.shangPinTuGongFang.${infer Key}`
    ? Key
    : never
const scope = (id: string) => ({ [`data-v-${id}`]: '' })
const root = scope('e9890cef'),
  header = scope('18ef91fc'),
  toolsScope = scope('f5810d21'),
  workspace = scope('fba3047d'),
  product = scope('04349812'),
  templatesScope = scope('45117de8'),
  templateGrid = scope('de57c35d'),
  composer = scope('7e685fd8'),
  resultScope = scope('9dc03420'),
  emptyScope = scope('aff7c2bb'),
  batchScope = scope('eb32be24'),
  batchSettings = scope('f9cc7554'),
  compliance = scope('e66da8f4'),
  reportScope = scope('7abd024f')
const ART = '/llm-demo/source/product-studio/'
const TOOL_ICONS = {
  scene: ImageIcon,
  whitebg: SquareDashed,
  model: UserRound,
  resize: Expand,
  enhance: WandSparkles,
}
const RATIOS = ['1:1', '4:5', '9:16', '16:9'] as const
const TUTORIAL_STEPS = [
  {
    key: 'shangPinKu',
    screens: ['jt_01_xinjian_shangpin.webp', 'jt_02_shangpinku.webp'],
    results: [],
  },
  {
    key: 'changJing',
    screens: ['jt_05_changjing_jieguo_v2.webp'],
    results: ['changjing_1.webp', 'changjing_2.webp'],
    count: 2,
    seconds: 23,
    cost: 0.0451,
  },
  {
    key: 'baiDi',
    screens: ['jt_06_baidi_jieguo_v2.webp'],
    results: ['baidi.webp'],
    count: 1,
    seconds: 18,
    cost: 0.015,
  },
  {
    key: 'heGui',
    screens: ['jt_07_hegui_jiance.webp', 'jt_08_hegui_xiufu.webp'],
    results: [],
    free: true,
  },
  {
    key: 'piLiang',
    screens: ['jt_09_piliang_shezhi_v2.webp', 'jt_11_pici_xiangqing_v2.webp'],
    results: [
      'piliang_perfume.webp',
      'piliang_serum.webp',
      'piliang_sneaker.webp',
      'piliang_candle.webp',
    ],
    count: 4,
    seconds: 37,
    cost: 0.1104,
  },
] as const
const TUTORIAL_CAPTIONS = {
  'jt_01_xinjian_shangpin.webp': 'jiaoCheng.bu.shangPinKu.jieTu1',
  'jt_02_shangpinku.webp': 'jiaoCheng.bu.shangPinKu.jieTu2',
  'jt_05_changjing_jieguo_v2.webp': 'jiaoCheng.bu.changJing.jieTu1',
  'jt_06_baidi_jieguo_v2.webp': 'jiaoCheng.bu.baiDi.jieTu1',
  'jt_07_hegui_jiance.webp': 'jiaoCheng.bu.heGui.jieTu1',
  'jt_08_hegui_xiufu.webp': 'jiaoCheng.bu.heGui.jieTu2',
  'jt_09_piliang_shezhi_v2.webp': 'jiaoCheng.bu.piLiang.jieTu1',
  'jt_11_pici_xiangqing_v2.webp': 'jiaoCheng.bu.piLiang.jieTu2',
} as const
export interface ProductStudioWorkspaceProps extends IndependentFamilyProps {
  onOpenUpload: () => void
  onOpenAssets: () => void
  onOpenHistory?: () => void
  isUploading?: boolean
}

export function ProductStudioWorkspace(props: ProductStudioWorkspaceProps) {
  const { t, n, language } = useT()
  const libraryAssets = useDemoStore((state) => state.assets)
  const measurement = new Intl.NumberFormat(toIntlLocale(language), {
    maximumFractionDigits: 4,
  })
  const checkImage = useRef<HTMLImageElement>(null)
  const p = (key: SourceKey, params?: Record<string, string | number>) =>
    t(`${PREFIX}.${key}`, params)
  const f = props.state.form
  const tool: ProductTool =
    PRODUCT_TOOLS.find((item) => item === f.tool) ?? 'scene'
  const tab = ['workspace', 'batch', 'compliance'].includes(props.state.tab)
    ? props.state.tab
    : 'workspace'
  const busy = props.runStatus === 'pending' || !!props.isUploading
  const materials = props.materials.filter((item) => item.kind === 'image')
  const records = productRecords(f.productItemsJSON, materials)
  const [productDraft, setProductDraft] = useState<ProductRecord | null>(null)
  const sourceRecord = records.find((record) => record.id === f.productSourceId)
  const sourceId = sourceRecord?.assetIds[0] || f.productSourceId
  const source =
    materials.find(
      (item) => item.assetId === sourceId || item.id === sourceId
    ) ?? materials[0]
  const chosenIds = productBatchIds(f.productBatchIds, records)
  const templates = productTemplates(f.productTemplatesJSON)
  const selectedTemplate = templates.find(
    (item) =>
      item.id === f.productTemplate &&
      item.tools.some((value) => value === tool)
  )
  const count = [1, 2, 3, 4].includes(Number(f.count)) ? Number(f.count) : 1
  const batchCount = [1, 2, 3, 4].includes(Number(f.batchCount))
    ? Number(f.batchCount)
    : 2
  const modelId =
    props.state.models.find((id) =>
      MODELS.some((model) => model.id === id && model.category === 'image')
    ) ??
    MODELS.find((model) => model.category === 'image')?.id ??
    ''
  const channels = getDemoChannels(modelId)
  const [modal, setModal] = useState<
    'products' | 'templates' | 'tutorial' | ''
  >('')
  const [filter, setFilter] = useState('quanBu')
  const [search, setSearch] = useState('')
  const [templateDraft, setTemplateDraft] = useState<ProductTemplate | null>(
    null
  )
  const [coverPicker, setCoverPicker] = useState(false)
  const [tutorialStep, setTutorialStep] = useState(0)
  const [tutorialScreen, setTutorialScreen] = useState(0)
  const tutorial = TUTORIAL_STEPS[tutorialStep] ?? TUTORIAL_STEPS[0]
  const showTutorialStep = (index: number) => {
    if (index < 0 || index >= TUTORIAL_STEPS.length) return
    setTutorialStep(index)
    setTutorialScreen(0)
  }
  const openTutorial = () => {
    showTutorialStep(0)
    setModal('tutorial')
  }
  const [preview, setPreview] = useState('')
  const [deleteTemplate, setDeleteTemplate] = useState('')
  const newProduct = () => {
    if (!busy) {
      setProductDraft({
        id: '',
        name: '',
        category: 'other',
        sellingPoints: '',
        assetIds: source ? [productMaterialId(source)] : [],
      })
    }
  }
  const saveProduct = () => {
    if (busy || !productDraft?.name.trim() || !productDraft.assetIds.length) {
      return
    }
    const id = productDraft.id || crypto.randomUUID()
    const next = { ...productDraft, id, name: productDraft.name.trim() }
    props.patch({
      form: {
        ...f,
        productItemsJSON: JSON.stringify([
          ...records.filter((record) => record.id !== id),
          next,
        ]),
        productSourceId: id,
      },
    })
    setProductDraft(null)
  }
  const [error, setError] = useState('')
  const [check, setCheck] = useState<{
    identity: string
    width: number
    height: number
  } | null>(null)
  const [checkReadyFor, setCheckReadyFor] = useState('')
  const outputs = props.state.outputs.filter(
    (output) => output.kind === 'image' && output.url
  )
  const [complianceUrl, setComplianceUrl] = useState('')
  const checkedUrl = complianceUrl || source?.url || ''
  const activeCheck =
    check?.identity ===
    `${checkedUrl}|${String(f.productPlatform || 'taotian')}`
      ? check
      : null
  const Icon = TOOL_ICONS[tool]
  const switchTool = (next: ProductTool) => {
    if (busy) return
    const template = templates.find((item) => item.id === f.productTemplate)
    props.patch({
      tab: 'workspace',
      form: {
        ...f,
        tool: next,
        productTemplate: template?.tools.some((value) => value === next)
          ? template.id
          : '',
      },
    })
    setError('')
  }
  const generate = () => {
    if (busy) return
    if (!source && tab !== 'batch') {
      setError(p('gongZuoTai.cuoWu.queTu'))
      return
    }
    if (!modelId) {
      setError(p('gongZuoTai.cuoWu.queMoXing'))
      return
    }
    if (tab === 'batch') {
      const invalid = productBatchError(chosenIds.length, batchCount)
      if (invalid === 'minimum') {
        setError(p('piLiang.cuoWu.zhiShao', { n: 2 }))
        return
      }
      if (invalid === 'maximum') {
        setError(p('piLiang.cuoWu.zuiDuo', { n: 50 }))
        return
      }
      if (invalid === 'total') {
        setError(p('piLiang.cuoWu.zongShu', { n: 100 }))
        return
      }
    }
    props.patch({
      models: [modelId],
      form: {
        ...f,
        tool,
        count,
        batchCount,
        prompt: String(f.prompt ?? '').slice(0, 1000),
        productSourceId:
          sourceRecord?.id || (source ? productMaterialId(source) : ''),
        productBatchIds: JSON.stringify(chosenIds),
      },
    })
    setError('')
    props.onRequestGenerate('image')
  }
  const saveTemplate = () => {
    if (
      busy ||
      !templateDraft?.name.trim() ||
      !templateDraft.prompt.trim() ||
      !templateDraft.tools.length
    ) {
      return
    }
    const next = {
      ...templateDraft,
      name: templateDraft.name.trim(),
      prompt: templateDraft.prompt.trim(),
    }
    props.field(
      'productTemplatesJSON',
      JSON.stringify([...templates.filter((item) => item.id !== next.id), next])
    )
    setTemplateDraft(null)
  }
  const openNewTemplate = () => {
    if (!busy) {
      setTemplateDraft({
        id: crypto.randomUUID(),
        name: '',
        prompt: '',
        tools: [tool === 'model' ? 'model' : 'scene'],
      })
    }
  }
  const renderEmpty = (title: string, description: string) => (
    <div className='sptg-kong' {...emptyScope}>
      <img
        className='sptg-kong-tu'
        src={`${ART}kong.webp`}
        alt=''
        aria-hidden
        loading='lazy'
        {...emptyScope}
      />
      <strong {...emptyScope}>{title}</strong>
      <p {...emptyScope}>{description}</p>
    </div>
  )
  const visibleTemplates = templates.filter(
    (item) =>
      item.tools.some((value) => value === tool) &&
      (filter === 'quanBu' || filter === 'mine')
  )
  const templateList = (
    <div className='sptg-mbl' {...templatesScope}>
      <div
        className='sptg-mbl-fenlei sptg-henggun'
        role='group'
        aria-label={p('gongZuoTai.changJingMoBan')}
        {...templatesScope}
      >
        {(['quanBu', ...PRODUCT_STYLES] as const).map((value) => (
          <Button
            key={value}
            variant='ghost'
            className={`sptg-qiepian ${filter === value ? 'is-xuan' : ''}`}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            {...templatesScope}
          >
            {p(`moBanFenLei.${value}`)}
          </Button>
        ))}
      </div>
      <div className='sptg-mbl-gun gs-gundong' {...templatesScope}>
        <div className='sptg-mbl-wangge' {...templatesScope}>
          {filter === 'mine' && (
            <Button
              variant='ghost'
              className='sptg-mbl-xinjian'
              disabled={busy}
              onClick={openNewTemplate}
              {...templatesScope}
            >
              <Plus
                size={22}
                strokeWidth={1.5}
                absoluteStrokeWidth
                {...templatesScope}
              />
              <span {...templatesScope}>{p('moBan.xinJian')}</span>
            </Button>
          )}
          {visibleTemplates.map((item) => (
            <Button
              key={item.id}
              variant='ghost'
              className={`sptg-tuka sptg-mbl-ka ${selectedTemplate?.id === item.id ? 'is-xuan' : ''}`}
              aria-pressed={selectedTemplate?.id === item.id}
              disabled={busy}
              onClick={() =>
                props.field(
                  'productTemplate',
                  selectedTemplate?.id === item.id ? '' : item.id
                )
              }
              {...templatesScope}
            >
              <span className='sptg-mbl-wutu' aria-hidden {...templatesScope}>
                <LayoutTemplate
                  size={24}
                  strokeWidth={1.5}
                  absoluteStrokeWidth
                  {...templatesScope}
                />
              </span>
              {selectedTemplate?.id === item.id && (
                <span className='sptg-gou' {...templatesScope}>
                  <Check
                    size={13}
                    {...templatesScope}
                    strokeWidth={1.5}
                    absoluteStrokeWidth
                  />
                </span>
              )}
              {materials.find(
                (material) => productMaterialId(material) === item.coverId
              ) && (
                <img
                  src={
                    materials.find(
                      (material) => productMaterialId(material) === item.coverId
                    )?.url
                  }
                  alt=''
                  loading='lazy'
                  {...templatesScope}
                />
              )}
              <span className='sptg-mbl-ming' {...templatesScope}>
                {item.name}
              </span>
            </Button>
          ))}
        </div>
        {!visibleTemplates.length &&
          filter !== 'mine' &&
          renderEmpty(p('moBan.wuMoBan'), p('moBan.wuMoBanMiaoShu'))}
      </div>
    </div>
  )
  const personas = (
    <div
      className='sptg-rs sptg-henggun'
      role='group'
      aria-label={p('renShe.biaoTi')}
      {...scope('d680b13a')}
    >
      {PRODUCT_PERSONAS.map((value) => (
        <Button
          key={value}
          variant='ghost'
          className={`sptg-qiepian ${(f.productPersona || 'woman_20s') === value ? 'is-xuan' : ''}`}
          disabled={busy}
          aria-pressed={(f.productPersona || 'woman_20s') === value}
          onClick={() => props.field('productPersona', value)}
          {...scope('d680b13a')}
        >
          {p(`renShe.${value}`)}
        </Button>
      ))}
    </div>
  )
  const ratios = (
    <div
      className='sptg-bili'
      role='group'
      aria-label={p('gongZuoTai.biLi')}
      {...scope('88fe4326')}
    >
      {RATIOS.map((ratio) => (
        <Button
          key={ratio}
          variant='ghost'
          className={`sptg-qiepian sptg-qiepian--xian ${(f.productRatio || '1:1') === ratio ? 'is-xuan' : ''}`}
          disabled={busy}
          aria-pressed={(f.productRatio || '1:1') === ratio}
          onClick={() => props.field('productRatio', ratio)}
          {...scope('88fe4326')}
        >
          {ratio}
        </Button>
      ))}
    </div>
  )
  const modelSelect = (
    <NativeSelect
      aria-label={p('gongZuoTai.moXing')}
      value={modelId}
      disabled={busy}
      onChange={(event) =>
        props.patch({
          models: [event.target.value],
          form: { ...f, productChannel: '' },
        })
      }
    >
      {MODELS.filter((model) => model.category === 'image').map((model) => (
        <NativeSelectOption key={model.id} value={model.id}>
          {model.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
  const channelSelect = (
    <NativeSelect
      aria-label={p('gongZuoTai.quDao')}
      value={String(f.productChannel ?? '')}
      disabled={busy}
      onChange={(event) => props.field('productChannel', event.target.value)}
    >
      <NativeSelectOption value=''>{p('tongYong.quanBu')}</NativeSelectOption>
      {channels.map((channel) => (
        <NativeSelectOption key={channel.id} value={channel.id}>
          {channel.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
  const productCards = (multi = false) => (
    <div
      className={multi ? 'sptg-spw-wangge' : 'sptg-spt-tiao sptg-henggun'}
      {...(multi ? scope('0da7b9cb') : product)}
    >
      {records
        .filter((item) =>
          item.name.toLowerCase().includes(search.toLowerCase())
        )
        .map((record) => {
          const material = materials.find(
            (item) => productMaterialId(item) === record.assetIds[0]
          )
          if (!material) return null
          const selected = multi
            ? chosenIds.includes(record.id)
            : sourceRecord?.id === record.id
          const select = () => {
            if (busy) return
            if (multi) {
              const ids = selected
                ? chosenIds.filter((value) => value !== record.id)
                : [...chosenIds, record.id].slice(0, 50)
              props.field('productBatchIds', JSON.stringify(ids))
            } else props.field('productSourceId', record.id)
          }
          return (
            <div
              key={record.id}
              className={`sptg-tuka ${multi ? 'sptg-spw-ka' : 'sptg-spt-ge'} ${selected ? 'is-xuan' : ''}`}
              {...(multi ? scope('0da7b9cb') : product)}
            >
              <Button
                variant='ghost'
                className={multi ? 'sptg-spw-tu' : 'sptg-spt-ka'}
                disabled={busy}
                aria-pressed={selected}
                title={record.name}
                onClick={select}
                {...(multi ? scope('0da7b9cb') : product)}
              >
                <img
                  src={material.url}
                  alt=''
                  loading='lazy'
                  {...(multi ? scope('0da7b9cb') : product)}
                />
                {selected && (
                  <span className='sptg-gou' {...product}>
                    <Check
                      size={13}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                      {...product}
                    />
                  </span>
                )}
                <span className='sptg-spt-ming' {...product}>
                  {record.name}
                </span>
              </Button>
              {modal === 'products' && (
                <Button
                  variant='ghost'
                  disabled={busy}
                  aria-label={p('shangPin.bianJi')}
                  onClick={() => setProductDraft(record)}
                >
                  {p('tongYong.bianJi')}
                </Button>
              )}
            </div>
          )
        })}
      {!multi && source && !sourceRecord && (
        <Button
          variant='ghost'
          className='sptg-tuka sptg-spt-ka is-xuan'
          disabled={busy}
          aria-pressed
          onClick={() =>
            props.field('productSourceId', productMaterialId(source))
          }
          {...product}
        >
          <img src={source.url} alt='' {...product} />
          <span className='sptg-spt-ming' {...product}>
            {p('gongZuoTai.linShiTu')}
          </span>
        </Button>
      )}
      {!multi && (
        <Button
          variant='ghost'
          className='sptg-spt-ka sptg-spt-chuan'
          disabled={busy}
          onClick={props.onOpenUpload}
          {...product}
        >
          <CloudUpload
            size={24}
            strokeWidth={1.5}
            absoluteStrokeWidth
            {...product}
          />
          <span {...product}>{p('gongZuoTai.shangChuanZhanTie')}</span>
        </Button>
      )}
    </div>
  )
  const results = (
    <aside
      className='sptg-ka sptg-jgl sptg-gzt-you'
      {...resultScope}
      {...workspace}
    >
      <header className='sptg-jgl-tou' {...resultScope}>
        <h3 className='sptg-biaoti' {...resultScope}>
          <Sparkles
            size={17}
            {...resultScope}
            strokeWidth={1.5}
            absoluteStrokeWidth
          />
          {p('jieGuo.biaoTi')}
        </h3>
      </header>
      <div className='sptg-jgl-gun gs-gundong' {...resultScope}>
        {props.runStatus === 'pending' && (
          <div
            className='sptg-jgt-zhan sptg-liuguang'
            role='status'
            {...scope('7d196e29')}
          >
            <LoaderCircle
              size={20}
              className='sptg-zhuan'
              strokeWidth={1.5}
              absoluteStrokeWidth
            />
            <span>{p('jieGuo.zhengZaiShengCheng')}</span>
          </div>
        )}
        {props.runStatus === 'error' && (
          <p role='alert'>{p('jieGuo.shengChengShiBai')}</p>
        )}
        {outputs.length > 0 && (
          <div
            className={`sptg-jgl-wangge ${outputs.length === 1 ? 'is-dan' : ''}`}
            {...resultScope}
          >
            {outputs.map((output) => (
              <div
                key={output.id}
                className='sptg-jgt is-wancheng'
                style={{
                  aspectRatio: String(f.productRatio || '1:1').replace(
                    ':',
                    '/'
                  ),
                }}
                {...scope('7d196e29')}
              >
                <Button
                  variant='ghost'
                  className='sptg-jgt-tu'
                  aria-label={p('jieGuo.gongJuTiao.daTu')}
                  onClick={() => setPreview(output.url || '')}
                  {...scope('7d196e29')}
                >
                  <img
                    src={output.url}
                    alt={p('jieGuo.biaoTi')}
                    loading='lazy'
                    {...scope('7d196e29')}
                  />
                </Button>
                <div className='sptg-jgt-tiao' {...scope('7d196e29')}>
                  <Button
                    variant='ghost'
                    aria-label={p('jieGuo.gongJuTiao.xiaZai')}
                    render={
                      <a
                        href={output.url}
                        download={`product-${output.id}.${extensionForMime(output.mime, 'png')}`}
                      />
                    }
                    {...scope('7d196e29')}
                  >
                    <Download size={15} strokeWidth={1.5} absoluteStrokeWidth />
                  </Button>
                  <Button
                    variant='ghost'
                    aria-label={p('jieGuo.gongJuTiao.kuoTu')}
                    disabled={
                      busy ||
                      !libraryAssets.some(
                        (asset) =>
                          asset.id === output.assetId && asset.kind === 'image'
                      )
                    }
                    onClick={() => {
                      if (busy) return
                      const asset = libraryAssets.find(
                        (entry) =>
                          entry.id === output.assetId && entry.kind === 'image'
                      )
                      if (!asset) return
                      const material =
                        materials.find(
                          (entry) => productMaterialId(entry) === asset.id
                        ) ?? attachmentFromAsset(asset)
                      props.patch({
                        tab: 'workspace',
                        materials: materials.some(
                          (entry) => productMaterialId(entry) === asset.id
                        )
                          ? props.state.materials
                          : [...props.state.materials, material],
                        form: {
                          ...f,
                          tool: 'resize',
                          productSourceId: productMaterialId(material),
                          productTemplate: '',
                        },
                      })
                    }}
                    {...scope('7d196e29')}
                  >
                    <Expand size={15} strokeWidth={1.5} absoluteStrokeWidth />
                  </Button>
                  <Button
                    variant='ghost'
                    aria-label={p('jieGuo.gongJuTiao.heGui')}
                    onClick={() => {
                      setComplianceUrl(output.url || '')
                      props.patch({ tab: 'compliance' })
                    }}
                    {...scope('7d196e29')}
                  >
                    <ShieldCheck
                      size={15}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                    />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
        {!outputs.length && props.runStatus !== 'pending' && (
          <div className='sptg-jgl-kong' {...resultScope}>
            {renderEmpty(p('jieGuo.kongBiaoTi'), p('jieGuo.kongMiaoShu'))}
            <section className='sptg-alk sptg-jinchang' {...scope('a3e01736')}>
              <span className='sptg-alk-biaoqian' {...scope('a3e01736')}>
                <BookOpen size={12} strokeWidth={1.5} absoluteStrokeWidth />
                {p('jiaoCheng.ka.biaoQian')}
              </span>
              <h4 {...scope('a3e01736')}>
                {p('jiaoCheng.ka.biaoTi', { f: 3, n: 7 })}
              </h4>
              <Button
                variant='ghost'
                className='sptg-alk-duibi'
                aria-label={p('jiaoCheng.ka.kanJiaoCheng')}
                onClick={openTutorial}
                {...scope('a3e01736')}
              >
                <span className='sptg-alk-qian' {...scope('a3e01736')}>
                  <img
                    src={`${ART}yuan_perfume.webp`}
                    alt=''
                    {...scope('a3e01736')}
                  />
                  <em {...scope('a3e01736')}>{p('jiaoCheng.ka.qian')}</em>
                </span>
                <ArrowRight
                  className='sptg-alk-jiantou'
                  size={16}
                  {...scope('a3e01736')}
                  strokeWidth={1.5}
                  absoluteStrokeWidth
                />
                <span className='sptg-alk-hou' {...scope('a3e01736')}>
                  {[
                    'changjing_1.webp',
                    'baidi.webp',
                    'piliang_serum.webp',
                    'piliang_sneaker.webp',
                  ].map((image, index) => (
                    <img
                      key={image}
                      src={ART + image}
                      alt=''
                      style={{ '--i': index } as CSSProperties}
                      {...scope('a3e01736')}
                    />
                  ))}
                </span>
              </Button>
              <ol className='sptg-alk-bu' {...scope('a3e01736')}>
                {(
                  [
                    'shangPinKu',
                    'changJing',
                    'baiDi',
                    'heGui',
                    'piLiang',
                  ] as const
                ).map((step) => (
                  <li key={step} {...scope('a3e01736')}>
                    {p(`jiaoCheng.bu.${step}.ming`)}
                  </li>
                ))}
              </ol>
              <p className='sptg-alk-xiaohao' {...scope('a3e01736')}>
                {p('jiaoCheng.ka.xiaoHao', { x: measurement.format(0.1705) })}
              </p>
              <Button
                className='sptg-zhuanniu sptg-zhuanniu--kuan'
                onClick={openTutorial}
                {...scope('a3e01736')}
              >
                <BookOpen size={15} strokeWidth={1.5} absoluteStrokeWidth />
                {p('jiaoCheng.ka.kanJiaoCheng')}
              </Button>
            </section>
          </div>
        )}
      </div>
      {props.onOpenHistory && (
        <footer className='sptg-jgl-lishi' {...resultScope}>
          <div className='sptg-jgl-lishi-tou' {...resultScope}>
            <strong>{p('jieGuo.liShiRenWu')}</strong>
            <Button variant='ghost' onClick={props.onOpenHistory}>
              {p('jieGuo.chaKanQuanBu')}
              <ChevronRight size={13} strokeWidth={1.5} absoluteStrokeWidth />
            </Button>
          </div>
        </footer>
      )}
    </aside>
  )
  return (
    <div className='gs-yemian sptg-yemian source-product-studio' {...root}>
      <div className='sptg-diguang' aria-hidden {...root} />
      <header className='sptg-dl' {...header}>
        <div className='sptg-dl-zuo' {...header}>
          <span className='sptg-dl-biao' {...header}>
            <img src={`${ART}logo.webp`} alt='' aria-hidden {...header} />
          </span>
          <h1 className='sptg-dl-ming' {...header}>
            {p('dingLan.biaoTi')}
          </h1>
          <span className='sptg-dl-fen' aria-hidden {...header} />
          <p className='sptg-dl-fu' {...header}>
            {p('dingLan.fuBiaoTi')}
          </p>
        </div>
        <nav className='sptg-dl-you' {...header}>
          {(
            [
              { key: 'jiaoCheng', Icon: BookOpen, action: openTutorial },
              {
                key: 'shangPinKu',
                Icon: Package,
                action: () => setModal('products'),
              },
              {
                key: 'woDeMoBan',
                Icon: LayoutTemplate,
                action: () => setModal('templates'),
              },
            ] as const
          ).map((item) => (
            <Button
              key={item.key}
              variant='ghost'
              className={`sptg-dl-anniu ${item.key === 'jiaoCheng' ? 'is-jiaocheng' : ''}`}
              onClick={item.action}
              {...header}
            >
              <item.Icon
                size={16}
                strokeWidth={1.5}
                absoluteStrokeWidth
                {...header}
              />
              <span {...header}>{p(`dingLan.${item.key}`)}</span>
            </Button>
          ))}
          <Button
            variant='ghost'
            className='sptg-dl-anniu'
            disabled={!props.onOpenHistory}
            onClick={props.onOpenHistory}
            {...header}
          >
            <History
              size={16}
              {...header}
              strokeWidth={1.5}
              absoluteStrokeWidth
            />
            <span {...header}>{p('dingLan.liShi')}</span>
          </Button>
        </nav>
      </header>
      <div className='sptg-zhuti' {...root}>
        <aside className='sptg-ka sptg-gjl' {...toolsScope}>
          <h2 className='sptg-gjl-tou' {...toolsScope}>
            {p('gongJu.lieBiao')}
          </h2>
          <div className='sptg-gjl-lie' {...toolsScope}>
            {PRODUCT_TOOLS.map((value, index) => {
              const ToolIcon = TOOL_ICONS[value]
              return (
                <Button
                  key={value}
                  variant='ghost'
                  className={`sptg-gjl-ka sptg-jinchang ${tab === 'workspace' && tool === value ? 'is-xuan' : ''}`}
                  style={{ animationDelay: `${index * 40}ms` }}
                  aria-pressed={tab === 'workspace' && tool === value}
                  aria-label={p(`gongJu.${value}.ming`)}
                  disabled={busy}
                  onClick={() => switchTool(value)}
                  {...toolsScope}
                >
                  <span className='sptg-gjl-tubiao' {...toolsScope}>
                    <ToolIcon
                      size={22}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                      {...toolsScope}
                    />
                  </span>
                  <span className='sptg-gjl-wen' {...toolsScope}>
                    <strong {...toolsScope}>{p(`gongJu.${value}.ming`)}</strong>
                    <em {...toolsScope}>{p(`gongJu.${value}.miaoShu`)}</em>
                  </span>
                  <ChevronRight
                    size={15}
                    className='sptg-gjl-jian'
                    {...toolsScope}
                    strokeWidth={1.5}
                    absoluteStrokeWidth
                  />
                </Button>
              )
            })}
          </div>
          <div className='sptg-gjl-di' {...toolsScope}>
            {(
              [
                { tab: 'batch', key: 'piLiang', Icon: Layers },
                { tab: 'compliance', key: 'heGui', Icon: ShieldCheck },
              ] as const
            ).map((item) => (
              <Button
                key={item.tab}
                variant='ghost'
                className={`sptg-gjl-ru ${tab === item.tab ? 'is-xuan' : ''}`}
                aria-pressed={tab === item.tab}
                disabled={busy}
                onClick={() => props.patch({ tab: item.tab })}
                {...toolsScope}
              >
                <item.Icon size={17} {...toolsScope} />
                <span {...toolsScope}>{p(`gongJu.${item.key}`)}</span>
              </Button>
            ))}
          </div>
        </aside>
        <main className='sptg-shitu' {...root}>
          {tab === 'workspace' && (
            <div className='sptg-gzt' {...workspace}>
              <div className='sptg-gzt-zhong' {...workspace}>
                <section className='sptg-ka sptg-gzt-shang' {...workspace}>
                  <section className='sptg-spt' {...product}>
                    <header className='sptg-spt-tou' {...product}>
                      <h3 className='sptg-biaoti' {...product}>
                        <span className='sptg-xuhao' {...product}>
                          1
                        </span>
                        {p('gongZuoTai.xuanShangPin')}
                      </h3>
                      <Button
                        variant='ghost'
                        className='gs-anniu gs-anniu--xiao gs-anniu--wei'
                        onClick={() => setModal('products')}
                        {...product}
                      >
                        <Package
                          size={14}
                          {...product}
                          strokeWidth={1.5}
                          absoluteStrokeWidth
                        />
                        {p('gongZuoTai.congShangPinKu')}
                      </Button>
                    </header>
                    {productCards()}
                  </section>
                  {tool === 'scene' || tool === 'model' ? (
                    <section className='sptg-mbw' {...templateGrid}>
                      <header className='sptg-mbw-tou' {...templateGrid}>
                        <h3 className='sptg-biaoti' {...templateGrid}>
                          <span className='sptg-xuhao' {...templateGrid}>
                            2
                          </span>
                          {p('gongZuoTai.changJingMoBan')}
                        </h3>
                        <p {...templateGrid}>{p(`gongJu.${tool}.shuoMing`)}</p>
                      </header>
                      {tool === 'model' && (
                        <div
                          className='sptg-mbw-hang sptg-jinchang'
                          {...templateGrid}
                        >
                          <span className='sptg-mbw-biaoqian' {...templateGrid}>
                            {p('renShe.biaoTi')}
                          </span>
                          {personas}
                        </div>
                      )}
                      {templateList}
                    </section>
                  ) : (
                    <div
                      className='sptg-gzt-shuoming sptg-jinchang'
                      {...workspace}
                    >
                      <span className='sptg-gzt-shuoming-tubiao' {...workspace}>
                        <Icon size={30} {...workspace} />
                      </span>
                      <strong {...workspace}>{p(`gongJu.${tool}.ming`)}</strong>
                      <p {...workspace}>{p(`gongJu.${tool}.shuoMing`)}</p>
                      <ul {...workspace}>
                        {(['yaoDian1', 'yaoDian2'] as const).map((key) => (
                          <li key={key} {...workspace}>
                            <Check
                              size={14}
                              {...workspace}
                              strokeWidth={1.5}
                              absoluteStrokeWidth
                            />
                            {p(`gongJu.${tool}.${key}`)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
                <section className='sptg-ka sptg-scl' {...composer}>
                  <div className='sptg-scl-tishici' {...composer}>
                    <Textarea
                      className='sptg-scl-shuru gs-gundong'
                      rows={1}
                      maxLength={1000}
                      aria-label={p('gongZuoTai.tiShiCi')}
                      placeholder={p(`gongZuoTai.tiShiCiZhanWei.${tool}`)}
                      value={String(f.prompt || '')}
                      disabled={busy}
                      onChange={(event) => {
                        props.field('prompt', event.target.value)
                        event.target.style.height = 'auto'
                        event.target.style.height = `${Math.min(event.target.scrollHeight, 96)}px`
                      }}
                      onKeyDown={(event) => {
                        if (
                          event.key === 'Enter' &&
                          (event.ctrlKey || event.metaKey) &&
                          !event.nativeEvent.isComposing
                        ) {
                          event.preventDefault()
                          generate()
                        }
                      }}
                      {...composer}
                    />
                  </div>
                  <div className='sptg-scl-xiang' {...composer}>
                    <div className='sptg-scl-zu' {...composer}>
                      <span className='sptg-scl-ming' {...composer}>
                        {p('gongZuoTai.biLi')}
                      </span>
                      {ratios}
                    </div>
                    <label className='sptg-scl-zu' {...composer}>
                      <span className='sptg-scl-ming' {...composer}>
                        {p('gongZuoTai.zhangShu')}
                      </span>
                      <NativeSelect
                        aria-label={p('gongZuoTai.zhangShu')}
                        value={count}
                        disabled={busy}
                        onChange={(event) =>
                          props.field('count', Number(event.target.value))
                        }
                      >
                        {[1, 2, 3, 4].map((value) => (
                          <NativeSelectOption key={value} value={value}>
                            {p('gongZuoTai.zhangShuXiang', { n: value })}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </label>
                    <div className='sptg-scl-zu' {...composer}>
                      <span className='sptg-scl-ming' {...composer}>
                        {p('gongZuoTai.moXing')}
                      </span>
                      {modelSelect}
                    </div>
                    <div className='sptg-scl-zu' {...composer}>
                      <span className='sptg-scl-ming' {...composer}>
                        {p('gongZuoTai.quDao')}
                      </span>
                      {channelSelect}
                    </div>
                  </div>
                  <div className='sptg-scl-you' {...composer}>
                    <Button
                      className='sptg-zhuanniu sptg-scl-anniu'
                      disabled={busy}
                      aria-busy={busy}
                      onClick={generate}
                      {...composer}
                    >
                      {busy ? (
                        <LoaderCircle
                          size={17}
                          className='sptg-zhuan'
                          strokeWidth={1.5}
                          absoluteStrokeWidth
                        />
                      ) : (
                        <Sparkles
                          size={17}
                          strokeWidth={1.5}
                          absoluteStrokeWidth
                        />
                      )}
                      {p(
                        busy
                          ? 'gongZuoTai.tiJiaoZhong'
                          : 'gongZuoTai.shengCheng'
                      )}
                    </Button>
                  </div>
                  <p className='source-product-note'>
                    {t('productStudio.localNote')}
                  </p>
                </section>
              </div>
              {results}
            </div>
          )}
          {tab === 'batch' && (
            <div className='sptg-pl' {...batchScope}>
              <section className='sptg-ka sptg-pl-zuo' {...batchScope}>
                <h3 className='sptg-biaoti' {...batchScope}>
                  <Box size={18} strokeWidth={1.5} absoluteStrokeWidth />
                  {p('shangPin.ku')}
                </h3>
                <Input
                  aria-label={p('shangPin.souSuoZhanWei')}
                  placeholder={p('shangPin.souSuoZhanWei')}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                {productCards(true)}
                {!records.length &&
                  renderEmpty(p('shangPin.kong'), p('shangPin.kongMiaoShu'))}
                <footer className='sptg-pl-di' {...batchScope}>
                  <span
                    className={`sptg-pl-yixuan ${chosenIds.length ? 'is-you' : ''}`}
                    {...batchScope}
                  >
                    {p('piLiang.yiXuan', { n: chosenIds.length })}
                  </span>
                  <Button
                    variant='ghost'
                    disabled={busy || !records.length}
                    onClick={() =>
                      props.field(
                        'productBatchIds',
                        JSON.stringify(
                          records.slice(0, 50).map((record) => record.id)
                        )
                      )
                    }
                  >
                    {p('piLiang.quanXuan')}
                  </Button>
                  <Button
                    variant='ghost'
                    disabled={busy || !chosenIds.length}
                    onClick={() => props.field('productBatchIds', '[]')}
                  >
                    {p('piLiang.qingKong')}
                  </Button>
                  <em {...batchScope}>
                    {p('piLiang.xuanZeShuoMing', { shao: 2, duo: 50 })}
                  </em>
                  <Button
                    variant='ghost'
                    disabled={busy}
                    onClick={props.onOpenUpload}
                  >
                    <CloudUpload
                      size={17}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                    />
                    {p('heGui.shangChuan')}
                  </Button>
                </footer>
              </section>
              <aside className='sptg-ka sptg-pl-you gs-gundong' {...batchScope}>
                <section className='sptg-plsz' {...batchSettings}>
                  <h3 className='sptg-biaoti' {...batchSettings}>
                    <Settings2
                      size={18}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                    />
                    {p('piLiang.sheZhi')}
                  </h3>
                  <div className='sptg-plsz-zu' {...batchSettings}>
                    <span className='sptg-plsz-ming' {...batchSettings}>
                      {p('piLiang.gongJuXuanZe')}
                    </span>
                    <div
                      className='sptg-plsz-gongju'
                      role='group'
                      aria-label={p('piLiang.gongJuXuanZe')}
                      {...batchSettings}
                    >
                      {PRODUCT_TOOLS.map((value) => {
                        const ToolIcon = TOOL_ICONS[value]
                        return (
                          <Button
                            key={value}
                            variant='ghost'
                            className={tool === value ? 'is-xuan' : ''}
                            disabled={busy}
                            aria-pressed={tool === value}
                            onClick={() => props.field('tool', value)}
                            {...batchSettings}
                          >
                            <ToolIcon size={19} />
                            <span {...batchSettings}>
                              {p(`gongJu.${value}.ming`)}
                            </span>
                          </Button>
                        )
                      })}
                    </div>
                  </div>
                  {(tool === 'scene' || tool === 'model') && (
                    <div className='sptg-plsz-zu' {...batchSettings}>
                      <span className='sptg-plsz-ming' {...batchSettings}>
                        {p('piLiang.yiXuanMoBan')}
                      </span>
                      {templateList}
                    </div>
                  )}
                  {tool === 'model' && personas}
                  <label className='sptg-plsz-zu' {...batchSettings}>
                    <span className='sptg-plsz-ming' {...batchSettings}>
                      {p('piLiang.tiShiCi')}
                    </span>
                    <Textarea
                      className='gs-shuru gs-gundong'
                      rows={2}
                      maxLength={1000}
                      value={String(f.prompt || '')}
                      disabled={busy}
                      onChange={(event) =>
                        props.field('prompt', event.target.value)
                      }
                      {...batchSettings}
                    />
                  </label>
                  <div className='sptg-plsz-biao' {...batchSettings}>
                    <span>{p('piLiang.biLi')}</span>
                    {ratios}
                    <label>
                      {p('piLiang.meiGeZhangShu')}
                      <NativeSelect
                        value={batchCount}
                        disabled={busy}
                        onChange={(event) =>
                          props.field('batchCount', Number(event.target.value))
                        }
                      >
                        {[1, 2, 3, 4].map((value) => (
                          <NativeSelectOption key={value} value={value}>
                            {value}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </label>
                    <span>{p('piLiang.moXing')}</span>
                    {modelSelect}
                    <span>{p('piLiang.quDao')}</span>
                    {channelSelect}
                  </div>
                  <div
                    className={`sptg-plsz-huizong ${chosenIds.length * batchCount > 100 ? 'is-chao' : ''}`}
                    {...batchSettings}
                  >
                    <Layers size={17} strokeWidth={1.5} absoluteStrokeWidth />
                    <span>
                      {p('piLiang.huiZong', {
                        n: chosenIds.length,
                        m: batchCount,
                        k: chosenIds.length * batchCount,
                      })}
                    </span>
                    {chosenIds.length * batchCount > 100 && (
                      <em>{p('piLiang.chaoXian', { n: 100 })}</em>
                    )}
                  </div>
                  <Button
                    className='sptg-zhuanniu sptg-zhuanniu--kuan'
                    disabled={busy || chosenIds.length * batchCount > 100}
                    aria-busy={busy}
                    onClick={generate}
                    {...batchSettings}
                  >
                    {p(busy ? 'piLiang.tiJiaoZhong' : 'piLiang.kaiShi')}
                  </Button>
                  <p className='source-product-note'>
                    {t('productStudio.localNote')}
                  </p>
                </section>
              </aside>
            </div>
          )}
          {tab === 'compliance' && (
            <div className='sptg-hg' {...compliance}>
              <section className='sptg-ka sptg-hg-zuo' {...compliance}>
                <div
                  className='sptg-hg-pingtai sptg-henggun'
                  role='group'
                  aria-label={p('heGui.pingTai')}
                  {...compliance}
                >
                  {PRODUCT_PLATFORMS.map((platform) => (
                    <Button
                      key={platform}
                      variant='ghost'
                      className={`sptg-qiepian sptg-hg-qiepian ${(f.productPlatform || 'taotian') === platform ? 'is-xuan' : ''}`}
                      aria-pressed={
                        (f.productPlatform || 'taotian') === platform
                      }
                      disabled={busy}
                      onClick={() => props.field('productPlatform', platform)}
                      {...compliance}
                    >
                      {p(`pingTai.${platform}`)}
                    </Button>
                  ))}
                </div>
                <p className='sptg-hg-yaoqiu' {...compliance}>
                  {t('productStudio.checkNote')}
                </p>
                <div className='sptg-tpq' {...scope('1d28fcfa')}>
                  {checkedUrl ? (
                    <div className='sptg-tpq-kuang' {...scope('1d28fcfa')}>
                      <img
                        src={checkedUrl}
                        alt={p('heGui.xuanTu')}
                        ref={checkImage}
                        onLoad={(event) => {
                          if (
                            event.currentTarget.naturalWidth &&
                            event.currentTarget.naturalHeight
                          ) {
                            setCheckReadyFor(checkedUrl)
                          }
                        }}
                        onError={() => setCheckReadyFor('')}
                        {...scope('1d28fcfa')}
                      />
                    </div>
                  ) : (
                    renderEmpty(p('heGui.xuanTu'), p('heGui.kongMiaoShu'))
                  )}
                </div>
                <div className='sptg-hg-anniu' {...compliance}>
                  <Button
                    variant='ghost'
                    className='sptg-hg-ru'
                    disabled={busy}
                    onClick={props.onOpenUpload}
                    {...compliance}
                  >
                    <CloudUpload
                      size={17}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                    />
                    {p('heGui.shangChuan')}
                  </Button>
                  <Button
                    variant='ghost'
                    className='sptg-hg-ru'
                    onClick={props.onOpenAssets}
                    {...compliance}
                  >
                    <Images size={17} strokeWidth={1.5} absoluteStrokeWidth />
                    {p('heGui.congZuoPinKu')}
                  </Button>
                </div>
              </section>
              <aside
                className='sptg-ka sptg-jcb sptg-hg-you'
                {...reportScope}
                {...compliance}
              >
                <h3 className='sptg-biaoti sptg-jcb-tou' {...reportScope}>
                  <Sparkles size={17} strokeWidth={1.5} absoluteStrokeWidth />
                  {p('heGui.baoGao')}
                </h3>
                <div className='sptg-jcb-gun gs-gundong' {...reportScope}>
                  {activeCheck ? (
                    <>
                      <p>{t('productStudio.checkNote')}</p>
                      <div className='sptg-jcb-biaotou' {...reportScope}>
                        <span>{p('heGui.lieTou.xiang')}</span>
                        <span>{p('heGui.lieTou.shiCe')}</span>
                        <span>{p('heGui.lieTou.jianYi')}</span>
                      </div>
                      {(
                        [
                          {
                            key: 'chicun',
                            value: `${n(activeCheck.width)} × ${n(activeCheck.height)}`,
                          },
                          {
                            key: 'bili',
                            value: measurement.format(
                              activeCheck.width /
                                Math.max(1, activeCheck.height)
                            ),
                          },
                          {
                            key: 'geshi',
                            value:
                              (checkedUrl === source?.url
                                ? source.mime
                                : props.state.outputs.find(
                                    (output) => output.url === checkedUrl
                                  )?.mime) || '—',
                          },
                        ] as const
                      ).map((item) => (
                        <div
                          key={item.key}
                          className='sptg-jcb-hang is-canKao'
                          {...reportScope}
                        >
                          <span className='sptg-jcb-xiang' {...reportScope}>
                            {p(`heGui.xiang.${item.key}`)}
                          </span>
                          <span className='sptg-jcb-zhi' {...reportScope}>
                            {item.value}
                          </span>
                          <span className='sptg-jcb-jianyi' {...reportScope}>
                            {p('heGui.zhuangTai.canKao')}
                          </span>
                        </div>
                      ))}
                    </>
                  ) : (
                    renderEmpty(p('heGui.kong'), p('heGui.kongMiaoShu'))
                  )}
                  {checkedUrl && (
                    <Button
                      className='sptg-zhuanniu'
                      disabled={checkReadyFor !== checkedUrl}
                      onClick={() => {
                        const image = checkImage.current
                        if (
                          !image ||
                          (image.currentSrc || image.src) !==
                            new URL(checkedUrl, document.baseURI).href
                        ) {
                          return
                        }
                        if (image?.naturalWidth && image.naturalHeight) {
                          setCheck({
                            identity: `${checkedUrl}|${String(f.productPlatform || 'taotian')}`,
                            width: image.naturalWidth,
                            height: image.naturalHeight,
                          })
                        }
                      }}
                    >
                      {p('heGui.kaiShiJianCe')}
                    </Button>
                  )}
                </div>
              </aside>
            </div>
          )}
          {error && (
            <p role='alert' className='source-product-error'>
              {error}
            </p>
          )}
        </main>
      </div>
      <Dialog
        contentClassName='source-agent-host source-product-modal sptg-yemian'
        open={modal === 'products'}
        onOpenChange={(open) => !open && setModal('')}
        title={p('shangPin.ku')}
        description={t('productStudio.libraryNote')}
        footer={
          <>
            <Button disabled={busy} onClick={newProduct}>
              <Plus size={16} strokeWidth={1.5} absoluteStrokeWidth />
              {p('shangPin.xinJian')}
            </Button>
            <Button variant='outline' onClick={props.onOpenAssets}>
              {p('heGui.congZuoPinKu')}
            </Button>
          </>
        }
      >
        <Input
          aria-label={p('shangPin.souSuoZhanWei')}
          placeholder={p('shangPin.souSuoZhanWei')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {productCards()}
        {!records.length &&
          renderEmpty(p('shangPin.kong'), p('shangPin.kongMiaoShu'))}
      </Dialog>
      <Dialog
        contentClassName='source-agent-host source-product-modal sptg-yemian'
        open={!!productDraft}
        onOpenChange={(open) => !open && setProductDraft(null)}
        title={p(productDraft?.id ? 'shangPin.bianJi' : 'shangPin.xinJian')}
        description={t('productStudio.libraryNote')}
        footer={
          <Button
            disabled={
              busy ||
              !productDraft?.name.trim() ||
              !productDraft.assetIds.length
            }
            onClick={saveProduct}
          >
            {p('tongYong.baoCun')}
          </Button>
        }
      >
        {productDraft && (
          <div className='sptg-spb' {...scope('82ed0ca2')}>
            <label className='sptg-spb-xiang' {...scope('82ed0ca2')}>
              <span className='sptg-spb-ming' {...scope('82ed0ca2')}>
                {p('shangPin.mingCheng')}
              </span>
              <Input
                className='gs-shuru'
                maxLength={60}
                value={productDraft.name}
                disabled={busy}
                onChange={(event) =>
                  setProductDraft({ ...productDraft, name: event.target.value })
                }
                {...scope('82ed0ca2')}
              />
            </label>
            <label className='sptg-spb-xiang' {...scope('82ed0ca2')}>
              <span className='sptg-spb-ming' {...scope('82ed0ca2')}>
                {p('shangPin.leiMu')}
              </span>
              <NativeSelect
                value={productDraft.category}
                disabled={busy}
                onChange={(event) =>
                  setProductDraft({
                    ...productDraft,
                    category: event.target.value,
                  })
                }
              >
                {PRODUCT_CATEGORIES.map((category) => (
                  <NativeSelectOption key={category} value={category}>
                    {p(`leiMu.${category}`)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
            <label className='sptg-spb-xiang' {...scope('82ed0ca2')}>
              <span className='sptg-spb-ming' {...scope('82ed0ca2')}>
                {p('shangPin.maiDian')} {n(productDraft.sellingPoints.length)} /{' '}
                {n(500)}
              </span>
              <Textarea
                className='gs-shuru gs-gundong'
                rows={3}
                maxLength={500}
                value={productDraft.sellingPoints}
                disabled={busy}
                onChange={(event) =>
                  setProductDraft({
                    ...productDraft,
                    sellingPoints: event.target.value,
                  })
                }
                {...scope('82ed0ca2')}
              />
            </label>
            <div className='sptg-spb-xiang' {...scope('82ed0ca2')}>
              <span className='sptg-spb-ming' {...scope('82ed0ca2')}>
                {p('shangPin.tuPian')} {p('shangPin.tuPianShuoMing', { n: 8 })}
              </span>
              <div className='sptg-spb-tu' {...scope('82ed0ca2')}>
                {materials.map((material) => {
                  const id = productMaterialId(material),
                    index = productDraft.assetIds.indexOf(id)
                  return (
                    <div
                      key={id}
                      className={`sptg-spb-ge ${index === 0 ? 'is-zhu' : ''}`}
                      {...scope('82ed0ca2')}
                    >
                      <Button
                        variant='ghost'
                        aria-label={material.name}
                        aria-pressed={index >= 0}
                        disabled={
                          busy ||
                          (index < 0 && productDraft.assetIds.length >= 8)
                        }
                        onClick={() =>
                          setProductDraft({
                            ...productDraft,
                            assetIds:
                              index >= 0
                                ? productDraft.assetIds.filter(
                                    (value) => value !== id
                                  )
                                : [...productDraft.assetIds, id],
                          })
                        }
                      >
                        <img src={material.url} alt='' {...scope('82ed0ca2')} />
                      </Button>
                      {index === 0 && (
                        <span className='sptg-spb-zhu' {...scope('82ed0ca2')}>
                          {p('shangPin.zhuTu')}
                        </span>
                      )}
                      {index > 0 && (
                        <Button
                          variant='ghost'
                          disabled={busy}
                          aria-label={p('shangPin.sheWeiZhuTu')}
                          onClick={() =>
                            setProductDraft({
                              ...productDraft,
                              assetIds: [
                                id,
                                ...productDraft.assetIds.filter(
                                  (value) => value !== id
                                ),
                              ],
                            })
                          }
                        >
                          {p('shangPin.sheWeiZhuTu')}
                        </Button>
                      )}
                    </div>
                  )
                })}
                <Button
                  variant='ghost'
                  className='sptg-spb-jia'
                  disabled={busy}
                  onClick={props.onOpenUpload}
                  {...scope('82ed0ca2')}
                >
                  <CloudUpload
                    size={20}
                    strokeWidth={1.5}
                    absoluteStrokeWidth
                  />
                  {p('gongZuoTai.shangChuanZhanTie')}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Dialog>
      <Dialog
        contentClassName='source-agent-host source-product-modal sptg-yemian'
        open={modal === 'templates'}
        onOpenChange={(open) => !open && setModal('')}
        title={p('moBan.woDe')}
        description={t('productStudio.templatesNote')}
        footer={
          <Button disabled={busy} onClick={openNewTemplate}>
            <Plus size={16} strokeWidth={1.5} absoluteStrokeWidth />
            {p('moBan.xinJian')}
          </Button>
        }
      >
        <div className='sptg-wmb-lie' {...scope('b12cabc3')}>
          {templates.map((item) => (
            <div key={item.id} className='sptg-wmb-tu' {...scope('b12cabc3')}>
              <strong>{item.name}</strong>
              <p>{item.prompt}</p>
              <Button
                variant='ghost'
                disabled={busy}
                onClick={() => setTemplateDraft(item)}
              >
                {p('tongYong.bianJi')}
              </Button>
              <Button
                variant='ghost'
                disabled={busy}
                onClick={() => setDeleteTemplate(item.id)}
                aria-label={p('moBan.shanChuBiaoTi')}
              >
                <Trash2 size={15} strokeWidth={1.5} absoluteStrokeWidth />
              </Button>
            </div>
          ))}
        </div>
        {!templates.length &&
          renderEmpty(p('moBan.kong'), p('moBan.kongMiaoShu'))}
      </Dialog>
      <Dialog
        contentClassName='source-agent-host source-product-modal sptg-yemian'
        open={!!templateDraft}
        onOpenChange={(open) => !open && setTemplateDraft(null)}
        title={p(
          templateDraft &&
            templates.some((item) => item.id === templateDraft.id)
            ? 'moBan.bianJi'
            : 'moBan.xinJian'
        )}
        description={t('productStudio.templatesNote')}
        disableOutsideClose
        footer={
          <>
            <Button className='gs-anniu' onClick={() => setTemplateDraft(null)}>
              {p('tongYong.fanHui')}
            </Button>
            <Button
              className='gs-anniu gs-anniu--zhu'
              disabled={
                busy ||
                !templateDraft?.name.trim() ||
                !templateDraft.prompt.trim() ||
                !templateDraft.tools.length
              }
              onClick={saveTemplate}
            >
              {p('tongYong.baoCun')}
            </Button>
          </>
        }
      >
        {templateDraft && (
          <div className='sptg-wmb-biaodan' {...scope('b12cabc3')}>
            <div className='sptg-wmb-zuo' {...scope('b12cabc3')}>
              <span className='sptg-wmb-ming' {...scope('b12cabc3')}>
                {p('moBan.fengMian')}
              </span>
              <Button
                variant='ghost'
                className='sptg-wmb-fengmian'
                aria-label={p('moBan.fengMianShuoMing')}
                disabled={busy}
                onClick={() => setCoverPicker(true)}
                {...scope('b12cabc3')}
              >
                {materials.some(
                  (item) => productMaterialId(item) === templateDraft.coverId
                ) ? (
                  <img
                    src={
                      materials.find(
                        (item) =>
                          productMaterialId(item) === templateDraft.coverId
                      )?.url
                    }
                    alt=''
                    {...scope('b12cabc3')}
                  />
                ) : (
                  <span
                    className='sptg-wmb-fengmian-kong'
                    {...scope('b12cabc3')}
                  >
                    <ImagePlus
                      size={22}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                      {...scope('b12cabc3')}
                    />
                    <em {...scope('b12cabc3')}>
                      {p('moBan.fengMianShuoMing')}
                    </em>
                  </span>
                )}
              </Button>
              {templateDraft.coverId && (
                <Button
                  variant='ghost'
                  className='gs-anniu gs-anniu--xiao gs-anniu--wei'
                  disabled={busy}
                  onClick={() =>
                    setTemplateDraft({ ...templateDraft, coverId: undefined })
                  }
                >
                  <Trash2 size={13} strokeWidth={1.5} absoluteStrokeWidth />
                  {p('moBan.yiChuFengMian')}
                </Button>
              )}
            </div>
            <div className='sptg-wmb-you' {...scope('b12cabc3')}>
              <label className='sptg-wmb-xiang' {...scope('b12cabc3')}>
                <span className='sptg-wmb-ming' {...scope('b12cabc3')}>
                  {p('moBan.mingCheng')}
                  <i aria-hidden>*</i>
                </span>
                <Input
                  className='gs-shuru'
                  maxLength={30}
                  placeholder={p('moBan.mingChengZhanWei')}
                  value={templateDraft.name}
                  disabled={busy}
                  onChange={(event) =>
                    setTemplateDraft({
                      ...templateDraft,
                      name: event.target.value,
                    })
                  }
                />
              </label>
              <div className='sptg-wmb-xiang' {...scope('b12cabc3')}>
                <span className='sptg-wmb-ming' {...scope('b12cabc3')}>
                  {p('moBan.shiYongGongJu')}
                  <i aria-hidden>*</i>
                </span>
                <div
                  className='sptg-wmb-gongju'
                  role='group'
                  aria-label={p('moBan.shiYongGongJu')}
                  {...scope('b12cabc3')}
                >
                  {(['scene', 'model'] as const).map((value) => (
                    <Button
                      key={value}
                      variant='ghost'
                      className={`sptg-qiepian ${templateDraft.tools.includes(value) ? 'is-xuan' : ''}`}
                      aria-pressed={templateDraft.tools.includes(value)}
                      disabled={busy}
                      onClick={() =>
                        setTemplateDraft({
                          ...templateDraft,
                          tools: templateDraft.tools.includes(value)
                            ? templateDraft.tools.filter(
                                (tool) => tool !== value
                              )
                            : [...templateDraft.tools, value],
                        })
                      }
                      {...scope('b12cabc3')}
                    >
                      {p(`gongJu.${value}.ming`)}
                    </Button>
                  ))}
                </div>
              </div>
              <label className='sptg-wmb-xiang' {...scope('b12cabc3')}>
                <span className='sptg-wmb-ming' {...scope('b12cabc3')}>
                  {p('moBan.tiShiCi')}
                  <i aria-hidden>*</i>
                  <em aria-hidden>
                    {n([...templateDraft.prompt].length)} / {n(1000)}
                  </em>
                </span>
                <Textarea
                  className='gs-shuru gs-gundong'
                  maxLength={1000}
                  rows={7}
                  placeholder={p('moBan.tiShiCiZhanWei')}
                  value={templateDraft.prompt}
                  disabled={busy}
                  onChange={(event) =>
                    setTemplateDraft({
                      ...templateDraft,
                      prompt: event.target.value,
                    })
                  }
                />
              </label>
            </div>
          </div>
        )}
      </Dialog>
      <Dialog
        contentClassName='source-agent-host source-product-modal sptg-yemian'
        open={coverPicker && !!templateDraft}
        onOpenChange={setCoverPicker}
        title={p('moBan.fengMian')}
        description={t('productStudio.libraryNote')}
        size='zhong'
        footer={
          <Button
            className='gs-anniu'
            disabled={busy}
            onClick={props.onOpenUpload}
          >
            {p('heGui.shangChuan')}
          </Button>
        }
      >
        <div className='sptg-spb-tulie' {...scope('82ed0ca2')}>
          {materials.map((item) => (
            <Button
              key={productMaterialId(item)}
              variant='ghost'
              className='sptg-spb-tu'
              aria-label={item.name}
              disabled={busy}
              onClick={() => {
                if (!busy && templateDraft) {
                  setTemplateDraft({
                    ...templateDraft,
                    coverId: productMaterialId(item),
                  })
                  setCoverPicker(false)
                }
              }}
              {...scope('82ed0ca2')}
            >
              <img src={item.url} alt='' {...scope('82ed0ca2')} />
            </Button>
          ))}
        </div>
      </Dialog>
      <ConfirmDialog
        className='source-product-confirm'
        open={!!deleteTemplate}
        onOpenChange={(open) => !open && setDeleteTemplate('')}
        title={p('moBan.shanChuBiaoTi')}
        desc={p('moBan.shanChuQueRen', {
          ming:
            templates.find((item) => item.id === deleteTemplate)?.name || '',
        })}
        cancelBtnText={p('tongYong.quXiao')}
        confirmText={p('tongYong.shanChu')}
        disabled={busy}
        destructive
        handleConfirm={() => {
          if (!busy) {
            props.patch({
              form: {
                ...f,
                productTemplatesJSON: JSON.stringify(
                  templates.filter((item) => item.id !== deleteTemplate)
                ),
                productTemplate:
                  f.productTemplate === deleteTemplate
                    ? ''
                    : (f.productTemplate ?? ''),
              },
            })
            setDeleteTemplate('')
          }
        }}
      />
      <Dialog
        contentClassName='source-agent-host source-product-modal sptg-yemian'
        open={!!preview}
        onOpenChange={(open) => !open && setPreview('')}
        title={p('jieGuo.gongJuTiao.daTu')}
      >
        <img
          className='source-product-preview'
          src={preview || undefined}
          alt={p('jieGuo.biaoTi')}
        />
      </Dialog>
      <Dialog
        contentClassName='source-agent-host source-product-modal sptg-yemian'
        open={modal === 'tutorial'}
        onOpenChange={(open) => !open && setModal('')}
        title={p('jiaoCheng.biaoTi')}
        description={`${p('jiaoCheng.fuBiaoTi', { moXing: 'TT Image 2.5' })} ${t('productStudio.exampleNote')}`}
        size='chao'
        footer={
          <div className='sptg-jc-di' {...scope('44ec73ce')}>
            <span className='sptg-jc-zong' {...scope('44ec73ce')}>
              {p('jiaoCheng.huiZong', {
                n: 7,
                f: 3,
                x: measurement.format(0.1705),
              })}
            </span>
            <Button
              variant='ghost'
              className='gs-anniu gs-anniu--ci'
              disabled={tutorialStep === 0}
              onClick={() => showTutorialStep(tutorialStep - 1)}
              {...scope('44ec73ce')}
            >
              {p('jiaoCheng.shangYiBu')}
            </Button>
            {tutorialStep < TUTORIAL_STEPS.length - 1 ? (
              <Button
                className='sptg-zhuanniu'
                onClick={() => showTutorialStep(tutorialStep + 1)}
                {...scope('44ec73ce')}
              >
                {p('jiaoCheng.xiaYiBu')}
              </Button>
            ) : (
              <Button
                className='sptg-zhuanniu'
                onClick={() => {
                  setModal('')
                  props.patch({ tab: 'workspace' })
                }}
                {...scope('44ec73ce')}
              >
                {p('jiaoCheng.kaiShi')}
              </Button>
            )}
          </div>
        }
      >
        <div className='sptg-jc' {...scope('44ec73ce')}>
          <nav
            className='sptg-jc-dao gs-gundong'
            aria-label={p('jiaoCheng.biaoTi')}
            {...scope('44ec73ce')}
          >
            {TUTORIAL_STEPS.map((step, index) => (
              <Button
                key={step.key}
                variant='ghost'
                className={`${tutorialStep === index ? 'is-xuan' : ''} ${tutorialStep > index ? 'is-guo' : ''}`}
                aria-current={tutorialStep === index ? 'step' : undefined}
                onClick={() => showTutorialStep(index)}
                {...scope('44ec73ce')}
              >
                <span className='sptg-jc-hao' {...scope('44ec73ce')}>
                  {tutorialStep > index ? (
                    <Check
                      size={12}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                      {...scope('44ec73ce')}
                    />
                  ) : (
                    n(index + 1)
                  )}
                </span>
                <span className='sptg-jc-dao-wen' {...scope('44ec73ce')}>
                  <strong {...scope('44ec73ce')}>
                    {p(`jiaoCheng.bu.${step.key}.ming`)}
                  </strong>
                  <em {...scope('44ec73ce')}>
                    {p(`jiaoCheng.bu.${step.key}.fu`)}
                  </em>
                </span>
              </Button>
            ))}
          </nav>
          <section
            key={tutorialStep}
            className='sptg-jc-ti gs-gundong sptg-jinchang'
            {...scope('44ec73ce')}
          >
            <header className='sptg-jc-tou' {...scope('44ec73ce')}>
              <h3 {...scope('44ec73ce')}>
                {p(`jiaoCheng.bu.${tutorial.key}.ming`)}
              </h3>
              <p {...scope('44ec73ce')}>
                {p(`jiaoCheng.bu.${tutorial.key}.shuoMing`)}
              </p>
            </header>
            <figure className='sptg-jc-jietu' {...scope('44ec73ce')}>
              <Button
                variant='ghost'
                className='sptg-jc-jietu-tu'
                aria-label={p('jiaoCheng.fangDa')}
                onClick={() =>
                  setPreview(ART + tutorial.screens[tutorialScreen])
                }
                {...scope('44ec73ce')}
              >
                <img
                  src={ART + tutorial.screens[tutorialScreen]}
                  alt=''
                  loading='lazy'
                  {...scope('44ec73ce')}
                />
              </Button>
              {tutorial.screens.length > 1 && (
                <figcaption {...scope('44ec73ce')}>
                  {tutorial.screens.map((image, index) => (
                    <Button
                      key={image}
                      variant='ghost'
                      className={`sptg-qiepian sptg-qiepian--xian ${tutorialScreen === index ? 'is-xuan' : ''}`}
                      aria-pressed={tutorialScreen === index}
                      onClick={() => setTutorialScreen(index)}
                      {...scope('44ec73ce')}
                    >
                      {p(TUTORIAL_CAPTIONS[image])}
                    </Button>
                  ))}
                </figcaption>
              )}
            </figure>
            {tutorial.results.length > 0 && (
              <div className='sptg-jc-chengpin' {...scope('44ec73ce')}>
                <h4 {...scope('44ec73ce')}>{p('jiaoCheng.chengPin')}</h4>
                <div className='sptg-jc-chengpin-hang' {...scope('44ec73ce')}>
                  {tutorial.key !== 'piLiang' && (
                    <>
                      <Button
                        variant='ghost'
                        className='sptg-jc-tu is-yuan'
                        onClick={() => setPreview(`${ART}yuan_perfume.webp`)}
                        {...scope('44ec73ce')}
                      >
                        <img
                          src={`${ART}yuan_perfume.webp`}
                          alt=''
                          {...scope('44ec73ce')}
                        />
                        <span {...scope('44ec73ce')}>
                          {p('jiaoCheng.yuanTu')}
                        </span>
                      </Button>
                      <ArrowRight
                        size={18}
                        className='sptg-jc-jiantou'
                        strokeWidth={1.5}
                        absoluteStrokeWidth
                        {...scope('44ec73ce')}
                      />
                    </>
                  )}
                  {tutorial.results.map((image, index) => (
                    <Button
                      key={image}
                      variant='ghost'
                      className='sptg-jc-tu'
                      onClick={() => setPreview(ART + image)}
                      {...scope('44ec73ce')}
                    >
                      <img
                        src={ART + image}
                        alt=''
                        loading='lazy'
                        {...scope('44ec73ce')}
                      />
                      {tutorial.key === 'piLiang' && (
                        <span {...scope('44ec73ce')}>
                          {p(
                            `jiaoCheng.shangPin.${(['perfume', 'serum', 'sneaker', 'candle'] as const)[index] ?? 'perfume'}`
                          )}
                        </span>
                      )}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            {tutorial.key === 'heGui' && (
              <div className='sptg-jc-chengpin' {...scope('44ec73ce')}>
                <h4 {...scope('44ec73ce')}>{p('jiaoCheng.duiBi')}</h4>
                <div className='sptg-jc-chengpin-hang' {...scope('44ec73ce')}>
                  <Button
                    variant='ghost'
                    className='sptg-jc-tu is-bai'
                    onClick={() => setPreview(`${ART}baidi.webp`)}
                    {...scope('44ec73ce')}
                  >
                    <img
                      src={`${ART}baidi.webp`}
                      alt=''
                      {...scope('44ec73ce')}
                    />
                    <span className='is-jing' {...scope('44ec73ce')}>
                      {p('jiaoCheng.fen', { n: 85 })}
                    </span>
                  </Button>
                  <ArrowRight
                    size={18}
                    className='sptg-jc-jiantou'
                    strokeWidth={1.5}
                    absoluteStrokeWidth
                    {...scope('44ec73ce')}
                  />
                  <Button
                    variant='ghost'
                    className='sptg-jc-tu is-bai'
                    onClick={() => setPreview(`${ART}xiufu.webp`)}
                    {...scope('44ec73ce')}
                  >
                    <img
                      src={`${ART}xiufu.webp`}
                      alt=''
                      {...scope('44ec73ce')}
                    />
                    <span className='is-tong' {...scope('44ec73ce')}>
                      {p('jiaoCheng.fen', { n: 100 })}
                    </span>
                  </Button>
                </div>
              </div>
            )}
            {'count' in tutorial && (
              <dl className='sptg-jc-shice' {...scope('44ec73ce')}>
                <div {...scope('44ec73ce')}>
                  <dt {...scope('44ec73ce')}>
                    {p('jiaoCheng.shiCe.zhangShu')}
                  </dt>
                  <dd {...scope('44ec73ce')}>{n(tutorial.count)}</dd>
                </div>
                <div {...scope('44ec73ce')}>
                  <dt {...scope('44ec73ce')}>{p('jiaoCheng.shiCe.haoShi')}</dt>
                  <dd {...scope('44ec73ce')}>
                    {p('jiaoCheng.shiCe.miao', { n: tutorial.seconds })}
                  </dd>
                </div>
                <div {...scope('44ec73ce')}>
                  <dt {...scope('44ec73ce')}>{p('jiaoCheng.shiCe.xiaoHao')}</dt>
                  <dd {...scope('44ec73ce')}>
                    {measurement.format(tutorial.cost)}
                  </dd>
                </div>
              </dl>
            )}
            {'free' in tutorial && (
              <dl className='sptg-jc-shice' {...scope('44ec73ce')}>
                <div {...scope('44ec73ce')}>
                  <dt {...scope('44ec73ce')}>{p('jiaoCheng.shiCe.xiaoHao')}</dt>
                  <dd {...scope('44ec73ce')}>{p('jiaoCheng.shiCe.mianFei')}</dd>
                </div>
              </dl>
            )}
            <p className='sptg-jc-tishi' {...scope('44ec73ce')}>
              <ShieldCheck
                size={14}
                strokeWidth={1.5}
                absoluteStrokeWidth
                {...scope('44ec73ce')}
              />
              <span {...scope('44ec73ce')}>
                {p(`jiaoCheng.bu.${tutorial.key}.tiShi`)}
              </span>
            </p>
          </section>
        </div>
      </Dialog>
    </div>
  )
}
