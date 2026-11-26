import { Check, Plus, Search, Star } from 'lucide-react'
import { useMemo, useState } from 'react'

import { MODELS } from '../data/catalog'
import { useDemoStore } from '../store'
import type { ModelCategory } from '../types'
import { ModelIcon, Tabs, useT } from './common'
import { Dialog } from './dialog'

const TABS: { value: 'all' | ModelCategory; label: string }[] = [
  { value: 'all', label: 'common.all' },
  { value: 'chat', label: 'nav.chat' },
  { value: 'image', label: 'nav.image' },
  { value: 'video', label: 'nav.video' },
  { value: 'audio', label: 'nav.audio' },
]

export function ModelPicker({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useT()
  const [category, setCategory] = useState<'all' | ModelCategory>('all')
  const [query, setQuery] = useState('')
  const activeModelId = useDemoStore((state) => state.activeModelId)
  const setActiveModel = useDemoStore((state) => state.setActiveModel)
  const pinnedModelIds = useDemoStore((state) => state.pinnedModelIds)
  const myModelIds = useDemoStore((state) => state.myModelIds)
  const togglePinnedModel = useDemoStore((state) => state.togglePinnedModel)
  const toggleMyModel = useDemoStore((state) => state.toggleMyModel)

  const models = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    return MODELS.filter((model) => {
      if (category !== 'all' && model.category !== category) return false
      if (!normalized) return true
      return (
        model.name.toLowerCase().includes(normalized) ||
        model.vendor.toLowerCase().includes(normalized)
      )
    })
  }, [category, query])

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('nav.models')}
      description={`${MODELS.length} · 40 chat / 24 image / 73 video / 6 audio`}
      contentClassName='sm:max-w-5xl'
    >
      <div className='coverage-toolbar'>
        <label className='model-search' style={{ maxWidth: 280 }}>
          <Search size={13} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('nav.searchPlaceholder')}
            aria-label={t('nav.searchPlaceholder')}
          />
        </label>
        <Tabs
          value={category}
          onChange={setCategory}
          ariaLabel={t('nav.models')}
          options={TABS.map((tab) => ({
            value: tab.value,
            label: t(
              tab.label as
                | 'common.all'
                | 'nav.chat'
                | 'nav.image'
                | 'nav.video'
                | 'nav.audio'
            ),
          }))}
        />
      </div>
      <div className='model-picker-grid'>
        {models.map((model) => (
          <div
            key={model.id}
            className='model-picker-card'
            data-active={model.id === activeModelId}
          >
            <div className='model-picker-head'>
              <ModelIcon modelId={model.id} />
              <div className='grow'>
                <div className='model-picker-name'>{model.name}</div>
                <div className='model-picker-vendor'>
                  {model.vendor} · {model.category}
                </div>
              </div>
              {model.rating !== null ? (
                <span className='model-rating'>{model.rating}%</span>
              ) : null}
            </div>
            <p className='model-picker-desc'>{model.description}</p>
            <div className='model-picker-actions'>
              <button
                type='button'
                className='mini-button'
                data-tone={
                  pinnedModelIds.includes(model.id) ? 'active' : undefined
                }
                onClick={() => togglePinnedModel(model.id)}
              >
                <Star size={10} /> {t('nav.pinned')}
              </button>
              <button
                type='button'
                className='mini-button'
                onClick={() => toggleMyModel(model.id)}
              >
                {myModelIds.includes(model.id) ? (
                  <Check size={10} />
                ) : (
                  <Plus size={10} />
                )}{' '}
                {t('nav.mine')}
              </button>
              <button
                type='button'
                className='primary-button'
                style={{ height: 26, padding: '0 9px', fontSize: 10 }}
                onClick={() => {
                  setActiveModel(model.id)
                  onOpenChange(false)
                }}
              >
                {t('common.select')}
              </button>
            </div>
          </div>
        ))}
        {models.length === 0 ? (
          <div className='empty-block'>
            <div className='empty-title'>{t('common.noResults')}</div>
          </div>
        ) : null}
      </div>
    </Dialog>
  )
}
