/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import {
  Copy,
  ExternalLink,
  Plug,
  Terminal,
  TerminalSquare,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { fetchTokenKey } from '@/features/keys/api'
import {
  CC_SWITCH_APP_CONFIGS,
  buildCCSwitchURL,
  type CCSwitchAppType,
} from '@/features/keys/lib/cc-switch'
import type { ApiKey } from '@/features/keys/types'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

type ClientTab = 'cc-switch' | 'openai' | 'claude-code'

const CC_SWITCH_DOWNLOAD_URL =
  'https://github.com/farion1231/cc-switch/releases'

const CC_SWITCH_APP_ORDER: CCSwitchAppType[] = ['codex', 'claude', 'gemini']

const CLAUDE_ENV_MODEL_FIELDS = [
  { key: 'model', envVar: 'ANTHROPIC_MODEL', labelKey: 'Primary Model' },
  {
    key: 'haikuModel',
    envVar: 'ANTHROPIC_DEFAULT_HAIKU_MODEL',
    labelKey: 'Haiku Model',
  },
  {
    key: 'sonnetModel',
    envVar: 'ANTHROPIC_DEFAULT_SONNET_MODEL',
    labelKey: 'Sonnet Model',
  },
  {
    key: 'opusModel',
    envVar: 'ANTHROPIC_DEFAULT_OPUS_MODEL',
    labelKey: 'Opus Model',
  },
] as const

export interface ConnectClientDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  apiKey: ApiKey | null
  baseUrl: string
  models: string[]
}

function normalizeOriginBase(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '')
  if (trimmed.endsWith('/v1')) return trimmed.slice(0, -3)
  return trimmed
}

