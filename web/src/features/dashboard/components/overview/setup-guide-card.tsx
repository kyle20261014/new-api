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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  KeyRound,
  ListChecks,
  Plug,
  RadioTower,
  ShieldCheck,
  TerminalSquare,
  Timer,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { type FormEvent, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  CardStaggerContainer,
  CardStaggerItem,
} from '@/components/page-transition'
import { Button } from '@/components/ui/button'
import { IconBadge, type IconBadgeTone } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { createApiKey, fetchTokenKey } from '@/features/keys/api'
import {
  getApiKeyFormDefaultValues,
  transformFormDataToPayload,
} from '@/features/keys/lib'
import type { ApiKey } from '@/features/keys/types'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import { useStatus } from '@/hooks/use-status'
import { formatQuota } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { MOTION_TRANSITION } from '@/lib/motion'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { ConnectClientDialog } from './connect-client-dialog'

const SETUP_GUIDE_CODE_PATTERN = [
  'const request = await client.chat.completions.create({',
  "  model: 'gpt-4.1-mini',",
  "  messages: [{ role: 'user', content: 'Hello!' }],",
  '})',
  '',
  'if (request.choices[0]?.message?.content) {',
  '  console.log(request.choices[0].message.content)',
  '}',
].join('\n')

type StepKey = 'topup' | 'key' | 'connect'

interface HeroSignal {
  label: string
  value: string
  icon: LucideIcon
  tone: IconBadgeTone
}

export interface SetupGuideCardProps {
  setupGuideId: string
  setupGuideExpanded: boolean
  onHideGuide: () => void
  remainQuota: number
  usedQuota: number
  requestCount: number
  apiKeys: ApiKey[]
  models: string[]
  primaryBaseUrl: string
  hasConfiguredRoute: boolean
  docsLink?: string
}

function normalizeChatEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  if (trimmed.endsWith('/v1/chat/completions')) return trimmed
  if (trimmed.endsWith('/v1')) return `${trimmed}/chat/completions`
  return `${trimmed}/v1/chat/completions`
}

function formatMaskedKey(rawKey?: string): string {
  if (!rawKey) return 'sk-...'
  const prefixed = rawKey.startsWith('sk-') ? rawKey : `sk-${rawKey}`
  if (prefixed.length <= 16) return prefixed
  return `${prefixed.slice(0, 10)}****${prefixed.slice(-6)}`
}

function buildCurlCommand(args: {
  endpoint: string
  apiKey: string
  model: string
}): string {
  return [
    `curl ${args.endpoint} \\`,
    '  -H "Content-Type: application/json" \\',
    `  -H "Authorization: Bearer ${args.apiKey}" \\`,
    `  -d '{"model":"${args.model}","messages":[{"role":"user","content":"Say hello in one sentence."}]}'`,
  ].join('\n')
}

function SetupGuideBackdrop() {
  return (
    <>
      <div
        className='pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_48%_120%_at_78%_0%,color-mix(in_oklch,var(--overview-accent-1)_14%,transparent)_0%,transparent_62%),linear-gradient(112deg,color-mix(in_oklch,var(--card)_94%,var(--overview-accent-2)_6%)_0%,color-mix(in_oklch,var(--card)_94%,var(--overview-accent-3)_6%)_48%,color-mix(in_oklch,var(--background)_90%,var(--overview-accent-1)_10%)_100%)] opacity-85 dark:opacity-55'
        aria-hidden='true'
      />
      <div
        className='text-foreground/5 dark:text-foreground/8 pointer-events-none absolute inset-y-0 right-0 hidden w-[58%] overflow-hidden font-mono opacity-75 sm:block'
        aria-hidden='true'
      >
        <pre className='absolute top-1 right-3 [mask-image:linear-gradient(90deg,transparent_0%,black_30%,black_82%,transparent_100%)] text-right text-[11px] leading-5 tracking-[0.38em] whitespace-pre'>
          {SETUP_GUIDE_CODE_PATTERN}
        </pre>
      </div>
      <div
        className='from-background/35 to-background/70 dark:from-background/20 dark:to-background/80 pointer-events-none absolute inset-0 bg-linear-to-b via-transparent'
        aria-hidden='true'
      />
    </>
  )
}

