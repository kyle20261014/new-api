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
import { QueryClientContext } from '@tanstack/react-query'
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  QrCode,
  RefreshCw,
  Smartphone,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { CopyButton } from '@/components/copy-button'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { PrototypeDialog } from '../components/shared'
import { createQrUploadSession, pollQrUploadSession } from './api'
import type { UploadableAssetKind } from './asset-picker-ui'
import type {
  QrUploadSessionCreateResponse,
  QrUploadSessionStatus,
  WorkspaceAssetItem,
} from './types'

export interface QrUploadDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  allowedKinds?: UploadableAssetKind[]
  maxCount?: number
  title?: string
  nested?: boolean
  onUploaded?: (assets: WorkspaceAssetItem[]) => void
}

const POLL_INTERVAL_MS = 2000

function resolveExpiresAtMs(
  expiresAt: number | string | undefined,
  ttlSeconds: number | undefined
): number {
  if (typeof expiresAt === 'number' && Number.isFinite(expiresAt) && expiresAt > 0) {
    return expiresAt < 1e12 ? expiresAt * 1000 : expiresAt
  }
  if (typeof expiresAt === 'string' && expiresAt.trim()) {
    const parsed = Date.parse(expiresAt)
    if (Number.isFinite(parsed)) return parsed
  }
  return Date.now() + Math.max(60, ttlSeconds ?? 600) * 1000
}

