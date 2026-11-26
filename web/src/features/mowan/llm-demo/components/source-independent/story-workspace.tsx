import { ArrowUp, ArrowDown, Split } from 'lucide-react'
import { useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import { MODELS } from '../../data/catalog'
import {
  storyDraft,
  stringList,
  type IndependentNode,
} from '../../data/source-independent-state'
import { independentKey } from '../../i18n/source-independent-messages'
import { newId } from '../../lib/format'
import { useDemoStore } from '../../store'
import { useT } from '../common'
import { independentScope as scope } from './source-scope'
import { StoryActions } from './source-story-actions'
import { StoryAssetDialog } from './source-story-asset-dialog'
import {
  storyBusy,
  reorderStoryShot,
  splitStoryShot,
  storySubtitleFile,
  useStoryText,
  type StoryWorkspaceProps,
} from './source-story-model'

import '../../source-story-original.css'
import '../../source-story-controls.css'

const TABS = ['script', 'characters', 'images', 'edit'] as const
const SHOT_OPTIONS = [
  ['camera', ['yuanJing', 'quanJing', 'zhongJing', 'jinJing', 'teXie']],
  [
    'angle',
    ['zhengMian', 'zuoCeMian', 'youCeMian', 'beiMian', 'fuPai', 'yangPai'],
  ],
  [
    'movement',
    [
      'guDing',
      'tuiJin',
      'laYuan',
      'zuoYi',
      'youYi',
      'huanRao',
      'genSui',
      'shangSheng',
      'shouChi',
    ],
  ],
] as const
const limited = (value: string, max: number) =>
  [...value].slice(0, max).join('')
export function StoryWorkspace(props: StoryWorkspaceProps) {
  return <StorySession key={props.ownerKey ?? props.id} {...props} />
}
function StorySession(raw: StoryWorkspaceProps) {
  const [viewTab, setViewTab] = useState('')
  const [viewShot, setViewShot] = useState('')
  const [viewAssetTab, setViewAssetTab] = useState('')
  const [creatingAsset, setCreatingAsset] = useState<
    'character' | 'scene' | 'prop'
  >()
  const live = useRef(raw)
  live.current = raw
  const busy = storyBusy(raw)
  const props: StoryWorkspaceProps = {
    ...raw,
    state: {
      ...raw.state,
      tab: viewTab || raw.state.tab,
      form: {
        ...raw.state.form,
        ...(viewShot ? { selectedShot: viewShot } : {}),
        ...(viewAssetTab ? { storyAssetTab: viewAssetTab } : {}),
      },
    },
    patch: (change) => {
      if (change.tab) setViewTab(change.tab)
      if (storyBusy(live.current)) return
      raw.patch(change)
    },
    field: (key, value) => {
      if (key === 'selectedShot') setViewShot(String(value))
      if (key === 'storyAssetTab') setViewAssetTab(String(value))
      if (!storyBusy(live.current)) raw.field(key, value)
    },
    onRequestGenerate: (kind) => {
      if (!storyBusy(live.current)) raw.onRequestGenerate(kind)
    },
  }
  const st = useStoryText()
  const [deleteNode, setDeleteNode] = useState<IndependentNode>()
  const { t, n } = useT(),
    f = props.state.form
  const assets = useDemoStore((state) => state.assets)
  const tab = TABS.find((value) => value === props.state.tab) ?? 'script'
  const root = scope(props.id, 'GuShiZhuanShiPin')
  const pageScopes = {
    script: 'JuBenYe',
    characters: 'JueSeYe',
    images: 'ShengTuYe',
    edit: 'BianJiYe',
  } as const
  const s = scope(props.id, pageScopes[tab])
  const shots = props.state.nodes.filter((node) => node.stage === 'story-shot')
  const characters = props.state.nodes.filter(
    (node) => node.stage === 'story-character'
  )
  const selected = shots.find((node) => node.id === f.selectedShot) ?? shots[0]
  const update = (id: string, change: Partial<IndependentNode>) =>
    props.patch({
      nodes: props.state.nodes.map((node) =>
        node.id === id ? { ...node, ...change } : node
      ),
    })
  const parameter = (node: IndependentNode, key: string, value: string) =>
    update(node.id, { params: { ...node.params, [key]: value } })
  const mediaUrl = (nodeId: string, kind: 'image' | 'video' | 'audio') => {
    const node = props.state.nodes.find((item) => item.id === nodeId)
    const assigned =
      kind === 'image'
        ? props.materials.find(
            (item) =>
              item.kind === 'image' &&
              (item.assetId ?? item.id) === node?.params?.assetId
          )
        : undefined
    if (assigned) return assigned.url
    const output = props.state.outputs.find(
      (item) => item.nodeId === nodeId && item.kind === kind
    )
    const asset = assets.find((item) => item.id === output?.assetId)
    const url = asset?.url ?? output?.url
    return url && (!url.startsWith('blob:') || asset?.url) ? url : undefined
  }
  const request = (
    kind: 'image' | 'video' | 'audio',
    node?: IndependentNode
  ) => {
    if (storyBusy(live.current)) return
    props.field('activeStage', node?.id ?? '')
    props.field('storyBatchIds', '[]')
    props.onRequestGenerate(kind)
  }
  const createDraft = () => {
    if (storyBusy(live.current)) return
    const nodes = storyDraft(String(f.prompt ?? '')).map(
      (part, index): IndependentNode => ({
        id: newId('story-shot'),
        stage: 'story-shot',
        kind: 'image',
        text: part.subtitle,
        x: 0,
        y: 0,
        params: {
          visual: part.visual,
          scene: String(index + 1),
          voiceRole: '',
          speed: '1',
          characters: '[]',
        },
      })
    )
    props.patch({
      nodes: [
        ...props.state.nodes.filter((node) => node.stage !== 'story-shot'),
        ...nodes,
      ],
      form: { ...f, storyStarted: true, selectedShot: nodes[0]?.id ?? '' },
      tab: 'script',
    })
  }
  const addAsset = (type: 'character' | 'scene' | 'prop') =>
    setCreatingAsset(type)
  const assetType =
    (['character', 'scene', 'prop'] as const).find(
      (value) => value === f.storyAssetTab
    ) ?? 'character'
  const selectedVideo = selected ? mediaUrl(selected.id, 'video') : undefined
  const selectedImage = selected ? mediaUrl(selected.id, 'image') : undefined
  const subtitleSizes = { xiao: 18, zhong: 24, da: 32, teDa: 40 } as const
  const subtitleSize =
    (['xiao', 'zhong', 'da', 'teDa'] as const).find(
      (value) => value === f.subtitleSize
    ) ?? 'zhong'
  const subtitleFonts = {
    moRen: 'sans-serif',
    heiTi: 'SimHei, sans-serif',
    songTi: 'SimSun, serif',
    yuanTi: 'YouYuan, sans-serif',
  } as const
  const subtitleFont =
    (['moRen', 'heiTi', 'songTi', 'yuanTi'] as const).find(
      (value) => value === f.subtitleFont
    ) ?? 'moRen'
  const settings = props.state.nodes.filter(
    (node) => node.stage === `story-${assetType}`
  )
  const confirmRemove = (node: IndependentNode) =>
    props.patch({
      nodes: props.state.nodes.filter((item) => item.id !== node.id),
      outputs: props.state.outputs.filter(
        (output) => output.nodeId !== node.id
      ),
    })
  const onNext = () =>
    props.patch({ tab: TABS[Math.min(TABS.length - 1, TABS.indexOf(tab) + 1)] })
  const empty = !f.storyStarted && !shots.length
  return (
    <div className='gs-yemian gs-zhuke independent-story' {...root}>
      <header className='gs-dinglan' {...scope(props.id, 'GongZuoTaiDingLan')}>
        <label className='gs-dinglan-mingzi'>
          <span>{t('ind.project')}</span>
          <Input
            disabled={busy}
            value={String(f.title ?? '')}
            maxLength={100}
            onChange={(event) => props.field('title', event.target.value)}
          />
        </label>
        <nav
          className='gs-buzhou gs-gundong'
          aria-label={t('ind.views')}
          {...scope(props.id, 'BuZhouTiao')}
        >
          {TABS.map((value, index) => (
            <Button
              disabled={false}
              key={value}
              className={`gs-buzhou-xiang ${tab === value ? 'is-dangqian is-daoda' : ''}`}
              aria-current={tab === value ? 'step' : undefined}
              onClick={() => props.patch({ tab: value })}
              {...scope(props.id, 'BuZhouTiao')}
            >
              <span
                className='gs-buzhou-yuan'
                {...scope(props.id, 'BuZhouTiao')}
              >
                {n(index + 1)}
              </span>
              <span {...scope(props.id, 'BuZhouTiao')}>
                {t(independentKey(`ind.tab.${value}`))}
              </span>
            </Button>
          ))}
        </nav>
      </header>
      {creatingAsset && (
        <StoryAssetDialog
          {...props}
          assetType={creatingAsset}
          onClose={() => setCreatingAsset(undefined)}
        />
      )}
      <p>{t('ind.storyDraftBoundary')}</p>
      <StoryActions
        {...raw}
        state={props.state}
        patch={props.patch}
        field={props.field}
        onRequestGenerate={props.onRequestGenerate}
        page={tab}
        deleteNode={deleteNode}
        onCancelDelete={() => setDeleteNode(undefined)}
        onConfirmDelete={(node) => {
          if (!storyBusy(live.current)) {
            confirmRemove(node)
            setDeleteNode(undefined)
          }
        }}
      />

      {empty && (
        <section
          className='gs-qishi independent-story-start'
          {...scope(props.id, 'QiShiYe')}
        >
          <label className='independent-field'>
            <span>{t('ind.story')}</span>
            <Textarea
              disabled={busy}
              className='gs-qishi-shuru'
              value={String(f.prompt ?? '')}
              onChange={(event) =>
                props.field('prompt', limited(event.target.value, 20000))
              }
              {...scope(props.id, 'QiShiYe')}
            />
          </label>
          <div className='independent-toolbar'>
            <Button
              disabled={busy || !String(f.prompt ?? '').trim()}
              onClick={createDraft}
            >
              {t('ind.storyStart')}
            </Button>
            <span>
              {n([...String(f.prompt ?? '')].length)} / {n(20000)}
            </span>
          </div>
        </section>
      )}
      <main className='gs-zhuke-neirong' {...root}>
        {tab === 'script' && (
          <section className='jby gs-gundong' {...s}>
            <header className='jby-tou' {...s}>
              <div className='jby-tou-zuo' {...s}>
                <h2 className='jby-biaoti' {...s}>
                  {t('ind.tab.script')}
                </h2>
                <p className='jby-tongji' {...s}>
                  {n(shots.length)} · {n(shots.length * 5)}s
                </p>
              </div>
              <div className='jby-tou-you' {...s}>
                <Button
                  variant='outline'
                  disabled={busy || !String(f.prompt ?? '').trim()}
                  onClick={createDraft}
                  {...s}
                >
                  {t('ind.storyStart')}
                </Button>
                <Button
                  disabled={busy || !shots.length}
                  onClick={onNext}
                  {...s}
                >
                  {t('ind.next')}
                </Button>
              </div>
            </header>
            <div className='jby-liebiao' {...s}>
              {shots.map((shot, index) => (
                <article
                  key={shot.id}
                  className='fjk'
                  {...scope(props.id, 'FenJingKa')}
                >
                  <header className='fjk-tou' {...scope(props.id, 'FenJingKa')}>
                    <strong>
                      {t('ind.shot')} {n(index + 1)}
                    </strong>
                    <label>
                      {t('ind.sceneNumber')}
                      <Input
                        disabled={busy}
                        type='number'
                        min={1}
                        value={shot.params?.scene ?? '1'}
                        onChange={(event) =>
                          parameter(shot, 'scene', event.target.value)
                        }
                      />
                    </label>
                  </header>
                  <label className='independent-field'>
                    <span>{t('ind.subtitle')}</span>
                    <Textarea
                      disabled={busy}
                      className='fjk-shuru gs-gundong'
                      value={shot.text}
                      onChange={(event) =>
                        update(shot.id, {
                          text: limited(event.target.value, 100),
                        })
                      }
                      {...scope(props.id, 'FenJingKa')}
                    />
                  </label>
                  <div
                    className='fjk-huamian-tou'
                    {...scope(props.id, 'FenJingKa')}
                  >
                    {t('ind.visualPrompt')}
                  </div>
                  <p>{shot.params?.visual}</p>
                  <div className='source-story-actions'>
                    <Button
                      disabled={busy || index === 0}
                      aria-label={st('story.up')}
                      onClick={() =>
                        props.patch({
                          nodes: reorderStoryShot(
                            props.state.nodes,
                            shot.id,
                            -1
                          ),
                        })
                      }
                    >
                      <ArrowUp size={14} />
                    </Button>
                    <Button
                      disabled={busy || index === shots.length - 1}
                      aria-label={st('story.down')}
                      onClick={() =>
                        props.patch({
                          nodes: reorderStoryShot(
                            props.state.nodes,
                            shot.id,
                            1
                          ),
                        })
                      }
                    >
                      <ArrowDown size={14} />
                    </Button>
                    <Button
                      disabled={busy || [...shot.text].length < 2}
                      onClick={() =>
                        props.patch({
                          nodes: splitStoryShot(
                            props.state.nodes,
                            shot.id,
                            newId('story-split')
                          ),
                        })
                      }
                    >
                      <Split size={14} />
                      {st('story.splitShot')}
                    </Button>
                  </div>
                  <Button
                    disabled={busy}
                    variant='ghost'
                    onClick={() => setDeleteNode(shot)}
                  >
                    {t('ind.delete')}
                  </Button>
                </article>
              ))}
            </div>
          </section>
        )}
        {tab === 'characters' && (
          <section className='jsy gs-gundong' {...s}>
            <header className='jsy-tou' {...s}>
              <div className='jsy-tab' role='tablist' {...s}>
                {(['character', 'scene', 'prop'] as const).map((type) => (
                  <Button
                    disabled={false}
                    key={type}
                    role='tab'
                    aria-selected={assetType === type}
                    className={`jsy-tab-xiang ${assetType === type ? 'is-dangqian' : ''}`}
                    onClick={() => props.field('storyAssetTab', type)}
                    {...s}
                  >
                    {t(independentKey(`ind.assetType.${type}`))}
                  </Button>
                ))}
              </div>
              <div className='jsy-tou-you' {...s}>
                <Button disabled={busy} onClick={() => addAsset(assetType)}>
                  {t('ind.add')}
                </Button>
                <Button disabled={busy || !shots.length} onClick={onNext}>
                  {t('ind.next')}
                </Button>
              </div>
            </header>
            <div className='jsy-wangge' {...s}>
              {settings.map((node) => {
                const c = scope(
                  props.id,
                  node.stage === 'story-character' ? 'JueSeKa' : 'SheDingKa'
                )
                const url = mediaUrl(node.id, 'image')
                return (
                  <article
                    key={node.id}
                    className='jsk independent-story-asset'
                    {...c}
                  >
                    <div className='jsk-datu' {...c}>
                      {url ? (
                        <img src={url} alt={node.text} {...c} />
                      ) : (
                        <p>{t('ind.waiting')}</p>
                      )}
                    </div>
                    <label className='independent-field' {...c}>
                      <span {...c}>{t('ind.characterName')}</span>
                      <Input
                        disabled={busy}
                        value={node.text}
                        onChange={(event) =>
                          update(node.id, {
                            text: limited(event.target.value, 30),
                          })
                        }
                        {...c}
                      />
                    </label>
                    <label className='independent-field' {...c}>
                      <span {...c}>{t('ind.characterPrompt')}</span>
                      <Textarea
                        disabled={busy}
                        className='gs-shuru jsk-sheji-tishici gs-gundong'
                        value={node.params?.visual ?? ''}
                        onChange={(event) =>
                          parameter(
                            node,
                            'visual',
                            limited(event.target.value, 1000)
                          )
                        }
                        {...c}
                      />
                    </label>
                    <label className='independent-field' {...c}>
                      <span {...c}>{t('ind.voiceName')}</span>
                      <Input
                        disabled={busy}
                        value={node.params?.voice ?? ''}
                        onChange={(event) =>
                          parameter(node, 'voice', event.target.value)
                        }
                        {...c}
                      />
                    </label>
                    <Button
                      disabled={
                        !node.text.trim() || !node.params?.visual?.trim()
                      }
                      onClick={() => request('image', node)}
                    >
                      {t('ind.generate')}
                    </Button>
                    <Button
                      disabled={busy}
                      variant='ghost'
                      onClick={() => setDeleteNode(node)}
                    >
                      {t('ind.delete')}
                    </Button>
                  </article>
                )
              })}
            </div>
          </section>
        )}
        {tab === 'images' && (
          <section className='gs-shengtu independent-story-images' {...s}>
            <header className='gs-shengtu-tou' {...s}>
              <h2>{t('ind.tab.images')}</h2>
              <Button disabled={busy || !shots.length} onClick={onNext}>
                {t('ind.next')}
              </Button>
            </header>
            <div
              className='gs-shengtu-zhuti gs-gundong independent-story-image-body'
              {...s}
            >
              <aside className='gs-dllb' {...scope(props.id, 'DuanLuoLieBiao')}>
                <div
                  className='gs-dllb-lie gs-gundong'
                  {...scope(props.id, 'DuanLuoLieBiao')}
                >
                  {shots.map((shot, index) => (
                    <div className='independent-shot-option' key={shot.id}>
                      <Button
                        disabled={false}
                        className={`gs-dllb-xiang ${selected?.id === shot.id ? 'is-xuanzhong' : ''}`}
                        aria-pressed={selected?.id === shot.id}
                        onClick={() => props.field('selectedShot', shot.id)}
                        {...scope(props.id, 'DuanLuoLieBiao')}
                      >
                        <span>{n(index + 1)}</span>
                        <span>{shot.text || t('ind.shot')}</span>
                      </Button>
                      <Button
                        disabled={busy}
                        variant='ghost'
                        aria-label={t('ind.copy')}
                        onClick={() =>
                          props.patch({
                            nodes: [
                              ...props.state.nodes,
                              {
                                ...shot,
                                id: newId('story-copy'),
                                params: { ...shot.params },
                              },
                            ],
                          })
                        }
                      >
                        {t('ind.copy')}
                      </Button>
                      <Button
                        variant='ghost'
                        aria-label={t('ind.delete')}
                        disabled={shots.length <= 1}
                        onClick={() => setDeleteNode(shot)}
                      >
                        {t('ind.delete')}
                      </Button>
                    </div>
                  ))}
                </div>
              </aside>
              <section
                className='gs-hmyl gs-gundong'
                {...scope(props.id, 'HuaMianYuLan')}
              >
                <header className='gs-hmyl-tou'>
                  <h3>
                    {t('ind.shot')}{' '}
                    {selected ? n(shots.indexOf(selected) + 1) : ''}
                  </h3>
                  <Button
                    disabled={busy || !selected}
                    onClick={() => {
                      if (selected) request('image', selected)
                    }}
                  >
                    {t('ind.generate')}
                  </Button>
                  <Button
                    disabled={busy || !selected}
                    variant='outline'
                    onClick={() => {
                      if (selected) request('video', selected)
                    }}
                  >
                    {t('ind.tab.video')}
                  </Button>
                </header>
                <div
                  className='gs-hmyl-wutai'
                  {...scope(props.id, 'HuaMianYuLan')}
                >
                  {selectedVideo && (
                    <video controls src={selectedVideo} preload='metadata' />
                  )}
                  {!selectedVideo && selectedImage && (
                    <img src={selectedImage} alt={selected?.text ?? ''} />
                  )}
                  {!selectedVideo && !selectedImage && (
                    <p>{t('ind.waiting')}</p>
                  )}
                </div>
                {selected && (
                  <label className='independent-field'>
                    <span>{t('ind.selectMaterial')}</span>
                    <select
                      disabled={busy}
                      value={selected.params?.assetId ?? ''}
                      onChange={(event) =>
                        parameter(selected, 'assetId', event.target.value)
                      }
                    >
                      <option value=''>{t('ind.selectMaterial')}</option>
                      {props.materials
                        .filter((material) => material.kind === 'image')
                        .map((material) => (
                          <option
                            value={material.assetId ?? material.id}
                            key={material.id}
                          >
                            {material.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </section>
              <aside className='gs-dlbj' {...scope(props.id, 'DuanLuoBianJi')}>
                {selected && (
                  <>
                    <label className='independent-field'>
                      <span>{t('ind.subtitle')}</span>
                      <Textarea
                        disabled={busy}
                        value={selected.text}
                        onChange={(event) =>
                          update(selected.id, {
                            text: limited(event.target.value, 100),
                          })
                        }
                      />
                    </label>
                    <label className='independent-field'>
                      <span>{t('ind.visualPrompt')}</span>
                      <Textarea
                        disabled={busy}
                        className='gs-shuru gs-gundong gs-tsc-shuru'
                        value={selected.params?.visual ?? ''}
                        onChange={(event) =>
                          parameter(
                            selected,
                            'visual',
                            limited(event.target.value, 500)
                          )
                        }
                        {...scope(props.id, 'HuaMianTiShiCiShuRu')}
                      />
                    </label>
                    {SHOT_OPTIONS.map(([key, values]) => (
                      <label className='independent-field' key={key}>
                        <span>{t(independentKey(`ind.${key}`))}</span>
                        <select
                          disabled={busy}
                          value={selected.params?.[key] ?? ''}
                          onChange={(event) =>
                            parameter(selected, key, event.target.value)
                          }
                        >
                          <option value=''>{t('ind.style.none')}</option>
                          {values.map((value) => (
                            <option key={value} value={value}>
                              {t(independentKey(`ind.${key}.${value}`))}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                    <fieldset className='independent-choices'>
                      <legend>{t('ind.appearances')}</legend>
                      {characters.map((character) => {
                        const chosen = stringList(
                            selected.params?.characters,
                            2
                          ),
                          checked = chosen.includes(character.id)
                        return (
                          <Button
                            key={character.id}
                            aria-pressed={checked}
                            disabled={!checked && chosen.length >= 2}
                            onClick={() =>
                              parameter(
                                selected,
                                'characters',
                                JSON.stringify(
                                  checked
                                    ? chosen.filter((id) => id !== character.id)
                                    : [...chosen, character.id]
                                )
                              )
                            }
                          >
                            {character.text}
                          </Button>
                        )
                      })}
                    </fieldset>
                    <label className='independent-field'>
                      <span>{t('ind.voiceRole')}</span>
                      <select
                        disabled={busy}
                        value={selected.params?.voiceRole ?? ''}
                        onChange={(event) =>
                          parameter(selected, 'voiceRole', event.target.value)
                        }
                      >
                        <option value=''>{t('ind.narrator')}</option>
                        {characters.map((character) => (
                          <option key={character.id} value={character.id}>
                            {character.text}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className='independent-field'>
                      <span>{t('ind.speed')}</span>
                      <Input
                        disabled={busy}
                        type='number'
                        value={selected.params?.speed ?? '1'}
                        min={0.5}
                        max={2}
                        step={0.1}
                        onChange={(event) =>
                          parameter(selected, 'speed', event.target.value)
                        }
                      />
                    </label>
                    <Button
                      disabled={!selected.text.trim()}
                      onClick={() => request('audio', selected)}
                    >
                      {t('ind.tab.voice')}
                    </Button>
                    <Button disabled={busy} onClick={onNext}>
                      {t('ind.next')}
                    </Button>
                  </>
                )}
              </aside>
            </div>
          </section>
        )}
        {tab === 'edit' && (
          <section className='gs-bj independent-story-edit' {...s}>
            <header className='gs-bj-tou' {...s}>
              <h2>{t('ind.tab.edit')}</h2>
            </header>
            <div className='gs-bj-zhuti independent-story-edit-body' {...s}>
              <div className='gs-bj-zuo independent-story-player' {...s}>
                <h3>{st('story.preview')}</h3>
                {selectedVideo && (
                  <video controls src={selectedVideo} preload='metadata' />
                )}
                {!selectedVideo && selectedImage && (
                  <img src={selectedImage} alt={selected?.text ?? ''} />
                )}
                {!selectedVideo && !selectedImage && <p>{t('ind.waiting')}</p>}
                <Button
                  variant='outline'
                  disabled={!shots.length}
                  onClick={() => {
                    const url = URL.createObjectURL(
                      new Blob([storySubtitleFile(shots)], {
                        type: 'application/x-subrip;charset=utf-8',
                      })
                    )
                    const anchor = document.createElement('a')
                    anchor.href = url
                    anchor.download = 'story.srt'
                    anchor.click()
                    setTimeout(() => URL.revokeObjectURL(url), 0)
                  }}
                >
                  {st('story.export')}
                </Button>
                {props.state.outputs
                  .filter((output) => output.kind === 'video')
                  .map((output) => (
                    <video
                      key={output.id}
                      src={output.url}
                      controls
                      preload='metadata'
                    />
                  ))}
                <div className='independent-timeline'>
                  {shots.map((shot, index) => (
                    <Button
                      disabled={busy}
                      variant='outline'
                      key={shot.id}
                      onClick={() => props.field('selectedShot', shot.id)}
                    >
                      {n(index + 1)} · {shot.text}
                    </Button>
                  ))}
                </div>
                {selected && (
                  <p
                    className={`independent-subtitle subtitle-${String(f.subtitlePosition ?? 'bottom')}`}
                    style={{
                      color: String(f.subtitleColor ?? '#ffffff'),
                      fontSize: subtitleSizes[subtitleSize],
                      fontFamily: subtitleFonts[subtitleFont],
                      background:
                        f.subtitleBackground === 'halfblack'
                          ? '#0008'
                          : undefined,
                      transform: `translateY(${Number(f.subtitleOffset ?? 0)}px)`,
                      WebkitTextStroke: `${Number(f.subtitleOutlineWidth ?? 2)}px ${String(f.subtitleOutlineColor ?? '#000000')}`,
                      display: f.showSubtitles === false ? 'none' : undefined,
                    }}
                  >
                    {selected.text}
                  </p>
                )}
              </div>
              <aside
                className='gs-bj-you gs-gundong independent-edit-settings'
                {...s}
              >
                <section {...scope(props.id, 'ZiMuSheZhi')}>
                  <h3>{t('ind.subtitles')}</h3>
                  <Button
                    disabled={busy}
                    variant='outline'
                    role='checkbox'
                    aria-checked={f.showSubtitles !== false}
                    onClick={() =>
                      props.field('showSubtitles', f.showSubtitles === false)
                    }
                  >
                    {t('ind.showSubtitles')}
                  </Button>
                  <label className='independent-field'>
                    <span>{t('ind.fontSize')}</span>
                    <select
                      disabled={busy}
                      value={subtitleSize}
                      onChange={(event) =>
                        props.field('subtitleSize', event.target.value)
                      }
                    >
                      {(['xiao', 'zhong', 'da', 'teDa'] as const).map(
                        (value) => (
                          <option key={value} value={value}>
                            {t(independentKey(`ind.size.${value}`))}
                          </option>
                        )
                      )}
                    </select>
                  </label>
                  <label className='independent-field'>
                    <span>{t('ind.font')}</span>
                    <select
                      disabled={busy}
                      value={subtitleFont}
                      onChange={(event) =>
                        props.field('subtitleFont', event.target.value)
                      }
                    >
                      {(['moRen', 'heiTi', 'songTi', 'yuanTi'] as const).map(
                        (value) => (
                          <option key={value} value={value}>
                            {t(independentKey(`ind.font.${value}`))}
                          </option>
                        )
                      )}
                    </select>
                  </label>
                  <label className='independent-field'>
                    <span>{t('ind.textColor')}</span>
                    <Input
                      disabled={busy}
                      type='color'
                      value={String(f.subtitleColor ?? '#ffffff')}
                      onChange={(event) =>
                        props.field('subtitleColor', event.target.value)
                      }
                    />
                  </label>
                  <label className='independent-field'>
                    <span>{t('ind.outlineColor')}</span>
                    <Input
                      disabled={busy}
                      type='color'
                      value={String(f.subtitleOutlineColor ?? '#000000')}
                      onChange={(event) =>
                        props.field('subtitleOutlineColor', event.target.value)
                      }
                    />
                  </label>
                  <label className='independent-field'>
                    <span>{t('ind.outlineWidth')}</span>
                    <Input
                      disabled={busy}
                      type='number'
                      value={Number(f.subtitleOutlineWidth ?? 2)}
                      min={0}
                      max={6}
                      step={1}
                      onChange={(event) => {
                        if (Number.isFinite(event.target.valueAsNumber)) {
                          props.field(
                            'subtitleOutlineWidth',
                            event.target.valueAsNumber
                          )
                        }
                      }}
                    />
                  </label>
                  <label className='independent-field'>
                    <span>{t('ind.subtitlePosition')}</span>
                    <select
                      disabled={busy}
                      value={String(f.subtitlePosition ?? 'bottom')}
                      onChange={(event) =>
                        props.field('subtitlePosition', event.target.value)
                      }
                    >
                      {['top', 'center', 'bottom'].map((value) => (
                        <option value={value} key={value}>
                          {t(independentKey(`ind.position.${value}`))}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className='independent-field'>
                    <span>{t('ind.subtitleBackground')}</span>
                    <select
                      disabled={busy}
                      value={String(f.subtitleBackground ?? 'none')}
                      onChange={(event) =>
                        props.field('subtitleBackground', event.target.value)
                      }
                    >
                      {(['none', 'halfblack'] as const).map((value) => (
                        <option key={value} value={value}>
                          {t(independentKey(`ind.background.${value}`))}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className='independent-field'>
                    <span>{t('ind.subtitleOffset')}</span>
                    <Input
                      disabled={busy}
                      type='number'
                      value={Number(f.subtitleOffset ?? 0)}
                      onChange={(event) => {
                        if (Number.isFinite(event.target.valueAsNumber)) {
                          props.field(
                            'subtitleOffset',
                            event.target.valueAsNumber
                          )
                        }
                      }}
                    />
                  </label>
                  <Button
                    disabled={busy}
                    variant='outline'
                    onClick={() =>
                      props.patch({
                        form: {
                          ...f,
                          showSubtitles: true,
                          subtitleSize: 'zhong',
                          subtitleFont: 'moRen',
                          subtitlePosition: 'bottom',
                          subtitleColor: '#ffffff',
                          subtitleOutlineColor: '#000000',
                          subtitleOutlineWidth: 2,
                          subtitleBackground: 'none',
                          subtitleOffset: 0,
                        },
                      })
                    }
                  >
                    {t('ind.reset')}
                  </Button>
                </section>
                <section {...scope(props.id, 'PeiYinZhunBei')}>
                  <h3>{t('ind.voicePreparation')}</h3>
                  {selected && (
                    <Button
                      disabled={busy}
                      onClick={() => request('audio', selected)}
                    >
                      {t('ind.tab.voice')}
                    </Button>
                  )}
                  {props.state.outputs
                    .filter((output) => output.kind === 'audio')
                    .map((output) => (
                      <audio key={output.id} controls src={output.url} />
                    ))}
                </section>
                <section {...scope(props.id, 'BeiJingYinYueTanChuang')}>
                  <h3>{t('ind.backgroundMusic')}</h3>
                  <label className='independent-field'>
                    <span>{t('ind.selectMaterial')}</span>
                    <select
                      disabled={busy}
                      value={String(f.musicAssetId ?? '')}
                      onChange={(event) =>
                        props.field('musicAssetId', event.target.value)
                      }
                    >
                      <option value=''>{t('ind.style.none')}</option>
                      {props.materials
                        .filter((material) => material.kind === 'audio')
                        .map((material) => (
                          <option
                            key={material.id}
                            value={material.assetId ?? material.id}
                          >
                            {material.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className='independent-field'>
                    <span>{t('ind.musicVolume')}</span>
                    <Input
                      disabled={busy}
                      type='range'
                      value={Number(f.musicVolume ?? 50)}
                      min={0}
                      max={100}
                      onChange={(event) =>
                        props.field('musicVolume', event.target.valueAsNumber)
                      }
                    />
                  </label>
                </section>
                <p>{t('ind.bgmLimits')}</p>
              </aside>
            </div>
          </section>
        )}
        {!empty && (
          <fieldset className='independent-choices'>
            <legend>{t('ind.model.image')}</legend>
            {MODELS.filter((model) => model.category === 'image')
              .slice(0, 4)
              .map((model) => (
                <Button
                  disabled={busy}
                  key={model.id}
                  variant='outline'
                  aria-pressed={f['model.image'] === model.id}
                  onClick={() => props.field('model.image', model.id)}
                >
                  {model.name}
                </Button>
              ))}
          </fieldset>
        )}
      </main>
    </div>
  )
}