function RequestPreviewCard(props: {
  endpoint: string
  model: string
  activeKey: ApiKey | null
  signals: HeroSignal[]
}) {
  const { t } = useTranslation()
  const shouldReduceMotion = useReducedMotion()
  const [isCopying, setIsCopying] = useState(false)
  const { copyToClipboard } = useCopyToClipboard({ notify: false })

  const displayKey = formatMaskedKey(props.activeKey?.key)
  const ready = Boolean(props.activeKey?.id && props.model)
  const previewCurl = buildCurlCommand({
    endpoint: props.endpoint,
    apiKey: displayKey,
    model: props.model,
  })
  const previewLines = previewCurl.split('\n')

  const handleCopyRequest = async () => {
    if (!props.activeKey?.id || isCopying) return

    setIsCopying(true)
    try {
      const result = await fetchTokenKey(props.activeKey.id)
      const rawKey = result.success && result.data?.key ? result.data.key : ''
      if (!rawKey) {
        handleServerError(result, t('Failed to copy to clipboard'))
        return
      }
      const realKey = rawKey.startsWith('sk-') ? rawKey : `sk-${rawKey}`
      const realCurl = buildCurlCommand({
        endpoint: props.endpoint,
        apiKey: realKey,
        model: props.model,
      })
      const copied = await copyToClipboard(realCurl)
      if (copied) {
        toast.success(t('Copied to clipboard'))
      } else {
        toast.error(t('Failed to copy to clipboard'))
      }
    } catch (error) {
      handleServerError(error, t('Failed to copy to clipboard'))
    } finally {
      setIsCopying(false)
    }
  }

  return (
    <motion.div
      initial={shouldReduceMotion ? false : { opacity: 0, y: 10, scale: 0.98 }}
      animate={shouldReduceMotion ? undefined : { opacity: 1, y: 0, scale: 1 }}
      transition={MOTION_TRANSITION.slow}
      className='bg-background/80 relative flex flex-col justify-between overflow-hidden rounded-2xl border p-3.5 shadow-sm backdrop-blur'
    >
      {!shouldReduceMotion && (
        <motion.div
          className='via-foreground/30 pointer-events-none absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent to-transparent'
          animate={{ x: ['-100%', '100%'] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
          aria-hidden='true'
        />
      )}

      <div>
        <div className='flex items-center justify-between gap-3 border-b pb-3'>
          <div className='flex min-w-0 items-center gap-2'>
            <IconBadge tone='info'>
              <TerminalSquare />
            </IconBadge>
            <div className='min-w-0'>
              <div className='truncate text-sm font-medium'>
                {t('First API request')}
              </div>
              <div className='text-muted-foreground truncate text-xs'>
                {ready && props.activeKey
                  ? props.activeKey.name
                  : t('Create an API key to unlock the real request')}
              </div>
            </div>
          </div>
          {ready ? (
            <Button
              variant='outline'
              size='sm'
              className='h-7 gap-1.5 rounded-full px-2.5 text-xs'
              disabled={isCopying}
              onClick={() => void handleCopyRequest()}
              aria-label={t('Copy ready-to-run curl')}
            >
              <Copy data-icon='inline-start' />
              {isCopying ? t('Loading') : t('Copy')}
            </Button>
          ) : (
            <Button
              size='sm'
              variant='outline'
              className='h-7 rounded-full px-2.5 text-xs'
              render={<Link to='/keys' />}
            >
              {t('Create API Key')}
            </Button>
          )}
        </div>

        <div className='bg-foreground/[0.035] my-3 rounded-xl p-3 font-mono text-xs'>
          <div className='mb-2 flex items-center gap-1.5'>
            <span className='bg-destructive size-2 rounded-full' />
            <span className='bg-warning size-2 rounded-full' />
            <span className='bg-success size-2 rounded-full' />
          </div>
          <div className='flex flex-col gap-1 overflow-x-auto pb-1'>
            {previewLines.map((line) => (
              <code
                key={line}
                className='text-muted-foreground whitespace-pre'
                title={line}
              >
                {line}
              </code>
            ))}
          </div>
        </div>
      </div>

      <div className='grid gap-2'>
        {props.signals.map((signal) => {
          const Icon = signal.icon
          return (
            <div
              key={signal.label}
              className='bg-muted/40 flex items-center justify-between gap-3 rounded-xl px-3 py-2'
            >
              <span className='flex min-w-0 items-center gap-2'>
                <IconBadge tone={signal.tone} size='xs'>
                  <Icon />
                </IconBadge>
                <span className='truncate text-xs font-medium'>
                  {signal.label}
                </span>
              </span>
              <span className='text-muted-foreground max-w-[10rem] shrink-0 truncate font-mono text-xs'>
                {signal.value}
              </span>
            </div>
          )
        })}
      </div>
    </motion.div>
  )
}

export function SetupGuideCard(props: SetupGuideCardProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { status } = useStatus()
  const { copyToClipboard } = useCopyToClipboard({ notify: false })

  const topupCompleted = props.remainQuota > 0 || props.usedQuota > 0
  const keyCompleted = props.apiKeys.length > 0
  const connectCompleted = props.requestCount > 0

  const defaultExpandedStep: StepKey | null = useMemo(() => {
    if (!topupCompleted) return 'topup'
    if (!keyCompleted) return 'key'
    if (!connectCompleted) return 'connect'
    return null
  }, [connectCompleted, keyCompleted, topupCompleted])

  const [expandedStep, setExpandedStep] = useState<StepKey | null | undefined>(
    undefined
  )
  const [selectedKeyId, setSelectedKeyId] = useState<number | null>(null)
  const [newKeyName, setNewKeyName] = useState('')
  const [copyingKeyId, setCopyingKeyId] = useState<number | null>(null)
  const [copiedKeyId, setCopiedKeyId] = useState<number | null>(null)
  const [connectDialogOpen, setConnectDialogOpen] = useState(false)

  const currentExpandedStep =
    expandedStep === undefined ? defaultExpandedStep : expandedStep

  const activeKey = useMemo<ApiKey | null>(() => {
    if (selectedKeyId != null) {
      const matched = props.apiKeys.find((item) => item.id === selectedKeyId)
      if (matched) return matched
    }
    return (
      props.apiKeys.find((item) => item.status === 1) ??
      props.apiKeys[0] ??
      null
    )
  }, [props.apiKeys, selectedKeyId])

  const defaultUseAutoGroup = status?.default_use_auto_group === true

  const createKeyMutation = useMutation({
    mutationFn: async (name: string) => {
      const defaults = getApiKeyFormDefaultValues(defaultUseAutoGroup)
      const payload = transformFormDataToPayload({ ...defaults, name })
      return requireServerSuccess(await createApiKey(payload))
    },
    onSuccess: (res) => {
      setNewKeyName('')
      if (res.data?.id) {
        setSelectedKeyId(res.data.id)
      }
      toast.success(t('API key created successfully'))
      void queryClient.invalidateQueries({
        queryKey: ['dashboard', 'overview', 'api-keys'],
      })
    },
    onError: (error) => {
      handleServerError(error, t('Failed to create API key'))
    },
  })

  const handleToggleStep = (step: StepKey) => {
    setExpandedStep((prev) => {
      const resolved = prev === undefined ? defaultExpandedStep : prev
      return resolved === step ? null : step
    })
  }

  const handleCreateKeySubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = newKeyName.trim()
    if (!trimmed) {
      toast.warning(t('Please enter a name'))
      return
    }
    createKeyMutation.mutate(trimmed)
  }

  const handleCopyKeyRow = async (keyItem: ApiKey) => {
    if (copyingKeyId === keyItem.id) return
    setCopyingKeyId(keyItem.id)
    try {
      const result = await fetchTokenKey(keyItem.id)
      const rawKey = result.success && result.data?.key ? result.data.key : ''
      if (!rawKey) {
        handleServerError(result, t('Failed to copy to clipboard'))
        return
      }
      const fullKey = rawKey.startsWith('sk-') ? rawKey : `sk-${rawKey}`
      const copied = await copyToClipboard(fullKey)
      if (copied) {
        setCopiedKeyId(keyItem.id)
        toast.success(t('Copied to clipboard'))
        window.setTimeout(() => {
          setCopiedKeyId((prev) => (prev === keyItem.id ? null : prev))
        }, 2000)
      } else {
        toast.error(t('Failed to copy to clipboard'))
      }
    } catch (error) {
      handleServerError(error, t('Failed to copy to clipboard'))
    } finally {
      setCopyingKeyId(null)
    }
  }

  const handleOpenConnectDialog = () => {
    if (!activeKey) {
      setExpandedStep('key')
      toast.info(t('Create an API key first to connect your client'))
      return
    }
    setConnectDialogOpen(true)
  }

  const firstModel = props.models[0] ?? 'gpt-4o-mini'
  const endpoint = normalizeChatEndpoint(props.primaryBaseUrl)

  const heroSignals = useMemo<HeroSignal[]>(
    () => [
      {
        label: t('Route active'),
        value: props.hasConfiguredRoute ? t('Online') : t('Current domain'),
        icon: RadioTower,
        tone: 'info',
      },
      {
        label: t('Auth configured'),
        value: activeKey ? t('Secured') : t('Needs API key'),
        icon: ShieldCheck,
        tone: 'success',
      },
      {
        label: t('Model selected'),
        value: props.models[0] ?? t('Loading'),
        icon: Timer,
        tone: 'chart-4',
      },
    ],
    [activeKey, props.hasConfiguredRoute, props.models, t]
  )

  const visibleKeys = props.apiKeys.slice(0, 5)
  const steps: Array<{
    key: StepKey
    number: number
    title: string
    subtitle: string
    icon: LucideIcon
    completed: boolean
  }> = [
    {
      key: 'topup',
      number: 1,
      title: t('Top up'),
      subtitle: topupCompleted
        ? t('Sufficient balance for API calls')
        : t('Add balance to start making API calls'),
      icon: Wallet,
      completed: topupCompleted,
    },
    {
      key: 'key',
      number: 2,
      title: t('Create API Key'),
      subtitle: t('Name it and go — click any key to copy'),
      icon: KeyRound,
      completed: keyCompleted,
    },
    {
      key: 'connect',
      number: 3,
      title: t('Connect your tools'),
      subtitle: t('Connect your key to CC Switch, Claude Code, or your client'),
      icon: Plug,
      completed: connectCompleted,
    },
  ]

  return (
    <>
      <CardStaggerContainer>
        <CardStaggerItem className='bg-card overflow-hidden rounded-2xl border shadow-xs'>
          <div className='relative overflow-hidden p-4 sm:p-5'>
            <SetupGuideBackdrop />
            <div className='relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]'>
              <div className='flex min-w-0 flex-col gap-4'>
                <div className='flex flex-wrap items-start justify-between gap-3'>
                  <div className='flex max-w-2xl flex-col gap-1'>
                    <div className='text-muted-foreground flex items-center gap-1.5 text-xs font-medium tracking-wider uppercase'>
                      <ListChecks className='size-3.5' aria-hidden='true' />
                      {t('Get started')}
                    </div>
                    <h3 className='text-xl font-semibold tracking-tight sm:text-2xl'>
                      {t('Start calling the API in 3 steps')}
                    </h3>
                    <p className='text-muted-foreground text-sm leading-relaxed'>
                      {t(
                        'Top up, create a key, and send your first request — all right here.'
                      )}
                    </p>
                  </div>
                  <Button
                    variant='outline'
                    size='sm'
                    className='bg-background/70 rounded-full'
                    aria-expanded={props.setupGuideExpanded}
                    aria-controls={props.setupGuideId}
                    onClick={props.onHideGuide}
                  >
                    <ChevronUp data-icon='inline-start' />
                    {t('Hide setup guide')}
                  </Button>
                </div>

                <ol className='bg-background/45 space-y-2.5 rounded-2xl border p-2.5 backdrop-blur'>
                  {steps.map((step, index) => {
                    const Icon = step.icon
                    const isOpen = currentExpandedStep === step.key
                    const isLast = index === steps.length - 1
                    const panelId = `${props.setupGuideId}-step-${step.key}`

                    return (
                      <li key={step.key} className='relative flex gap-3'>
                        {!isLast && (
                          <span
                            className='bg-border absolute top-8 -bottom-2.5 left-3.5 w-px'
                            aria-hidden='true'
                          />
                        )}
                        <span
                          className={cn(
                            'bg-background relative z-10 mt-2.5 flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium shadow-xs',
                            step.completed &&
                              'border-success/35 bg-success/15 text-success'
                          )}
                          aria-hidden='true'
                        >
                          {step.completed ? (
                            <Check className='size-3.5' />
                          ) : (
                            step.number
                          )}
                        </span>

                        <div className='bg-background/80 min-w-0 flex-1 overflow-hidden rounded-xl border shadow-xs transition-colors'>
                          <button
                            type='button'
                            aria-expanded={isOpen}
                            aria-controls={panelId}
                            onClick={() => handleToggleStep(step.key)}
                            className='hover:bg-muted/40 focus-visible:ring-ring flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors outline-none focus-visible:ring-2'
                          >
                            <span className='flex min-w-0 items-center gap-3'>
                              <span className='bg-muted/80 flex size-8 shrink-0 items-center justify-center rounded-lg border'>
                                <Icon
                                  className='text-muted-foreground size-4'
                                  aria-hidden='true'
                                />
                              </span>
                              <span className='flex min-w-0 flex-col gap-0.5'>
                                <span className='truncate text-sm font-medium'>
                                  {step.title}
                                </span>
                                <span className='text-muted-foreground line-clamp-1 text-xs'>
                                  {step.subtitle}
                                </span>
                              </span>
                            </span>

                            <span className='flex shrink-0 items-center gap-2'>
                              {step.key === 'topup' && (
                                <>
                                  <span className='hidden font-mono text-xs font-semibold tabular-nums sm:inline'>
                                    {formatQuota(props.remainQuota)}
                                  </span>
                                  <span
                                    className={cn(
                                      'rounded-full px-2 py-0.5 text-[11px] font-medium',
                                      props.remainQuota > 0
                                        ? 'bg-success/15 text-success'
                                        : 'bg-warning/15 text-warning'
                                    )}
                                  >
                                    {props.remainQuota > 0
                                      ? t('Ready')
                                      : t('Top up needed')}
                                  </span>
                                </>
                              )}
                              {step.key === 'key' &&
                                props.apiKeys.length > 0 && (
                                  <span className='bg-muted text-muted-foreground inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums'>
                                    <KeyRound
                                      className='size-3'
                                      aria-hidden='true'
                                    />
                                    {props.apiKeys.length}
                                  </span>
                                )}
                              {isOpen ? (
                                <ChevronUp
                                  className='text-muted-foreground size-4'
                                  aria-hidden='true'
                                />
                              ) : (
                                <ChevronDown
                                  className='text-muted-foreground size-4'
                                  aria-hidden='true'
                                />
                              )}
                            </span>
                          </button>

                          {isOpen && (
                            <div
                              id={panelId}
                              className='border-border/70 space-y-3 border-t px-3.5 py-3'
                            >
                              {step.key === 'topup' && (
                                <div className='flex flex-wrap items-center justify-between gap-3'>
                                  <div>
                                    <div className='text-muted-foreground text-xs'>
                                      {t('Current balance')}
                                    </div>
                                    <div className='mt-0.5 font-mono text-lg font-semibold tabular-nums'>
                                      {formatQuota(props.remainQuota)}
                                    </div>
                                  </div>
                                  <Button
                                    variant='outline'
                                    size='sm'
                                    className='rounded-full'
                                    render={<Link to='/wallet' />}
                                  >
                                    <Wallet data-icon='inline-start' />
                                    {t('Top up')}
                                  </Button>
                                </div>
                              )}

                              {step.key === 'key' && (
                                <div className='space-y-3'>
                                  <form
                                    onSubmit={handleCreateKeySubmit}
                                    className='flex flex-col gap-2 sm:flex-row'
                                  >
                                    <Input
                                      value={newKeyName}
                                      onChange={(event) =>
                                        setNewKeyName(event.target.value)
                                      }
                                      placeholder={t(
                                        'Key name, e.g. My support bot'
                                      )}
                                      className='h-9 flex-1 rounded-full px-3.5 text-sm'
                                      aria-label={t('API key name')}
                                      disabled={createKeyMutation.isPending}
                                    />
                                    <Button
                                      type='submit'
                                      size='sm'
                                      className='h-9 shrink-0 rounded-full px-4'
                                      disabled={
                                        createKeyMutation.isPending ||
                                        !newKeyName.trim()
                                      }
                                    >
                                      {createKeyMutation.isPending
                                        ? t('Creating...')
                                        : t('Create key')}
                                    </Button>
                                  </form>

                                  <p className='text-muted-foreground text-xs'>
                                    {t(
                                      'Unlimited quota and unrestricted IPs by default.'
                                    )}{' '}
                                    <Link
                                      to='/keys'
                                      className='text-primary hover:underline'
                                    >
                                      {t('Adjust on API Keys page')}
                                    </Link>
                                  </p>

                                  {visibleKeys.length > 0 && (
                                    <div className='space-y-1.5 pt-1'>
                                      <div className='flex items-center justify-between text-xs'>
                                        <span className='text-muted-foreground font-medium'>
                                          {t('Your keys')}
                                        </span>
                                        <Link
                                          to='/keys'
                                          className='text-primary hover:underline'
                                        >
                                          {t('Manage all')}
                                        </Link>
                                      </div>
                                      <div className='space-y-1.5'>
                                        {visibleKeys.map((keyItem) => {
                                          const isSelected =
                                            activeKey?.id === keyItem.id
                                          const isCopied =
                                            copiedKeyId === keyItem.id
                                          const isRowCopying =
                                            copyingKeyId === keyItem.id
                                          return (
                                            <div
                                              key={keyItem.id}
                                              className={cn(
                                                'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors',
                                                isSelected
                                                  ? 'border-primary/40 bg-primary/5'
                                                  : 'bg-muted/30 hover:bg-muted/50'
                                              )}
                                            >
                                              <button
                                                type='button'
                                                onClick={() =>
                                                  setSelectedKeyId(keyItem.id)
                                                }
                                                className='flex min-w-0 flex-1 items-center gap-2 text-left'
                                              >
                                                <KeyRound
                                                  className='text-muted-foreground size-3.5 shrink-0'
                                                  aria-hidden='true'
                                                />
                                                <span className='truncate text-xs font-medium'>
                                                  {keyItem.name}
                                                </span>
                                                <code className='text-muted-foreground hidden truncate font-mono text-[11px] sm:inline'>
                                                  {formatMaskedKey(keyItem.key)}
                                                </code>
                                              </button>
                                              <Button
                                                type='button'
                                                variant='ghost'
                                                size='sm'
                                                className='h-7 gap-1 rounded-full px-2 text-xs'
                                                disabled={isRowCopying}
                                                onClick={() =>
                                                  void handleCopyKeyRow(keyItem)
                                                }
                                              >
                                                {isCopied ? (
                                                  <Check className='text-success size-3.5' />
                                                ) : (
                                                  <Copy className='size-3.5' />
                                                )}
                                                <span>
                                                  {isCopied
                                                    ? t('Copied')
                                                    : t('Copy')}
                                                </span>
                                              </Button>
                                            </div>
                                          )
                                        })}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}

                              {step.key === 'connect' && (
                                <div className='space-y-3'>
                                  <div className='flex flex-wrap items-center gap-2'>
                                    <Button
                                      type='button'
                                      size='sm'
                                      className='rounded-full'
                                      onClick={handleOpenConnectDialog}
                                    >
                                      <Plug data-icon='inline-start' />
                                      {t('Connect to client')}
                                    </Button>
                                  </div>
                                  <p className='text-muted-foreground text-xs leading-relaxed'>
                                    {t(
                                      'Once you send your first request, this step checks off automatically. Want a quick test? Copy the curl command in "First API request" and run it in your terminal.'
                                    )}
                                    {props.docsLink && (
                                      <>
                                        {' '}
                                        <a
                                          href={props.docsLink}
                                          target='_blank'
                                          rel='noopener noreferrer'
                                          className='text-primary inline-flex items-center gap-0.5 hover:underline'
                                        >
                                          {t('Quick start docs')}
                                          <ExternalLink
                                            className='size-3'
                                            aria-hidden='true'
                                          />
                                        </a>
                                      </>
                                    )}
                                  </p>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ol>
              </div>

              <RequestPreviewCard
                endpoint={endpoint}
                model={firstModel}
                activeKey={activeKey}
                signals={heroSignals}
              />
            </div>
          </div>
        </CardStaggerItem>
      </CardStaggerContainer>

      <ConnectClientDialog
        open={connectDialogOpen}
        onOpenChange={setConnectDialogOpen}
        apiKey={activeKey}
        baseUrl={props.primaryBaseUrl}
        models={props.models}
      />
    </>
  )
}
