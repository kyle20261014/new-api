import {
  Check,
  CircleHelp,
  Clock3,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { useEffect, useState, type ReactElement } from 'react'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'

import {
  getDemoChannels,
  channelUnit,
  CHANNEL_STRATEGIES,
  type ChannelStrategy,
} from '../data/channels'
import type { MessageKey } from '../i18n/messages'
import { useDemoStore } from '../store'
import type { ChannelInfo } from '../types'
import { useT } from './common'
import { Dialog } from './dialog'

import '../channel-source.css'

const scope = { 'data-v-4bb8674a': '' }
const cardScope = { 'data-v-2edf0b07': '' }
const STRATEGY_ICONS = {
  auto: [
    '#AB47BC',
    'M512 64l118 330 330 118-330 118-118 330-118-330L64 512l330-118z',
  ],
  price: [
    '#FFA726',
    'M808.99 79.466h-97.602l-199.993 354.22-197.59-354.22h-98.795l243.374 432.526h-207.238v68.674h218.078v90.374h-218.078v69.869h218.078v203.623h84.34v-203.623h220.482v-69.869h-220.482v-90.374h220.482v-68.674h-209.642z',
  ],
  speed: [
    '#64B5F6',
    'M753.152 479.4368H613.376c-12.5952 0-22.2208-11.3664-20.1728-23.7568l49.7664-304.8448c3.2768-19.968-21.4016-32.0512-35.2256-17.3056L255.8976 510.0544c-12.1856 13.1072-2.9696 34.5088 14.9504 34.5088H410.624c12.5952 0 22.2208 11.3664 20.1728 23.7568l-49.7664 304.8448c-3.2768 19.968 21.4016 32.0512 35.2256 17.3056l351.8464-376.5248c12.288-13.1072 2.9696-34.5088-14.9504-34.5088z',
  ],
  success: [
    '#4CAF50',
    'M247.852 988.18c-31.56 13.907-66.391-11.4-62.917-45.713l29.12-287.61L21.444 439.295c-22.98-25.718-9.675-66.665 24.032-73.964l282.531-61.181L473.501 54.352c17.358-29.803 60.412-29.803 77.77 0l145.494 249.797 282.531 61.18c33.707 7.3 47.012 48.247 24.032 73.965l-192.61 215.564 29.12 287.609c3.473 34.313-31.358 59.62-62.918 45.712L512.386 871.608 247.852 988.179z',
  ],
} as const

export function ChannelPicker(props: {
  modelId: string
  trigger: ReactElement
}) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const [manage, setManage] = useState(false)
  const [help, setHelp] = useState(false)
  const [hover, setHover] = useState<ChannelStrategy | null>(null)
  const [side, setSide] = useState<'top' | 'bottom'>('top')
  const strategy = useDemoStore((state) => state.channelStrategy)
  const selected = useDemoStore((state) => state.channelId)
  const enabled = useDemoStore((state) => state.enabledChannelIds)
  const custom = useDemoStore((state) => state.customChannels)
  const setStrategy = useDemoStore((state) => state.setChannelStrategy)
  const setChannel = useDemoStore((state) => state.setChannel)
  const latencyLabel = (latency: number | null) => {
    if (latency === null) return t('channel.unavailable')
    if (latency < 60) return t('channel.seconds', { seconds: latency })
    return t('channel.duration', {
      minutes: Math.floor(latency / 60),
      seconds: Math.round(latency % 60),
    })
  }
  const channels = [...getDemoChannels(props.modelId), ...custom].filter(
    (item) => enabled.includes(item.id)
  )
  const activeStrategy =
    CHANNEL_STRATEGIES.find((item) => item.id === (hover ?? strategy)) ??
    CHANNEL_STRATEGIES[0]
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={props.trigger}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            const above = rect.top - 24
            const below = window.innerHeight - rect.bottom - 24
            setSide(above < 360 && below > above ? 'bottom' : 'top')
          }}
        />
        <PopoverContent
          {...scope}
          side={side}
          align='start'
          sideOffset={8}
          collisionPadding={16}
          className='channel-popup'
          style={{
            width: Math.min(380, Math.max(window.innerWidth - 32, 240)),
          }}
        >
          <div {...scope} className='popup-header'>
            <PopoverTitle {...scope} className='popup-title'>
              {t('channel.title')}
            </PopoverTitle>
            <Button
              {...scope}
              variant='ghost'
              className='explain-link h-auto'
              onClick={() => setHelp(true)}
            >
              <CircleHelp size={14} />
              {t('channel.help')}
            </Button>
          </div>
          <div {...scope} className='smart-section'>
            <div {...scope} className='smart-header'>
              <span {...scope} className='smart-title'>
                <ShieldCheck size={16} />
                {t('channel.smart')}
              </span>
              <span {...scope} className='smart-badge'>
                {t('channel.auto')}
              </span>
            </div>
            <div {...scope} className='smart-grid'>
              {CHANNEL_STRATEGIES.map((item) => (
                <Button
                  {...scope}
                  key={item.id}
                  variant='ghost'
                  aria-pressed={!selected && strategy === item.id}
                  className={`smart-cell h-auto ${!selected && strategy === item.id ? 'smart-cell-selected' : ''}`}
                  onMouseEnter={() => setHover(item.id)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => {
                    setStrategy(item.id)
                    setChannel(null)
                    setOpen(false)
                  }}
                >
                  <span
                    {...scope}
                    className='cell-icon'
                    style={{ color: STRATEGY_ICONS[item.id][0] }}
                  >
                    <svg
                      width='16'
                      height='16'
                      viewBox='0 0 1024 1024'
                      aria-hidden='true'
                    >
                      <path
                        d={STRATEGY_ICONS[item.id][1]}
                        fill='currentColor'
                      />
                    </svg>
                  </span>
                  <span {...scope} className='cell-name'>
                    {t(item.labelKey as MessageKey)}
                  </span>
                  {!selected && strategy === item.id ? (
                    <Check {...scope} className='cell-check' size={14} />
                  ) : null}
                </Button>
              ))}
            </div>
            <div {...scope} className='smart-active-desc'>
              {t(activeStrategy.descKey as MessageKey)}
            </div>
          </div>
          <div {...scope} className='section-divider'>
            <span {...scope} className='divider-text'>
              {t('channel.specified')}
            </span>
            <Button
              {...scope}
              variant='ghost'
              className='manage-btn h-auto'
              aria-label={t('channel.manage')}
              onClick={() => {
                setOpen(false)
                setManage(true)
              }}
            >
              <svg
                width='12'
                height='12'
                viewBox='0 0 24 24'
                fill='none'
                stroke='currentColor'
                strokeWidth='2'
                strokeLinecap='round'
                strokeLinejoin='round'
                aria-hidden='true'
              >
                <path d='M12 15a3 3 0 100-6 3 3 0 000 6z' />
                <path d='M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 0011 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H5a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 006.6 11a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H11a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V11a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z' />
              </svg>
              {t('channel.manageShort')}
            </Button>
          </div>
          <div {...scope} className='channel-list'>
            {channels.map((channel) => (
              <Button
                {...scope}
                key={channel.id}
                variant='ghost'
                aria-pressed={selected === channel.id}
                className={`channel-item h-auto w-full ${selected === channel.id ? 'channel-item-selected' : ''}`}
                onClick={() => {
                  setChannel(channel.id)
                  setOpen(false)
                }}
              >
                <span {...cardScope} className='qudao-ka'>
                  <span {...cardScope} className='channel-header'>
                    <span {...cardScope} className='channel-name'>
                      {channel.name}
                    </span>
                    <span {...cardScope} className='channel-stats'>
                      <span
                        {...cardScope}
                        className='stat-item success-rate rate-high'
                      >
                        ★ {channel.success}%
                      </span>
                      <span {...cardScope} className='stat-item response-time'>
                        <Clock3 size={12} />
                        {latencyLabel(channel.latency)}
                      </span>
                    </span>
                  </span>
                  <span {...cardScope} className='channel-price'>
                    ⚡{channel.inputPrice ?? '—'}
                    {channelUnit(props.modelId) === 'channel.perMillion'
                      ? ` / ${channel.outputPrice ?? '—'}`
                      : ''}
                    {t(channelUnit(props.modelId))}
                  </span>
                </span>
              </Button>
            ))}
            {!channels.length ? (
              <p {...scope} className='channel-empty-tip'>
                {t('nav.noChannel')}
              </p>
            ) : null}
          </div>
        </PopoverContent>
      </Popover>
      <ChannelDialog
        open={manage}
        onOpenChange={setManage}
        modelId={props.modelId}
      />
      <Dialog open={help} onOpenChange={setHelp} title={t('channel.help')}>
        <p>{t('channel.autoDesc')}</p>
        <p>{t('channel.helpBody')}</p>
      </Dialog>
    </>
  )
}

