import {
  Archive,
  BookOpenText,
  Brain,
  ChartColumn,
  CircleHelp,
  FileText,
  Film,
  Gauge,
  Globe,
  History,
  Image,
  Layers,
  Moon,
  Music,
  Network,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Telescope,
  Video,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

import { toIntlLocale } from '@/i18n/languages'

import {
  DEFAULT_SETTINGS,
  SETTING_ROWS,
  type SettingRow,
} from '../data/settings'
import type { MessageKey } from '../i18n/messages'
import { useDemoStore } from '../store'
import type { SettingsState } from '../types'
import { Stepper, Switch, useT } from './common'
import { Dialog } from './dialog'

const GROUP_KEYS = {
  tools: 'settings.tools',
  generation: 'settings.generation',
  limits: 'settings.limits',
} as const

function GroupIcon({ group }: { group: keyof typeof GROUP_KEYS }) {
  const icons = {
    tools: Sparkles,
    generation: WandSparkles,
    limits: Gauge,
  } as const
  const Icon = icons[group]
  return <Icon size={15} />
}

const ROW_ICONS: Record<string, LucideIcon> = {
  webSearch: Globe,
  pageRead: BookOpenText,
  carryHistory: Layers,
  historyRecall: History,
  longTermMemory: Brain,
  autoRecall: Sparkles,
  crossChatRecall: Network,
  memoryTidy: Moon,
  contextOptimize: Archive,
  docSummary: FileText,
  deepResearch: Telescope,
  imageGen: Image,
  videoGen: Video,
  audioGen: Music,
  docGen: FileText,
  mediaProcess: Film,
  mindmap: Network,
  chart: ChartColumn,
  webGen: Globe,
}

export function AdvancedSettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, language } = useT()
  const settings = useDemoStore((state) => state.settings)
  const saveSettings = useDemoStore((state) => state.saveSettings)
  const setToast = useDemoStore((state) => state.setToast)
  const [draft, setDraft] = useState<SettingsState>({ ...settings })

  useEffect(() => {
    if (open) setDraft({ ...settings })
  }, [open, settings])

  const update = <K extends keyof SettingsState>(
    key: K,
    value: SettingsState[K]
  ) => {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  const save = () => {
    saveSettings(draft)
    setToast({
      id: `settings-${Date.now()}`,
      title: t('common.savedLocally'),
      description: t('settings.subtitle'),
      variant: 'success',
    })
    onOpenChange(false)
  }

  const numberFormat = new Intl.NumberFormat(toIntlLocale(language) ?? 'en', {
    maximumFractionDigits: 0,
  })

  const disabled = (row: SettingRow): boolean => {
    if (row.childOf && !draft[row.childOf]) return true
    if (row.disabledByDeepResearch && draft.deepResearch) return true
    return false
  }

  const renderRow = (row: SettingRow) => {
    const label = t(row.labelKey as MessageKey)
    const tip = t(row.tooltipKey as MessageKey)
    const isDisabled = disabled(row)
    const RowIcon = row.group === 'limits' ? null : ROW_ICONS[row.key]
    const options = row.options ?? []
    const optionIndex = options.indexOf(String(draft[row.key]))
    const stepOption = (direction: number) => {
      const next = Math.min(
        options.length - 1,
        Math.max(0, optionIndex + direction)
      )
      update(row.key, options[next] as never)
    }
    return (
      <div
        className='gjsz-row'
        key={row.key}
        data-child={Boolean(row.childOf)}
        data-token={row.key === 'maxSubmitTokens' || row.key === 'taskBudget'}
        data-key={row.key}
      >
        <div className='gjsz-row-main'>
          {RowIcon ? (
            <span className='gjsz-row-icon' aria-hidden='true'>
              <RowIcon size={14} />
            </span>
          ) : null}
          <span className='gjsz-row-label'>{label}</span>
          {row.badge ? (
            <span className={`gjsz-fee-tag tag-${row.badge}`}>
              {t(`settings.badge.${row.badge}` as MessageKey)}
            </span>
          ) : null}
          <button
            type='button'
            className='gjsz-help'
            title={tip}
            aria-label={tip}
          >
            <CircleHelp size={14} />
          </button>
        </div>
        {row.kind === 'switch' ? (
          <Switch
            checked={Boolean(draft[row.key])}
            disabled={isDisabled}
            label={label}
            onChange={(value) => update(row.key, value as never)}
          />
        ) : null}
        {row.kind === 'select' ? (
          <div className='gjsz-stepper' data-disabled={isDisabled}>
            <button
              type='button'
              aria-label={`${label} -`}
              disabled={isDisabled || optionIndex <= 0}
              onClick={() => stepOption(-1)}
            >
              −
            </button>
            <span
              className={
                String(draft[row.key]) === 'auto'
                  ? 'gjsz-stepper-val gjsz-stepper-val-auto'
                  : 'gjsz-stepper-val'
              }
            >
              {String(draft[row.key]) === 'auto'
                ? t('settings.recentTurnsAuto')
                : String(draft[row.key])}
            </span>
            <button
              type='button'
              aria-label={`${label} +`}
              disabled={isDisabled || optionIndex >= options.length - 1}
              onClick={() => stepOption(1)}
            >
              +
            </button>
          </div>
        ) : null}
        {row.kind === 'number' ? (
          <Stepper
            value={Number(draft[row.key])}
            min={row.min ?? 0}
            max={row.max ?? 100}
            step={row.step ?? 1}
            label={label}
            disabled={isDisabled}
            format={(value) => numberFormat.format(value)}
            onChange={(value) => update(row.key, value as never)}
          />
        ) : null}
      </div>
    )
  }

  const renderGroupRows = (rows: SettingRow[]) => {
    const nodes: ReactNode[] = []
    rows.forEach((row) => {
      if (row.childOf) return
      nodes.push(renderRow(row))
      const children = rows.filter((item) => item.childOf === row.key)
      if (children.length > 0) {
        nodes.push(
          <div className='gjsz-sub-rows' key={`${row.key}-children`}>
            {children.map(renderRow)}
          </div>
        )
      }
    })
    return nodes
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('settings.title')}
      description={
        <>
          <span className='gjsz-subtitle'>{t('settings.subtitle')}</span>
          <span className='gjsz-header-hint'>{t('settings.headerHint')}</span>
          <span className='gjsz-header-hint gjsz-header-hint-fee'>
            {t('settings.feeHint')}
          </span>
        </>
      }
      headerIcon={
        <div className='gjsz-header-icon'>
          <SlidersHorizontal size={20} />
        </div>
      }
      headingClassName='gjsz-title-group'
      descriptionClassName='gjsz-description-slot'
      headerActions={
        <button
          type='button'
          className='gjsz-reset'
          onClick={() => setDraft({ ...DEFAULT_SETTINGS })}
        >
          <RotateCcw size={12} /> {t('settings.restore')}
        </button>
      }
      titleClassName='gjsz-title-slot'
      headerClassName='gjsz-header-slot gjsz-header'
      contentClassName='gjsz-panel sm:max-w-none'
      contentHeight='579.58px'
      bodyClassName='gjsz-body'
      footerClassName='gjsz-footer'
      footer={
        <button type='button' className='gjsz-save' onClick={save}>
          {t('common.save')}
        </button>
      }
    >
      <div
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
            event.preventDefault()
            save()
          }
        }}
      >
        {(['tools', 'generation', 'limits'] as const).map((group) => (
          <div className='gjsz-card' key={group}>
            <div className='gjsz-card-label'>
              <span aria-hidden='true'>
                <GroupIcon group={group} />
              </span>
              <span>{t(GROUP_KEYS[group])}</span>
            </div>
            {group === 'limits' ? null : (
              <p className='gjsz-card-sub'>
                {t(`settings.group.${group}Desc` as MessageKey)}
              </p>
            )}
            <div className='gjsz-rows'>
              {renderGroupRows(
                SETTING_ROWS.filter((row) => row.group === group)
              )}
            </div>
          </div>
        ))}
      </div>
    </Dialog>
  )
}
