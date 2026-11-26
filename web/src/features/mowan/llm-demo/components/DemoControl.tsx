import { ImagePlus, Moon, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'

import { clearAssetBlobs } from '../lib/asset-store'
import { abortAllChatRuns } from '../lib/chat-engine'
import { newId } from '../lib/format'
import { createTidyRecord, planTidy } from '../lib/memory-tidy'
import { abortAllTimers } from '../lib/task-engine'
import { useDemoStore } from '../store'
import type { DemoPanel } from '../types'
import { useT } from './common'

export function DemoControl({
  onOpenPanel,
}: {
  onOpenPanel?: (panel: DemoPanel) => void
}) {
  const { t, n, languages } = useT()
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const flags = useDemoStore((state) => state.flags)
  const memories = useDemoStore((state) => state.memories)
  const memoryTidy = useDemoStore((state) => state.settings.memoryTidy)
  const ledger = useDemoStore((state) => state.ledger)
  const tasks = useDemoStore((state) => state.tasks)
  const setFlag = useDemoStore((state) => state.setFlag)
  const applyTidy = useDemoStore((state) => state.applyTidy)
  const resetDemo = useDemoStore((state) => state.resetDemo)
  const setToast = useDemoStore((state) => state.setToast)
  const language = useDemoStore((state) => state.language)
  const setLanguage = useDemoStore((state) => state.setLanguage)
  const charged = ledger
    .filter((entry) => entry.status === 'charged')
    .reduce((sum, entry) => sum + entry.amount, 0)
  const refunded = ledger
    .filter((entry) => entry.status === 'refunded')
    .reduce((sum, entry) => sum + entry.amount, 0)

  const reset = async () => {
    abortAllTimers()
    abortAllChatRuns()
    try {
      await clearAssetBlobs()
    } catch (reason) {
      setToast({
        id: newId('toast'),
        title: t('common.resetFailed'),
        description:
          reason instanceof Error ? reason.message : t('common.demoDisclaimer'),
        variant: 'error',
      })
      setConfirm(false)
      return
    }
    for (const asset of useDemoStore.getState().assets) {
      if (asset.url?.startsWith('blob:')) URL.revokeObjectURL(asset.url)
    }
    resetDemo()
    setConfirm(false)
    setOpen(false)
    setToast({
      id: newId('toast'),
      title: t('common.resetDone'),
      description: t('common.demoDisclaimer'),
      variant: 'success',
    })
  }

  const runMemoryTidy = () => {
    if (!memoryTidy) return
    const plan = planTidy(memories, 'background')
    if (plan.removed.length === 0) {
      setToast({
        id: newId('toast'),
        title: t('nav.memoryTidyClean'),
        description: t('nav.memoryTidyCleanDesc'),
        variant: 'success',
      })
      return
    }
    const summary = t('memory.tidyMerged', { count: plan.removed.length })
    applyTidy(createTidyRecord(plan, summary, 'background'))
    setToast({
      id: newId('toast'),
      title: t('nav.memoryTidyDone'),
      description: summary,
      variant: 'success',
    })
  }

  const openPanel = (panel: DemoPanel) => {
    setOpen(false)
    onOpenPanel?.(panel)
  }

  return (
    <div style={{ position: 'relative' }}>
      <button
        type='button'
        className='icon-button'
        aria-label={t('nav.demoControl')}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <SlidersHorizontal size={15} />
      </button>
      {open ? (
        <div
          className='demo-control-panel'
          role='dialog'
          aria-label={t('nav.demoControl')}
        >
          <div className='section-label'>{t('nav.demoControl')}</div>
          <button
            type='button'
            className='demo-toggle'
            onClick={() => setFlag('failNextTask', !flags.failNextTask)}
          >
            <input
              type='checkbox'
              checked={flags.failNextTask}
              readOnly
              tabIndex={-1}
            />
            {t('nav.failNextTask')}
          </button>
          <button
            type='button'
            className='demo-toggle'
            onClick={() => setFlag('failNextChat', !flags.failNextChat)}
          >
            <input
              type='checkbox'
              checked={flags.failNextChat}
              readOnly
              tabIndex={-1}
            />
            {t('nav.failNextChat')}
          </button>
          <button
            type='button'
            className='demo-toggle'
            onClick={() => setFlag('timeoutNextChat', !flags.timeoutNextChat)}
          >
            <input
              type='checkbox'
              checked={flags.timeoutNextChat}
              readOnly
              tabIndex={-1}
            />
            {t('nav.timeoutNextChat')}
          </button>
          <button
            type='button'
            className='demo-toggle'
            onClick={() =>
              setFlag('disconnectNextChat', !flags.disconnectNextChat)
            }
          >
            <input
              type='checkbox'
              checked={flags.disconnectNextChat}
              readOnly
              tabIndex={-1}
            />
            {t('nav.disconnectNextChat')}
          </button>
          <button
            type='button'
            className='demo-toggle'
            onClick={() => setFlag('quotaNextTask', !flags.quotaNextTask)}
          >
            <input
              type='checkbox'
              checked={flags.quotaNextTask}
              readOnly
              tabIndex={-1}
            />
            {t('nav.quotaNextTask')}
          </button>
          <button
            type='button'
            className='demo-toggle'
            onClick={() => setFlag('slowNetwork', !flags.slowNetwork)}
          >
            <input
              type='checkbox'
              checked={flags.slowNetwork}
              readOnly
              tabIndex={-1}
            />
            {t('nav.slowNetwork')}
          </button>
          <button
            type='button'
            className='demo-toggle'
            disabled={!memoryTidy}
            aria-disabled={!memoryTidy}
            title={
              memoryTidy ? t('nav.memoryTidyHint') : t('nav.memoryTidyOff')
            }
            onClick={runMemoryTidy}
          >
            <Moon size={12} />
            {t('nav.memoryTidyRun')}
          </button>
          <button
            type='button'
            className='demo-toggle'
            onClick={() =>
              window.dispatchEvent(new Event('llm-demo:fill-sample'))
            }
          >
            <ImagePlus size={12} />
            {t('params.fromSource')}
          </button>
          <div className='divider' />
          <select
            className='filter-select'
            value={language}
            onChange={(event) =>
              setLanguage(event.target.value as typeof language)
            }
            aria-label={t('common.language')}
          >
            {languages.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </select>
          {onOpenPanel ? (
            <div className='stack-row' style={{ marginTop: 6 }}>
              <button
                type='button'
                className='secondary-button'
                onClick={() => openPanel('assets')}
              >
                {t('asset.title')}
              </button>
              <button
                type='button'
                className='secondary-button'
                onClick={() => openPanel('artifacts')}
              >
                {t('nav.artifacts')}
              </button>
              <button
                type='button'
                className='secondary-button'
                onClick={() => openPanel('coverage')}
              >
                {t('nav.coverage')}
              </button>
            </div>
          ) : null}
          <div className='divider' />
          <div className='ledger-line'>
            {t('nav.refunds', { count: n(flags.failedRefunded) })}
            <br />
            {t('nav.ledgerCharged')} ⚡{charged.toFixed(2)} ·{' '}
            {t('nav.ledgerRefunded')} ⚡{refunded.toFixed(2)} ·{' '}
            {t('nav.ledgerTasks')} {tasks.length}
          </div>
          <div className='divider' />
          <button
            type='button'
            className='secondary-button danger-button'
            style={{ width: '100%' }}
            onClick={() => {
              window.dispatchEvent(new Event('llm-demo:close-drawer'))
              setConfirm(true)
            }}
          >
            <RotateCcw size={12} /> {t('nav.resetDemo')}
          </button>
          <p className='ledger-line' style={{ marginTop: 8 }}>
            {t('common.demoDisclaimer')}
          </p>
        </div>
      ) : null}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('nav.resetDemo')}
        desc={t('nav.resetScope')}
        handleConfirm={() => void reset()}
        cancelBtnText={t('common.cancel')}
        confirmText={t('common.reset')}
        destructive
      />
    </div>
  )
}
