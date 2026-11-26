import { Check, Download, GitMerge, Play, Search } from 'lucide-react'
import { useState } from 'react'

import { MODELS } from '../data/catalog'
import { buildComparison } from '../lib/chat-engine'
import { downloadText, newId } from '../lib/format'
import { useDemoStore } from '../store'
import type { ChatMessage } from '../types'
import { ModelIcon, useT } from './common'
import { Dialog } from './dialog'

interface Result {
  modelId: string
  name: string
  text: string
  tokens: number
}

export function CompareDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, n } = useT()
  const compareModelIds = useDemoStore((state) => state.compareModelIds)
  const setCompareModels = useDemoStore((state) => state.setCompareModels)
  const toggleCompareModel = (id: string) => {
    setCompareModels(
      compareModelIds.includes(id)
        ? compareModelIds.filter((item) => item !== id)
        : [...compareModelIds, id].slice(0, 3)
    )
  }
  const createThread = useDemoStore((state) => state.createThread)
  const addMessage = useDemoStore((state) => state.addMessage)
  const setActiveThread = useDemoStore((state) => state.setActiveThread)
  const setToast = useDemoStore((state) => state.setToast)
  const [prompt, setPrompt] = useState(
    '比较这些模型在同一问题上的回答结构、深度与可执行性。'
  )
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const chatModels = MODELS.filter(
    (model) =>
      model.category === 'chat' &&
      (!query.trim() ||
        model.name.toLowerCase().includes(query.trim().toLowerCase()))
  )

  const run = () => {
    if (compareModelIds.length < 2) return
    setResults(buildComparison(prompt, compareModelIds.slice(0, 3)))
  }

  const merge = () => {
    if (results.length < 1) return
    const userMessage: ChatMessage = {
      id: newId('msg'),
      role: 'user',
      content: prompt,
      createdAt: Date.now(),
      status: 'done',
    }
    const threadId = createThread(results[0].modelId, userMessage)
    for (const result of results) {
      addMessage(threadId, {
        id: newId('msg'),
        role: 'assistant',
        content: result.text,
        createdAt: Date.now(),
        status: 'done',
        modelId: result.modelId,
        tokens: result.tokens,
        meta: {
          searched: 0,
          tools: [],
          memoryIds: [],
          skillIds: [],
          usedHistory: 0,
          deepResearch: false,
          usage: result.tokens,
          simulated: true,
        },
      })
    }
    setActiveThread(threadId)
    setToast({
      id: newId('toast'),
      title: t('chat.mergeDone'),
      description: t('chat.mergeHint'),
      variant: 'success',
    })
    onOpenChange(false)
  }

  const exportResults = () => {
    const markdown = `# ${t('chat.compare')}\n\n${prompt}\n\n${results.map((result) => `## ${result.name}\n\n${result.text}`).join('\n\n')}`
    downloadText(markdown, 'model-comparison.md', 'text/markdown')
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('chat.compare')}
      description={t('chat.compareHint')}
      contentClassName='sm:max-w-5xl'
      footer={
        <div className='stack-row' style={{ width: '100%' }}>
          <span className='settings-footer-note'>
            {compareModelIds.length}/3
          </span>
          <button
            type='button'
            className='secondary-button'
            style={{ marginLeft: 'auto' }}
            onClick={run}
            disabled={compareModelIds.length < 2}
          >
            <Play size={12} /> {t('common.generate')}
          </button>
          <button
            type='button'
            className='secondary-button'
            onClick={merge}
            disabled={results.length === 0}
          >
            <GitMerge size={12} /> {t('chat.merge')}
          </button>
          <button
            type='button'
            className='secondary-button'
            onClick={exportResults}
            disabled={results.length === 0}
          >
            <Download size={12} /> {t('chat.exportMd')}
          </button>
        </div>
      }
    >
      <div className='compare-picker'>
        <label className='model-search' style={{ maxWidth: 220 }}>
          <Search size={13} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('common.search')}
            aria-label={t('common.search')}
          />
        </label>
        <div className='compare-model-list'>
          {chatModels.map((model) => (
            <button
              key={model.id}
              type='button'
              className='compare-model-chip'
              data-active={compareModelIds.includes(model.id)}
              onClick={() => toggleCompareModel(model.id)}
            >
              <ModelIcon modelId={model.id} size='tiny' />
              {model.name}
              {compareModelIds.includes(model.id) ? <Check size={10} /> : null}
            </button>
          ))}
        </div>
      </div>
      <textarea
        className='form-textarea'
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
        aria-label={t('params.prompt')}
      />
      {results.length === 0 ? (
        <div className='empty-block'>
          <div className='empty-title'>{t('chat.needTwo')}</div>
          <p className='empty-desc'>{t('chat.compareHint')}</p>
        </div>
      ) : (
        <div
          className='compare-grid'
          style={{
            gridTemplateColumns: `repeat(${Math.min(results.length, 2)}, minmax(0, 1fr))`,
          }}
        >
          {results.map((result) => (
            <div className='compare-column' key={result.modelId}>
              <div className='compare-column-head'>
                <ModelIcon modelId={result.modelId} size='tiny' /> {result.name}
                <span>{n(result.tokens)} tokens</span>
              </div>
              <div className='compare-content'>{result.text}</div>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  )
}
