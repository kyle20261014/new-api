import { WandSparkles } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import { newId } from '../../lib/format'
import { useT } from '../common'
import { Dialog } from '../dialog'
import {
  storyBusy,
  useStoryText,
  type StoryWorkspaceProps,
} from './source-story-model'

interface AssetDialogProps extends StoryWorkspaceProps {
  assetType: 'character' | 'scene' | 'prop'
  onClose: () => void
}
export function StoryAssetDialog(props: AssetDialogProps) {
  const { t } = useT(),
    st = useStoryText()
  const [name, setName] = useState(''),
    [prompt, setPrompt] = useState(''),
    [gender, setGender] = useState('')
  const busy = storyBusy(props)
  const attr =
    props.assetType === 'character'
      ? { 'data-v-cc614cb4': '' }
      : { 'data-v-69aab05e': '' }
  const save = () => {
    if (storyBusy(props) || !name.trim()) return
    props.patch({
      nodes: [
        ...props.state.nodes,
        {
          id: newId('story-asset'),
          stage: `story-${props.assetType}`,
          kind: 'image',
          text: name.trim(),
          x: 0,
          y: 0,
          params: { visual: prompt.trim(), voice: '', gender },
        },
      ],
    })
    props.onClose()
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      title={
        props.assetType === 'character'
          ? st('agent.guShiZhuanShiPin.jueSe.chuangJianJueSe.biaoTi')
          : t('ind.add')
      }
      description={st('story.localNote')}
      contentClassName='source-story-modal'
    >
      <section {...attr}>
        <label {...attr}>
          {t('ind.characterName')}
          <Input
            {...attr}
            className='gs-shuru'
            autoFocus
            disabled={busy}
            maxLength={30}
            value={name}
            onChange={(event) =>
              setName([...event.target.value].slice(0, 30).join(''))
            }
          />
        </label>
        <label {...attr}>
          {t('ind.characterPrompt')}
          <Textarea
            {...attr}
            className='gs-shuru cjjs-tishici gs-gundong'
            disabled={busy}
            maxLength={1000}
            value={prompt}
            onChange={(event) =>
              setPrompt([...event.target.value].slice(0, 1000).join(''))
            }
          />
        </label>
        {props.assetType === 'character' && (
          <>
            <fieldset {...attr} className='cjjs-fenduan'>
              <legend>
                {st('agent.guShiZhuanShiPin.jueSe.chuangJianJueSe.xingBie')}
              </legend>
              {(
                [
                  ['', 'unspecified'],
                  ['男', 'male'],
                  ['女', 'female'],
                ] as const
              ).map(([value, key]) => (
                <Button
                  key={key}
                  disabled={busy}
                  variant='outline'
                  aria-pressed={gender === value}
                  onClick={() => setGender(value)}
                >
                  {st(`story.${key}`)}
                </Button>
              ))}
            </fieldset>
            <p>
              {st('agent.guShiZhuanShiPin.jueSe.chuangJianJueSe.yinSeMoRen')}
            </p>
          </>
        )}
        <Button disabled title={st('story.unknown')}>
          <WandSparkles size={15} />
          AI
        </Button>
        <Button disabled={busy || !name.trim()} onClick={save}>
          {t('ind.save')}
        </Button>
      </section>
    </Dialog>
  )
}