export function ConnectClientDialog(props: ConnectClientDialogProps) {
  const { t } = useTranslation()
  const { copyToClipboard } = useCopyToClipboard({ notify: false })

  const [activeTab, setActiveTab] = useState<ClientTab>('cc-switch')
  const [ccApp, setCcApp] = useState<CCSwitchAppType>('codex')
  const [ccName, setCcName] = useState<string>(
    CC_SWITCH_APP_CONFIGS.codex.defaultName
  )
  const [ccModels, setCcModels] = useState<Record<string, string>>({})
  const [claudeModels, setClaudeModels] = useState<Record<string, string>>({})

  const [resolvedKey, setResolvedKey] = useState<string>('')
  const [loadingKey, setLoadingKey] = useState(false)
  const [keyError, setKeyError] = useState(false)

  const keyId = props.apiKey?.id
  const keyName = props.apiKey?.name ?? ''

  useEffect(() => {
    if (!props.open || !keyId) {
      return
    }
    let cancelled = false
    setLoadingKey(true)
    setKeyError(false)
    setResolvedKey('')

    void fetchTokenKey(keyId)
      .then((res) => {
        if (cancelled) return
        if (res.success && res.data?.key) {
          const fullKey = res.data.key.startsWith('sk-')
            ? res.data.key
            : `sk-${res.data.key}`
          setResolvedKey(fullKey)
        } else {
          setKeyError(true)
        }
      })
      .catch(() => {
        if (!cancelled) setKeyError(true)
      })
      .finally(() => {
        if (!cancelled) setLoadingKey(false)
      })

    return () => {
      cancelled = true
    }
  }, [keyId, props.open])

  useEffect(() => {
    if (props.open) {
      setActiveTab('cc-switch')
      setCcApp('codex')
      setCcName(keyName || CC_SWITCH_APP_CONFIGS.codex.defaultName)
      setCcModels({})
      setClaudeModels({})
    }
  }, [keyName, props.open])

  const normalizedBase = useMemo(
    () => normalizeOriginBase(props.baseUrl),
    [props.baseUrl]
  )
  const openaiBaseUrl = `${normalizedBase}/v1`
  const modelOptions = useMemo(
    () => props.models.map((item) => ({ value: item, label: item })),
    [props.models]
  )

  const displayKeyValue = useMemo(() => {
    if (resolvedKey) return resolvedKey
    if (props.apiKey?.key) {
      return props.apiKey.key.startsWith('sk-')
        ? props.apiKey.key
        : `sk-${props.apiKey.key}`
    }
    return 'sk-...'
  }, [props.apiKey?.key, resolvedKey])

  const claudeEnvSnippet = useMemo(() => {
    const lines = [
      `export ANTHROPIC_BASE_URL="${normalizedBase}"`,
      `export ANTHROPIC_AUTH_TOKEN="${displayKeyValue}"`,
    ]
    for (const field of CLAUDE_ENV_MODEL_FIELDS) {
      const value = claudeModels[field.key]?.trim()
      if (value) {
        lines.push(`export ${field.envVar}="${value}"`)
      }
    }
    return lines.join('\n')
  }, [claudeModels, displayKeyValue, normalizedBase])

  const handleCcAppChange = (nextApp: CCSwitchAppType) => {
    setCcApp(nextApp)
    if (!keyName) {
      setCcName(CC_SWITCH_APP_CONFIGS[nextApp].defaultName)
    }
    setCcModels({})
  }

  const ensureRealKey = async (): Promise<string | null> => {
    if (resolvedKey) return resolvedKey
    if (!keyId) return null
    setLoadingKey(true)
    try {
      const res = await fetchTokenKey(keyId)
      if (res.success && res.data?.key) {
        const fullKey = res.data.key.startsWith('sk-')
          ? res.data.key
          : `sk-${res.data.key}`
        setResolvedKey(fullKey)
        setKeyError(false)
        return fullKey
      }
      handleServerError(res, t('Failed to retrieve API key'))
      return null
    } catch (error) {
      handleServerError(error, t('Failed to retrieve API key'))
      return null
    } finally {
      setLoadingKey(false)
    }
  }

  const handleOpenCcSwitch = async () => {
    if (!ccModels.model) {
      toast.warning(t('Please select a primary model'))
      return
    }
    const realKey = await ensureRealKey()
    if (!realKey) return
    const url = buildCCSwitchURL(
      ccApp,
      ccName.trim() || CC_SWITCH_APP_CONFIGS[ccApp].defaultName,
      ccModels,
      realKey,
      normalizedBase
    )
    window.open(url, '_blank')
  }

  const handleCopyCcSwitchUrl = async () => {
    if (!ccModels.model) {
      toast.warning(t('Please select a primary model'))
      return
    }
    const realKey = await ensureRealKey()
    if (!realKey) return
    const url = buildCCSwitchURL(
      ccApp,
      ccName.trim() || CC_SWITCH_APP_CONFIGS[ccApp].defaultName,
      ccModels,
      realKey,
      normalizedBase
    )
    const ok = await copyToClipboard(url)
    if (ok) {
      toast.success(t('Copied to clipboard'))
    } else {
      toast.error(t('Failed to copy to clipboard'))
    }
  }

  const tabs: Array<{ id: ClientTab; label: string; icon: typeof Plug }> = [
    { id: 'cc-switch', label: t('CC Switch'), icon: Plug },
    {
      id: 'openai',
      label: t('OpenAI Compatible (General)'),
      icon: TerminalSquare,
    },
    { id: 'claude-code', label: t('Claude Code'), icon: Terminal },
  ]

  const currentCcConfig = CC_SWITCH_APP_CONFIGS[ccApp]

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Connect to client')}
      description={
        keyName
          ? `${t('Choose a client to copy config or launch directly.')} · ${keyName}`
          : t('Choose a client to copy config or launch directly.')
      }
      contentClassName='sm:max-w-2xl'
      contentHeight='auto'
      bodyClassName='p-0'
    >
      <div className='grid gap-4 sm:grid-cols-[12.5rem_minmax(0,1fr)]'>
        <nav
          aria-label={t('Client options')}
          className='flex gap-1.5 overflow-x-auto pb-1 sm:flex-col sm:border-r sm:pr-4 sm:pb-0'
        >
          {tabs.map((tab) => {
            const Icon = tab.icon
            const selected = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type='button'
                onClick={() => setActiveTab(tab.id)}
                aria-current={selected ? 'page' : undefined}
                className={cn(
                  'focus-visible:ring-ring flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors outline-none focus-visible:ring-2 sm:w-full sm:text-sm',
                  selected
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                )}
              >
                <Icon className='size-4 shrink-0' aria-hidden='true' />
                <span className='truncate'>{tab.label}</span>
              </button>
            )
          })}
        </nav>

        <div className='min-w-0 space-y-4'>
          {activeTab === 'cc-switch' && (
            <div className='space-y-4'>
              <p className='text-muted-foreground text-xs leading-relaxed'>
                {t(
                  'Desktop provider switcher for Claude Code, Codex, and Gemini CLI — import this key in one click.'
                )}
              </p>

              <div className='space-y-2'>
                <Label required>{t('Target application')}</Label>
                <div className='bg-muted/60 inline-flex rounded-full p-1'>
                  {CC_SWITCH_APP_ORDER.map((appKey) => {
                    const active = ccApp === appKey
                    return (
                      <button
                        key={appKey}
                        type='button'
                        onClick={() => handleCcAppChange(appKey)}
                        className={cn(
                          'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                          active
                            ? 'bg-background text-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {CC_SWITCH_APP_CONFIGS[appKey].label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className='space-y-2'>
                <Label htmlFor='overview-cc-switch-name'>
                  {t('Configuration name')}
                </Label>
                <Input
                  id='overview-cc-switch-name'
                  value={ccName}
                  onChange={(event) => setCcName(event.target.value)}
                  placeholder={currentCcConfig.defaultName}
                />
              </div>

              <div className='grid gap-3 sm:grid-cols-2'>
                {currentCcConfig.modelFields.map((field) => (
                  <div
                    key={field.key}
                    className={cn(
                      'space-y-2',
                      currentCcConfig.modelFields.length === 1 &&
                        'sm:col-span-2'
                    )}
                  >
                    <Label
                      htmlFor={`overview-cc-switch-${field.key}`}
                      required={field.required}
                    >
                      {t(field.labelKey)}
                    </Label>
                    <Combobox
                      id={`overview-cc-switch-${field.key}`}
                      aria-label={t(field.labelKey)}
                      options={modelOptions}
                      value={ccModels[field.key] || ''}
                      onValueChange={(value) =>
                        setCcModels((prev) => ({
                          ...prev,
                          [field.key]: value ?? '',
                        }))
                      }
                      placeholder={t('Select model')}
                      emptyText={t('No models found')}
                    />
                  </div>
                ))}
              </div>

              <div className='flex flex-wrap items-center gap-2 pt-1'>
                <Button
                  className='rounded-full'
                  disabled={loadingKey}
                  onClick={() => void handleOpenCcSwitch()}
                >
                  {t('Open CC Switch')}
                </Button>
                <Button
                  variant='outline'
                  className='rounded-full'
                  disabled={loadingKey}
                  onClick={() => void handleCopyCcSwitchUrl()}
                >
                  <Copy data-icon='inline-start' />
                  {t('Copy link')}
                </Button>
              </div>

              <p className='text-muted-foreground text-xs'>
                {t('No response? Install CC Switch first.')}{' '}
                <a
                  href={CC_SWITCH_DOWNLOAD_URL}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='text-primary inline-flex items-center gap-1 hover:underline'
                >
                  {t('Download CC Switch')}
                  <ExternalLink className='size-3' aria-hidden='true' />
                </a>
              </p>
            </div>
          )}

          {activeTab === 'openai' && (
            <div className='space-y-4'>
              <p className='text-muted-foreground text-xs leading-relaxed'>
                {t(
                  'For any OpenAI-compatible SDK or client: paste the Base URL and API key.'
                )}
              </p>

              <div className='space-y-2.5'>
                <div className='bg-muted/40 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5'>
                  <div className='min-w-0'>
                    <div className='text-muted-foreground text-[11px] font-medium'>
                      {t('Base URL')}
                    </div>
                    <code className='block truncate font-mono text-xs'>
                      {openaiBaseUrl}
                    </code>
                  </div>
                  <CopyButton
                    value={openaiBaseUrl}
                    size='sm'
                    tooltip={t('Copy URL')}
                    aria-label={`${t('Copy URL')}: ${openaiBaseUrl}`}
                  />
                </div>

                <div className='bg-muted/40 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5'>
                  <div className='min-w-0 flex-1'>
                    <div className='text-muted-foreground text-[11px] font-medium'>
                      {t('API Key')}
                    </div>
                    {loadingKey ? (
                      <Skeleton className='mt-1 h-4 w-48' />
                    ) : (
                      <code className='block truncate font-mono text-xs'>
                        {displayKeyValue}
                      </code>
                    )}
                    {keyError && (
                      <p className='text-destructive mt-1 text-[11px]'>
                        {t('Failed to retrieve API key')}
                      </p>
                    )}
                  </div>
                  {!loadingKey && (
                    <CopyButton
                      value={displayKeyValue}
                      size='sm'
                      tooltip={t('Copy API Key')}
                      aria-label={t('Copy API Key')}
                    />
                  )}
                </div>
              </div>

              <ol className='text-muted-foreground list-decimal space-y-1.5 pl-4 text-xs leading-relaxed'>
                <li>
                  {t(
                    'Open your client settings and select an OpenAI-compatible provider.'
                  )}
                </li>
                <li>
                  {t(
                    'Paste the Base URL and API key, then pick a model name from the model catalog.'
                  )}
                </li>
              </ol>
            </div>
          )}

          {activeTab === 'claude-code' && (
            <div className='space-y-4'>
              <p className='text-muted-foreground text-xs leading-relaxed'>
                {t(
                  'Point the Claude Code CLI to this API key via environment variables.'
                )}
              </p>

              <div className='grid gap-3 sm:grid-cols-2'>
                {CLAUDE_ENV_MODEL_FIELDS.map((field) => (
                  <div key={field.key} className='space-y-1.5'>
                    <Label htmlFor={`overview-claude-${field.key}`}>
                      {t(field.labelKey)}
                    </Label>
                    <Combobox
                      id={`overview-claude-${field.key}`}
                      aria-label={t(field.labelKey)}
                      options={modelOptions}
                      value={claudeModels[field.key] || ''}
                      onValueChange={(value) =>
                        setClaudeModels((prev) => ({
                          ...prev,
                          [field.key]: value ?? '',
                        }))
                      }
                      placeholder={t('Select model')}
                      emptyText={t('No models found')}
                    />
                  </div>
                ))}
              </div>

              <div className='bg-muted/40 relative rounded-xl border p-3'>
                <div className='absolute top-2 right-2'>
                  <CopyButton
                    value={claudeEnvSnippet}
                    size='sm'
                    tooltip={t('Copy command')}
                    aria-label={t('Copy command')}
                  />
                </div>
                {loadingKey ? (
                  <div className='space-y-2 pr-8'>
                    <Skeleton className='h-4 w-56' />
                    <Skeleton className='h-4 w-64' />
                  </div>
                ) : (
                  <pre className='overflow-x-auto pr-8 font-mono text-xs leading-relaxed'>
                    <code>{claudeEnvSnippet}</code>
                  </pre>
                )}
              </div>

              <ol className='text-muted-foreground list-decimal space-y-1.5 pl-4 text-xs leading-relaxed'>
                <li>
                  {t(
                    'Paste into your terminal (or shell profile), execute it, then launch Claude Code.'
                  )}
                </li>
                <li>
                  {t(
                    'Claude Code uses the Anthropic protocol — the Base URL must not include the /v1 suffix.'
                  )}
                </li>
              </ol>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  )
}
