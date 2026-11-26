import {
  History,
  Images,
  Film,
  Music,
  FilePenLine,
  Upload,
  WandSparkles,
  Trash2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import {
  storyDraft,
  type IndependentNode,
} from '../../data/source-independent-state'
import { newId } from '../../lib/format'
import { useDemoStore } from '../../store'
import { useT } from '../common'
import { Dialog } from '../dialog'
import {
  storyBusy,
  storyOwnerMatches,
  useStoryText,
  type StoryWorkspaceProps,
} from './source-story-model'

type Mode =
  | ''
  | 'script'
  | 'library'
  | 'history'
  | 'dynamic'
  | 'batch'
  | 'compose'
  | 'music'
const sourceKey = {
  history: 'agent.guShiZhuanShiPin.juBen.liShi.biaoTi',
  library: 'agent.guShiZhuanShiPin.jueSe.xingXiangKu.biaoTi',
  dynamic: 'agent.guShiZhuanShiPin.shengTu.zhuanDongTai.biaoTi',
  batch: 'agent.guShiZhuanShiPin.shengTu.piLiang.biaoTi',
  compose: 'agent.guShiZhuanShiPin.bianJi.shengCheng.biaoTi',
  music: 'agent.guShiZhuanShiPin.bianJi.yinYue.biaoTi',
} as const
const scopes = {
  library: '92259eee',
  history: '69073464',
  dynamic: '7278d9a1',
  batch: 'fc073cb7',
  compose: '60022118',
  music: '6e2db772',
  script: 'ca5c6e39',
}
interface ActionsProps extends StoryWorkspaceProps {
  page: string
  deleteNode?: IndependentNode
  onCancelDelete: () => void
  onConfirmDelete: (node: IndependentNode) => void
}
export function StoryActions(props: ActionsProps) {
  const { t } = useT(),
    st = useStoryText()
  const [mode, setMode] = useState<Mode>('')
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [target, setTarget] = useState('')
  const [chosen, setChosen] = useState('')
  const [batch, setBatch] = useState<string[]>([])
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const sequence = useRef(0),
    current = useRef(props)
  current.current = props
  useEffect(
    () => () => {
      sequence.current++
    },
    []
  )
  const busy = storyBusy(props),
    form = props.state.form
  const shots = props.state.nodes.filter((node) => node.stage === 'story-shot')
  const assets = props.state.nodes.filter((node) =>
    ['story-character', 'story-scene', 'story-prop'].includes(node.stage ?? '')
  )
  const selected =
    shots.find((node) => node.id === form.selectedShot) ?? shots[0]
  const storeAssets = useDemoStore((state) => state.assets)
  const close = () => {
    sequence.current++
    setMode('')
    setError('')
  }
  const open = (next: Mode) => {
    sequence.current++
    setError('')
    setSearch('')
    setChosen('')
    setTarget(
      (props.page === 'characters' ? assets[0]?.id : selected?.id) ?? ''
    )
    setDraft(String(form.prompt ?? ''))
    setBatch(shots.map((node) => node.id))
    setMode(next)
  }
  const eligible = props.page === 'edit' && mode === 'music' ? 'audio' : 'image'
  const candidates = props.materials.filter(
    (item) =>
      item.kind === eligible &&
      item.name.toLocaleLowerCase().includes(search.toLocaleLowerCase())
  )
  const request = (kind: 'image' | 'video' | 'audio', ids: string[]) => {
    if (
      storyBusy(current.current) ||
      (mode === 'batch' && !props.supportsBatchGeneration)
    ) {
      return
    }
    props.patch({
      form: {
        ...props.state.form,
        activeStage: mode === 'batch' ? '' : (ids[0] ?? ''),
        storyBatchIds: mode === 'batch' ? JSON.stringify(ids) : '[]',
      },
    })
    props.onRequestGenerate(kind)
    close()
  }
  const readScript = async (file: File) => {
    if (busy) return
    const ticket = ++sequence.current,
      owner = props.ownerKey
    const live = () =>
      ticket === sequence.current &&
      !storyBusy(current.current) &&
      current.current.ownerKey === owner &&
      storyOwnerMatches(owner)
    try {
      if (
        file.size > 1024 * 1024 ||
        !(
          /\.(txt|md)$/i.test(file.name) ||
          file.type === 'text/plain' ||
          file.type === 'text/markdown'
        )
      ) {
        throw new Error('unsupported')
      }
      const text = await file.text()
      if (!live()) return
      if (text.includes('\ufffd') || [...text].length > 20000) {
        throw new Error('encoding-or-length')
      }
      setDraft(text)
      setError('')
    } catch {
      if (live()) setError(st('story.importError'))
    }
  }
  const saveScript = (split: boolean) => {
    if (storyBusy(current.current) || !draft.trim()) return
    const previous = String(form.prompt ?? '')
    const patch: Parameters<StoryWorkspaceProps['patch']>[0] = {
      form: { ...form, prompt: draft, storyPreviousScript: previous },
    }
    if (split) {
      const next = storyDraft(draft).map((part, index): IndependentNode => ({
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
      }))
      patch.nodes = [
        ...props.state.nodes.filter((node) => node.stage !== 'story-shot'),
        ...next,
      ]
      patch.form = {
        ...patch.form,
        storyStarted: true,
        selectedShot: next[0]?.id ?? '',
      }
    }
    props.patch(patch)
    close()
  }
  const choose = () => {
    if (storyBusy(current.current)) return
    const material = candidates.find(
      (item) => (item.assetId ?? item.id) === chosen
    )
    if (!material) return
    if (mode === 'music') {
      props.patch({ form: { ...form, musicAssetId: chosen } })
    } else if (target) {
      props.patch({
        nodes: props.state.nodes.map((node) =>
          node.id === target
            ? { ...node, params: { ...node.params, assetId: chosen } }
            : node
        ),
      })
    }
    close()
  }
  const title = () => {
    if (props.deleteNode) return st('story.deleteTitle')
    if (mode === 'script') return st('story.edit')
    return mode ? st(sourceKey[mode]) : ''
  }
  const history = props.state.outputs.filter(
    (output) => !target || output.nodeId === target
  )
  const modalScope = mode
    ? {
        [`data-v-${mode === 'history' && props.page !== 'script' ? '8f2da09e' : scopes[mode]}`]:
          '',
      }
    : {}
  return (
    <>
      <div className='source-story-actions'>
        {props.page === 'script' && (
          <>
            <Button
              variant='outline'
              disabled={busy}
              onClick={() => open('script')}
            >
              <FilePenLine size={15} />
              {st('story.edit')}
            </Button>
            <Button variant='ghost' onClick={() => open('history')}>
              <History size={15} />
              {st(sourceKey.history)}
            </Button>
          </>
        )}
        {props.page === 'characters' && (
          <>
            <Button variant='outline' onClick={() => open('library')}>
              <Images size={15} />
              {st(sourceKey.library)}
            </Button>
            <Button variant='ghost' onClick={() => open('history')}>
              <History size={15} />
              {st('agent.guShiZhuanShiPin.jueSe.ka.liShi')}
            </Button>
          </>
        )}
        {props.page === 'images' && (
          <>
            <Button
              variant='outline'
              disabled={!selected}
              onClick={() => open('dynamic')}
            >
              <Film size={15} />
              {st(sourceKey.dynamic)}
            </Button>
            <Button
              variant='outline'
              disabled={!shots.length}
              onClick={() => open('batch')}
            >
              <Film size={15} />
              {st(sourceKey.batch)}
            </Button>
            <Button variant='ghost' onClick={() => open('library')}>
              <Images size={15} />
              {t('ind.selectMaterial')}
            </Button>
            <Button variant='ghost' onClick={() => open('history')}>
              <History size={15} />
              {st('agent.guShiZhuanShiPin.shengTu.bianJi.liShiTuPian')}
            </Button>
          </>
        )}
        {props.page === 'edit' && (
          <>
            <Button variant='outline' onClick={() => open('music')}>
              <Music size={15} />
              {st(sourceKey.music)}
            </Button>
            <Button disabled={!shots.length} onClick={() => open('compose')}>
              <Film size={15} />
              {st(sourceKey.compose)}
            </Button>
            <Button variant='ghost' onClick={() => open('history')}>
              <History size={15} />
              {st('agent.guShiZhuanShiPin.bianJi.chengPian.liShi')}
            </Button>
          </>
        )}
      </div>
      <Dialog
        open={!!mode || !!props.deleteNode}
        onOpenChange={(value) => {
          if (!value) {
            close()
            props.onCancelDelete()
          }
        }}
        title={title()}
        contentClassName='source-story-modal'
        description={st('story.localNote')}
      >
        {props.deleteNode ? (
          <div>
            <p>{props.deleteNode.text}</p>
            <p>{st('story.deleteNote')}</p>
            <Button
              disabled={busy}
              variant='destructive'
              onClick={() => {
                if (!storyBusy(current.current) && props.deleteNode) {
                  props.onConfirmDelete(props.deleteNode)
                }
              }}
            >
              <Trash2 size={15} />
              {t('ind.delete')}
            </Button>
          </div>
        ) : (
          <div {...modalScope}>
            {mode === 'script' && (
              <section {...modalScope} className='jby-liebiao'>
                <p {...modalScope}>{st('story.importNote')}</p>
                <input
                  {...modalScope}
                  ref={input}
                  type='file'
                  hidden
                  accept='.txt,.md,text/plain,text/markdown'
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) void readScript(file)
                  }}
                />
                <Button disabled={busy} onClick={() => input.current?.click()}>
                  <Upload size={15} />
                  {st('story.import')}
                </Button>
                <Textarea
                  aria-label={st('story.edit')}
                  readOnly={busy}
                  value={draft}
                  onChange={(event) =>
                    setDraft([...event.target.value].slice(0, 20000).join(''))
                  }
                />
                <Button
                  disabled={busy || !draft.trim()}
                  onClick={() => saveScript(false)}
                >
                  {st('story.saveDraft')}
                </Button>
                <Button
                  disabled={busy || !draft.trim()}
                  onClick={() => saveScript(true)}
                >
                  {st('story.localSplit')}
                </Button>
                <Button disabled title={st('story.unknown')}>
                  <WandSparkles size={15} />
                  AI
                </Button>
              </section>
            )}
            {(mode === 'library' || mode === 'music') && (
              <section
                {...modalScope}
                className={mode === 'library' ? 'xxk' : 'gs-bj-yy'}
              >
                <label {...modalScope}>
                  {st('story.search')}
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </label>
                {mode === 'library' && (
                  <fieldset {...modalScope}>
                    <legend {...modalScope}>{st('story.subject')}</legend>
                    {(props.page === 'characters' ? assets : shots).map(
                      (node) => (
                        <Button
                          variant='outline'
                          key={node.id}
                          aria-pressed={target === node.id}
                          onClick={() => setTarget(node.id)}
                        >
                          {node.text || t('ind.shot')}
                        </Button>
                      )
                    )}
                  </fieldset>
                )}
                <div {...modalScope} className='xxk-gundong gs-gundong'>
                  {candidates.map((item) => (
                    <Button
                      key={item.id}
                      variant='outline'
                      aria-pressed={chosen === (item.assetId ?? item.id)}
                      onClick={() => setChosen(item.assetId ?? item.id)}
                      aria-label={item.name}
                      className='source-story-asset-option'
                    >
                      {item.kind === 'image' ? (
                        <img {...modalScope} src={item.url} alt={item.name} />
                      ) : (
                        <Music size={20} />
                      )}
                      <span {...modalScope}>{item.name}</span>
                    </Button>
                  ))}
                </div>
                {!candidates.length && (
                  <p {...modalScope}>{st('story.empty')}</p>
                )}
                <Button
                  disabled={busy || !props.onOpenUpload}
                  onClick={props.onOpenUpload}
                >
                  <Upload size={15} />
                  {t('ind.upload')}
                </Button>
                <Button
                  disabled={!props.onOpenAssets}
                  onClick={props.onOpenAssets}
                >
                  {t('ind.assets')}
                </Button>
                <Button
                  disabled={busy || !chosen || (mode === 'library' && !target)}
                  onClick={choose}
                >
                  {st('story.choose')}
                </Button>
                {mode === 'music' && (
                  <>
                    <Button
                      disabled={busy}
                      onClick={() => {
                        props.field('musicAssetId', '')
                        close()
                      }}
                    >
                      {t('ind.style.none')}
                    </Button>
                    {candidates.find(
                      (item) => (item.assetId ?? item.id) === chosen
                    )?.url && (
                      <audio
                        {...modalScope}
                        controls
                        src={
                          candidates.find(
                            (item) => (item.assetId ?? item.id) === chosen
                          )?.url
                        }
                      />
                    )}
                  </>
                )}
              </section>
            )}
            {mode === 'history' && (
              <section {...modalScope} className='xxls'>
                {props.page === 'script' && (
                  <>
                    <p {...modalScope}>
                      {String(form.storyPreviousScript ?? '') ||
                        st('story.empty')}
                    </p>
                    <Button
                      disabled={busy || !form.storyPreviousScript}
                      onClick={() => {
                        props.field('prompt', String(form.storyPreviousScript))
                        close()
                      }}
                    >
                      {st('story.choose')}
                    </Button>
                  </>
                )}
                {history.map((output) => {
                  const asset = storeAssets.find(
                    (item) => item.id === output.assetId
                  )
                  const url =
                    asset?.url ??
                    (output.url?.startsWith('blob:') ? undefined : output.url)
                  return (
                    <article
                      key={output.id}
                      {...modalScope}
                      className='xxls-xiang'
                    >
                      {output.kind === 'image' && url && (
                        <img
                          {...modalScope}
                          src={url}
                          alt={output.text ?? ''}
                        />
                      )}{' '}
                      {output.kind === 'video' && url && (
                        <video {...modalScope} controls src={url} />
                      )}{' '}
                      {output.kind === 'audio' && url && (
                        <audio {...modalScope} controls src={url} />
                      )}
                      <p {...modalScope}>{output.text}</p>
                      {url && (
                        <a {...modalScope} href={url} download rel='noreferrer'>
                          {t('ind.download')}
                        </a>
                      )}
                    </article>
                  )
                })}
                {!history.length && props.page !== 'script' && (
                  <p {...modalScope}>{st('story.empty')}</p>
                )}
                <Button
                  disabled={!props.onOpenHistory}
                  onClick={props.onOpenHistory}
                >
                  {t('ind.history')}
                </Button>
              </section>
            )}
            {(mode === 'dynamic' || mode === 'batch' || mode === 'compose') && (
              <section
                {...modalScope}
                className={
                  mode === 'compose' ? 'gs-bj-sc' : 'source-story-dynamic'
                }
              >
                <p {...modalScope}>{st('story.generateNote')}</p>
                {mode === 'batch' && !props.supportsBatchGeneration && (
                  <p>{st('story.unknown')}</p>
                )}
                {mode === 'batch' &&
                  shots.map((node) => (
                    <label key={node.id} {...modalScope}>
                      <Checkbox
                        checked={batch.includes(node.id)}
                        disabled={busy}
                        onCheckedChange={(checked) =>
                          setBatch((old) =>
                            checked
                              ? [...old, node.id]
                              : old.filter((id) => id !== node.id)
                          )
                        }
                      />
                      {node.text}
                    </label>
                  ))}
                {mode === 'dynamic' && selected && (
                  <>
                    <p {...modalScope}>{selected.text}</p>
                    <label {...modalScope}>
                      {st('story.videoPrompt')}
                      <Textarea
                        value={String(form.storyVideoPrompt ?? '')}
                        maxLength={300}
                        readOnly={busy}
                        onChange={(event) =>
                          props.field(
                            'storyVideoPrompt',
                            [...event.target.value].slice(0, 300).join('')
                          )
                        }
                      />
                    </label>
                    {(['firstFrame', 'lastFrame'] as const).map((name) => (
                      <fieldset key={name} {...modalScope}>
                        <legend {...modalScope}>{st(`story.${name}`)}</legend>
                        {props.materials
                          .filter((item) => item.kind === 'image')
                          .map((item) => (
                            <Button
                              key={item.id}
                              variant='outline'
                              disabled={busy}
                              aria-pressed={
                                form[`story.${name}`] ===
                                (item.assetId ?? item.id)
                              }
                              onClick={() =>
                                props.field(
                                  `story.${name}`,
                                  item.assetId ?? item.id
                                )
                              }
                            >
                              {item.name}
                            </Button>
                          ))}
                      </fieldset>
                    ))}
                  </>
                )}
                {mode === 'compose' && (
                  <>
                    <fieldset {...modalScope} className='gs-bj-sc-bili'>
                      <legend {...modalScope}>{t('ind.ratio')}</legend>
                      {['9:16', '16:9', '1:1', '4:3', '3:4'].map((ratio) => (
                        <Button
                          key={ratio}
                          variant='outline'
                          disabled={busy}
                          aria-pressed={
                            String(form.storyRatio ?? '9:16') === ratio
                          }
                          onClick={() => props.field('storyRatio', ratio)}
                        >
                          {ratio}
                        </Button>
                      ))}
                    </fieldset>
                    <fieldset {...modalScope} className='gs-bj-sc-fbl'>
                      <legend {...modalScope}>
                        {st(
                          'agent.guShiZhuanShiPin.bianJi.shengCheng.fenBianLv'
                        )}
                      </legend>
                      {['720P', '1080P'].map((resolution) => (
                        <Button
                          variant='outline'
                          key={resolution}
                          disabled={busy}
                          aria-pressed={
                            String(form.storyResolution ?? '1080P') ===
                            resolution
                          }
                          onClick={() =>
                            props.field('storyResolution', resolution)
                          }
                        >
                          {resolution}
                        </Button>
                      ))}
                    </fieldset>
                  </>
                )}
                <Button
                  disabled={
                    busy ||
                    !shots.length ||
                    (mode === 'batch' &&
                      (!batch.length || !props.supportsBatchGeneration))
                  }
                  onClick={() => {
                    let ids: string[] = []
                    if (mode === 'batch') ids = batch
                    else if (mode === 'dynamic' && selected) ids = [selected.id]
                    request('video', ids)
                  }}
                >
                  {t('ind.confirm')}
                </Button>
              </section>
            )}
            {error && (
              <p {...modalScope} role='alert'>
                {error}
              </p>
            )}
          </div>
        )}
      </Dialog>
    </>
  )
}