export function ChannelDialog({
  open,
  onOpenChange,
  modelId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  modelId: string
}) {
  const { t } = useT()
  const vendorLabel = (value: string) => {
    if (value === '自建') return t('channel.vendorSelf')
    if (value === '官方直连') return t('channel.vendorOfficial')
    return value
  }
  const [name, setName] = useState('')
  const [vendor, setVendor] = useState('自建')
  const [draftStrategy, setDraftStrategy] = useState<
    'auto' | 'price' | 'speed' | 'success'
  >('auto')
  const [draftChannelId, setDraftChannelId] = useState<string | null>(null)
  const [draftCustomChannels, setDraftCustomChannels] = useState<ChannelInfo[]>(
    []
  )
  const [draftEnabledIds, setDraftEnabledIds] = useState<string[]>([])
  const [manageError, setManageError] = useState('')
  const strategy = useDemoStore((state) => state.channelStrategy)
  const channelId = useDemoStore((state) => state.channelId)
  const enabledChannelIds = useDemoStore((state) => state.enabledChannelIds)
  const customChannels = useDemoStore((state) => state.customChannels)
  const setStrategy = useDemoStore((state) => state.setChannelStrategy)
  const setChannel = useDemoStore((state) => state.setChannel)
  const setEnabledChannels = useDemoStore((state) => state.setEnabledChannels)
  const addChannel = useDemoStore((state) => state.addChannel)
  const removeChannel = useDemoStore((state) => state.removeChannel)
  const channels = [...getDemoChannels(modelId), ...draftCustomChannels]

  useEffect(() => {
    if (!open) return
    setDraftStrategy(strategy)
    setDraftChannelId(channelId)
    setDraftCustomChannels(customChannels)
    setDraftEnabledIds(
      [...getDemoChannels(modelId), ...customChannels]
        .filter((channel) => enabledChannelIds.includes(channel.id))
        .map((channel) => channel.id)
    )
    setManageError('')
  }, [open, strategy, channelId, customChannels, enabledChannelIds, modelId])

  const create = () => {
    const trimmed = name.trim()
    if (!trimmed) return
    const channel: ChannelInfo = {
      id: `custom-${Date.now()}`,
      name: trimmed,
      vendor,
      success: 92,
      latency: 4.2,
      inputPrice: 3.2,
      outputPrice: 12.8,
    }
    setDraftCustomChannels((current) => [...current, channel])
    setDraftEnabledIds((current) => [...current, channel.id])
    setDraftChannelId(channel.id)
    setName('')
  }

  const save = () => {
    const applicable = draftEnabledIds.filter((id) =>
      channels.some((channel) => channel.id === id)
    )
    if (!applicable.length) {
      setManageError(t('channel.atLeastOne'))
      return
    }
    for (const channel of customChannels) {
      if (!draftCustomChannels.some((item) => item.id === channel.id)) {
        removeChannel(channel.id)
      }
    }
    for (const channel of draftCustomChannels) {
      if (!customChannels.some((item) => item.id === channel.id)) {
        addChannel(channel)
      }
    }
    setStrategy(draftStrategy)
    setEnabledChannels([
      ...enabledChannelIds.filter(
        (id) =>
          ![...getDemoChannels(modelId), ...customChannels].some(
            (channel) => channel.id === id
          ) || applicable.includes(id)
      ),
      ...applicable.filter((id) => !enabledChannelIds.includes(id)),
    ])
    setChannel(
      draftChannelId && draftEnabledIds.includes(draftChannelId)
        ? draftChannelId
        : null
    )
    onOpenChange(false)
  }

  const toggleEnabled = (id: string) => {
    setDraftEnabledIds((current) => {
      if (current.includes(id)) {
        if (current.length === 1) {
          setManageError(t('channel.atLeastOne'))
          return current
        }
        return current.filter((item) => item !== id)
      }
      setManageError('')
      return [...current, id]
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('channel.manage')}
      contentClassName='sm:max-w-xl'
      footer={
        <>
          <button
            type='button'
            className='secondary-button'
            onClick={() => onOpenChange(false)}
          >
            {t('common.cancel')}
          </button>
          <button type='button' className='primary-button' onClick={save}>
            {t('common.save')}
          </button>
        </>
      }
    >
      <div>
        <div className='stack-row channel-manage-form'>
          <input
            className='form-input grow'
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('channel.namePlaceholder')}
            aria-label={t('channel.namePlaceholder')}
          />
          <select
            className='filter-select'
            value={vendor}
            onChange={(event) => setVendor(event.target.value)}
            aria-label={t('channel.vendorLabel')}
          >
            <option value='自建'>{t('channel.vendorSelf')}</option>
            <option value='ABX'>ABX</option>
            <option value='ZG'>ZG</option>
            <option value='官方直连'>{t('channel.vendorOfficial')}</option>
          </select>
          <button type='button' className='primary-button' onClick={create}>
            <Plus size={12} /> {t('common.add')}
          </button>
        </div>
        <div className='divider' />
        <div className='section-label'>
          {t('channel.participate', { count: draftEnabledIds.length })}
        </div>
        {manageError ? (
          <div className='form-error' role='alert'>
            {manageError}
          </div>
        ) : null}
        <div className='channel-list'>
          {channels.map((channel) => (
            <div key={channel.id} className='channel-row'>
              <input
                type='checkbox'
                aria-label={t('channel.participateOne', {
                  name: channel.name,
                })}
                checked={draftEnabledIds.includes(channel.id)}
                onChange={() => toggleEnabled(channel.id)}
              />
              <div className='grow'>
                <div className='channel-name'>{channel.name}</div>
                <div className='channel-meta'>
                  <span>{vendorLabel(channel.vendor)}</span>
                  <span>
                    {t('channel.successRate')} {channel.success}%
                  </span>
                </div>
              </div>
              {channel.id.startsWith('custom-') ? (
                <button
                  type='button'
                  className='icon-button'
                  aria-label={t('common.delete')}
                  onClick={() => {
                    if (
                      draftEnabledIds.length === 1 &&
                      draftEnabledIds.includes(channel.id)
                    ) {
                      setManageError(t('channel.atLeastOne'))
                      return
                    }
                    setDraftCustomChannels((current) =>
                      current.filter((item) => item.id !== channel.id)
                    )
                    setDraftEnabledIds((current) =>
                      current.filter((id) => id !== channel.id)
                    )
                    setDraftChannelId((current) =>
                      current === channel.id ? null : current
                    )
                  }}
                >
                  <Trash2 size={13} />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  )
}