function resolveAbsoluteUploadUrl(
  session: QrUploadSessionCreateResponse
): string {
  const raw = (session.upload_url || session.upload_path || '').trim()
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw)) return raw
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${raw.startsWith('/') ? raw : `/${raw}`}`
  }
  return raw
}

function formatCountdown(remainingSec: number): string {
  const clamped = Math.max(0, Math.floor(remainingSec))
  const mins = Math.floor(clamped / 60)
  const secs = clamped % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function kindLabelKey(kind: UploadableAssetKind): string {
  switch (kind) {
    case 'image':
      return 'workspace.assets.tabImage'
    case 'video':
      return 'workspace.assets.tabVideo'
    case 'audio':
      return 'workspace.assets.tabAudio'
    case 'document':
      return 'workspace.assets.tabDocument'
  }
}

/**
 * 10-minute one-time mobile QR upload modal (W-53).
 * Generates a local SVG QR code (`qrcode.react`), counts down to expiry, polls
 * every 2s, refreshes the asset library, and hands back newly uploaded assets.
 */
export function QrUploadDialog(props: QrUploadDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useContext(QueryClientContext)

  const [session, setSession] = useState<QrUploadSessionCreateResponse | null>(
    null
  )
  const [status, setStatus] = useState<QrUploadSessionStatus>('pending')
  const [creating, setCreating] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [expiresAtMs, setExpiresAtMs] = useState<number>(0)
  const [remainingSec, setRemainingSec] = useState<number>(600)
  const [receivedCount, setReceivedCount] = useState<number>(0)

  const handledTokensRef = useRef<Set<string>>(new Set())
  const onUploadedRef = useRef(props.onUploaded)
  const onOpenChangeRef = useRef(props.onOpenChange)

  useEffect(() => {
    onUploadedRef.current = props.onUploaded
    onOpenChangeRef.current = props.onOpenChange
  }, [props.onUploaded, props.onOpenChange])

  const kindsKey = (props.allowedKinds ?? []).join(',')

  const startSession = useCallback(async () => {
    setCreating(true)
    setErrorMsg('')
    setStatus('pending')
    setReceivedCount(0)
    try {
      const acceptKinds = kindsKey
        ? (kindsKey.split(',').filter(Boolean) as UploadableAssetKind[])
        : undefined
      const created = await createQrUploadSession({
        accept_kinds: acceptKinds,
        max_count: props.maxCount,
      })
      const expMs = resolveExpiresAtMs(created.expires_at, created.ttl_seconds)
      setSession(created)
      setStatus(created.status || 'pending')
      setExpiresAtMs(expMs)
      setRemainingSec(Math.max(0, Math.ceil((expMs - Date.now()) / 1000)))
    } catch (err) {
      handleServerError(err)
      setSession(null)
      setErrorMsg(t('workspace.assets.qrCreateFailed'))
    } finally {
      setCreating(false)
    }
  }, [kindsKey, props.maxCount, t])

  useEffect(() => {
    if (!props.open) {
      setSession(null)
      setStatus('pending')
      setErrorMsg('')
      setExpiresAtMs(0)
      setReceivedCount(0)
      return
    }
    void startSession()
  }, [props.open, startSession])

  // Countdown timer (1s ticks)
  useEffect(() => {
    if (!props.open || !session || status !== 'pending' || !expiresAtMs) return
    const tick = () => {
      const next = Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000))
      setRemainingSec(next)
      if (next <= 0) {
        setStatus('expired')
      }
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [props.open, session, status, expiresAtMs])

  // 2s polling while pending
  useEffect(() => {
    if (!props.open || !session?.token || status !== 'pending') return
    const token = session.token
    let active = true
    let inFlight = false
    const controller = new AbortController()

    const pollOnce = async () => {
      if (!active || inFlight) return
      inFlight = true
      try {
        const res = await pollQrUploadSession(token, controller.signal)
        if (!active) return
        if (res.status === 'expired') {
          setStatus('expired')
          setRemainingSec(0)
          return
        }
        if (
          res.status === 'uploaded' ||
          (Array.isArray(res.assets) && res.assets.length > 0)
        ) {
          setStatus('uploaded')
          if (!handledTokensRef.current.has(token)) {
            handledTokensRef.current.add(token)
            const uploadedAssets = res.assets ?? []
            setReceivedCount(uploadedAssets.length)
            void queryClient?.invalidateQueries({
              queryKey: ['workspace', 'assets'],
            })
            if (uploadedAssets.length > 0) {
              toast.success(
                t('workspace.assets.qrUploadReceivedToast', {
                  count: formatNumber(uploadedAssets.length, locale),
                })
              )
              onUploadedRef.current?.(uploadedAssets)
            }
            onOpenChangeRef.current(false)
          }
        }
      } catch {
        // Transient polling errors do not break the QR session; next tick retries.
      } finally {
        inFlight = false
      }
    }

    const interval = window.setInterval(() => {
      void pollOnce()
    }, POLL_INTERVAL_MS)

    return () => {
      active = false
      controller.abort()
      window.clearInterval(interval)
    }
  }, [props.open, session?.token, status, queryClient, locale, t])

  const scanUrl = useMemo(
    () => (session ? resolveAbsoluteUploadUrl(session) : ''),
    [session]
  )

  let acceptedKinds: UploadableAssetKind[] = [
    'image',
    'video',
    'audio',
    'document',
  ]
  if (session?.accept_kinds && session.accept_kinds.length > 0) {
    acceptedKinds = session.accept_kinds
  } else if (props.allowedKinds && props.allowedKinds.length > 0) {
    acceptedKinds = props.allowedKinds
  }

  const renderQrStage = () => {
    if (creating) {
      return (
        <div
          className='bg-muted/40 flex size-52 flex-col items-center justify-center gap-2 rounded-2xl border'
          role='status'
        >
          <Loader2
            size={24}
            className='text-muted-foreground animate-spin'
            aria-hidden='true'
          />
          <span className='text-muted-foreground text-xs'>
            {t('workspace.assets.qrGenerating')}
          </span>
        </div>
      )
    }
    if (errorMsg) {
      return (
        <div
          className='border-destructive/35 bg-destructive/10 text-destructive flex w-full flex-col items-center gap-2 rounded-2xl border p-5 text-xs'
          role='alert'
        >
          <AlertCircle size={22} aria-hidden='true' />
          <p>{errorMsg}</p>
          <button
            type='button'
            className='secondary-button mt-1'
            onClick={() => void startSession()}
          >
            {t('workspace.assets.qrRetryBtn')}
          </button>
        </div>
      )
    }
    if (status === 'uploaded') {
      return (
        <div
          className='flex size-52 flex-col items-center justify-center gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-emerald-700 dark:text-emerald-300'
          role='status'
        >
          <CheckCircle2 size={28} aria-hidden='true' />
          <p className='text-sm font-medium'>
            {t('workspace.assets.qrUploadReceivedToast', {
              count: formatNumber(receivedCount, locale),
            })}
          </p>
        </div>
      )
    }
    return (
      <div className='relative'>
        <div
          className={cn(
            'inline-flex items-center justify-center rounded-2xl border border-black/10 bg-white p-3.5 shadow-sm',
            status === 'expired' && 'opacity-35 blur-[1px]'
          )}
          data-testid='qr-upload-svg-container'
        >
          {scanUrl ? (
            <QRCodeSVG
              value={scanUrl}
              size={188}
              level='M'
              bgColor='#ffffff'
              fgColor='#0f172a'
              includeMargin={false}
            />
          ) : null}
        </div>
        {status === 'expired' ? (
          <div
            className='absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-2xl bg-black/55 p-3 text-white'
            data-testid='qr-upload-expired-overlay'
          >
            <span className='text-xs font-medium'>
              {t('workspace.assets.qrExpiredHint')}
            </span>
            <button
              type='button'
              className='primary-button !px-3 !py-1.5 !text-xs'
              onClick={() => void startSession()}
            >
              {t('workspace.assets.qrRefreshBtn')}
            </button>
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <PrototypeDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      nested={props.nested}
      title={props.title ?? t('workspace.assets.qrUploadTitle')}
      description={t('workspace.assets.qrUploadDesc')}
      headerIcon={
        <span className='inline-flex size-9 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/12 text-cyan-600 dark:text-cyan-300'>
          <QrCode size={18} aria-hidden='true' />
        </span>
      }
      contentClassName={cn('sm:max-w-md', props.nested && 'ws-nested-dialog')}
      footer={
        <div className='flex w-full items-center justify-between gap-2'>
          <button
            type='button'
            className='secondary-button inline-flex items-center gap-1.5'
            data-testid='qr-upload-refresh-btn'
            disabled={creating}
            onClick={() => void startSession()}
          >
            <RefreshCw
              size={13}
              className={creating ? 'animate-spin' : undefined}
              aria-hidden='true'
            />
            <span>{t('workspace.assets.qrRefreshBtn')}</span>
          </button>
          <button
            type='button'
            className='primary-button'
            onClick={() => props.onOpenChange(false)}
          >
            {t('workspace.common.close')}
          </button>
        </div>
      }
    >
      <div
        className='flex flex-col items-center gap-3.5 py-1 text-center'
        data-testid='qr-upload-dialog-body'
      >
        {renderQrStage()}

        {/* Status + Countdown */}
        {session && !creating && !errorMsg ? (
          <div className='flex flex-wrap items-center justify-center gap-2 text-xs'>
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium',
                status === 'expired'
                  ? 'border-destructive/40 bg-destructive/10 text-destructive'
                  : 'border-cyan-500/35 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
              )}
              data-testid='qr-upload-countdown'
            >
              <Clock size={12} aria-hidden='true' />
              <span>
                {status === 'expired'
                  ? t('workspace.assets.qrExpiredBadge')
                  : t('workspace.assets.qrCountdownLabel', {
                      time: formatCountdown(remainingSec),
                    })}
              </span>
            </span>
            <span className='text-muted-foreground inline-flex items-center gap-1'>
              <Smartphone size={12} aria-hidden='true' />
              <span>{t('workspace.assets.qrWaitingPhoneHint')}</span>
            </span>
          </div>
        ) : null}

        {/* Accepted kinds + max count hint */}
        <p className='text-muted-foreground text-[11px] leading-relaxed'>
          {t('workspace.assets.qrSupportedHint', {
            kinds: acceptedKinds.map((k) => t(kindLabelKey(k))).join(' / '),
            max: formatNumber(session?.max_count ?? props.maxCount ?? 10, locale),
          })}
        </p>

        {/* Copyable URL fallback */}
        {scanUrl && status === 'pending' ? (
          <div className='bg-muted/50 border-border/70 flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left'>
            <span className='text-muted-foreground min-w-0 flex-1 truncate font-mono text-[11px]'>
              {scanUrl}
            </span>
            <CopyButton value={scanUrl} size='sm' variant='ghost' />
          </div>
        ) : null}
      </div>
    </PrototypeDialog>
  )
}
