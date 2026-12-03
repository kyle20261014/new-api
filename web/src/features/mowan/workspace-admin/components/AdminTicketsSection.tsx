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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Inbox,
  Loader2,
  MessageSquareReply,
  Phone,
  ShieldAlert,
  User,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import {
  useDeferredValue,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  adminGetComplaints,
  adminGetFeedbacks,
  adminReplyComplaint,
  adminReplyFeedback,
} from '@/features/mowan/workspace/api'
import type {
  TicketStatus,
  WorkspaceTicketItem,
} from '@/features/mowan/workspace/types'
import { formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import {
  AdminListSkeleton,
  AdminQuickTemplates,
  AdminSearchInput,
  AdminSegmentedFilter,
  AdminSelectField,
  AdminStatStrip,
  AdminStatusPill,
  AdminToolbar,
  type StatusPillTone,
} from './AdminShared'
import {
  TICKET_QUICK_REPLY_KEYS,
  TICKET_STATUSES,
  TICKET_STATUS_LABEL_KEYS,
} from './constants'

type TicketKind = 'complaints' | 'feedbacks'
type TicketStatusFilter = 'all' | TicketStatus

const TICKET_STATUS_STYLE: Record<
  TicketStatus,
  { tone: StatusPillTone; icon: LucideIcon; border: string }
> = {
  pending: {
    tone: 'warning',
    icon: Clock,
    border: 'border-l-warning',
  },
  processing: {
    tone: 'info',
    icon: Loader2,
    border: 'border-l-info',
  },
  resolved: {
    tone: 'success',
    icon: CheckCircle2,
    border: 'border-l-success',
  },
  closed: {
    tone: 'neutral',
    icon: XCircle,
    border: 'border-l-muted-foreground/40',
  },
}

const EMPTY_TICKETS: WorkspaceTicketItem[] = []

function isSafeHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw, window.location.origin)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function AdminTicketsSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const formIdPrefix = useId()

  const [kind, setKind] = useState<TicketKind>('complaints')
  const [statusFilter, setStatusFilter] = useState<TicketStatusFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const deferredSearch = useDeferredValue(searchQuery.trim().toLowerCase())

  const [replying, setReplying] = useState<WorkspaceTicketItem | null>(null)
  const [status, setStatus] = useState<TicketStatus>('resolved')
  const [replyText, setReplyText] = useState('')

  const ticketsQuery = useQuery({
    queryKey: ['workspace-admin', kind],
    queryFn: ({ signal }) =>
      kind === 'complaints'
        ? adminGetComplaints(signal)
        : adminGetFeedbacks(signal),
  })

  const replyMutation = useMutation({
    mutationFn: () => {
      if (!replying) throw new Error('No ticket selected')
      const payload = { status, admin_reply: replyText.trim() }
      return kind === 'complaints'
        ? adminReplyComplaint(replying.id, payload)
        : adminReplyFeedback(replying.id, payload)
    },
    onSuccess: () => {
      setReplying(null)
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', kind],
      })
      toast.success(t('workspace.admin.repliedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const tickets = ticketsQuery.data ?? EMPTY_TICKETS

  const stats = useMemo(() => {
    let pending = 0
    let processing = 0
    let resolved = 0
    for (const item of tickets) {
      if (item.status === 'pending') pending += 1
      else if (item.status === 'processing') processing += 1
      else resolved += 1
    }
    return {
      total: tickets.length,
      pending,
      processing,
      resolved,
    }
  }, [tickets])

  const filteredTickets = useMemo(() => {
    return tickets.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false
      if (!deferredSearch) return true
      const haystack = [
        `#${item.id}`,
        `#${item.user_id}`,
        item.title,
        item.content,
        item.contact,
        item.category,
        item.admin_reply,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(deferredSearch)
    })
  }, [tickets, statusFilter, deferredSearch])

  const kindOptions = useMemo(
    () => [
      { value: 'complaints' as const, label: t('workspace.menu.complaint') },
      { value: 'feedbacks' as const, label: t('workspace.menu.feedback') },
    ],
    [t]
  )

  const statusFilterOptions = useMemo(
    () => [
      { value: 'all' as const, label: t('workspace.admin.filterAll') },
      ...TICKET_STATUSES.map((st) => ({
        value: st,
        label: t(TICKET_STATUS_LABEL_KEYS[st]),
      })),
    ],
    [t]
  )

  const statusSelectOptions = useMemo(
    () =>
      TICKET_STATUSES.map((st) => ({
        value: st,
        label: t(TICKET_STATUS_LABEL_KEYS[st]),
      })),
    [t]
  )

  const quickReplyTemplates = useMemo(
    () =>
      TICKET_QUICK_REPLY_KEYS.map((tpl) => ({
        id: tpl.id,
        label: t(tpl.labelKey),
        text: t(tpl.textKey),
      })),
    [t]
  )

  const openReplyDialog = (item: WorkspaceTicketItem) => {
    setReplying(item)
    setStatus(item.status === 'pending' ? 'resolved' : item.status)
    setReplyText(item.admin_reply || '')
  }

  if (ticketsQuery.isError && !ticketsQuery.data) {
    return (
      <ErrorState
        title={t('workspace.admin.loadFailed')}
        onRetry={() => void ticketsQuery.refetch()}
      />
    )
  }

  let ticketsListContent: ReactNode
  if (ticketsQuery.isLoading) {
    ticketsListContent = <AdminListSkeleton count={4} />
  } else if (filteredTickets.length === 0) {
    ticketsListContent = (
      <EmptyState
        bordered
        icon={Inbox}
        title={
          statusFilter !== 'all' || searchQuery
            ? t('workspace.admin.noMatchingResults')
            : t('workspace.admin.ticketsEmpty')
        }
        action={
          statusFilter !== 'all' || searchQuery ? (
            <Button
              type='button'
              size='sm'
              variant='outline'
              onClick={() => {
                setStatusFilter('all')
                setSearchQuery('')
              }}
            >
              {t('workspace.admin.resetFiltersBtn')}
            </Button>
          ) : undefined
        }
      />
    )
  } else {
    ticketsListContent = (
      <div className='space-y-3'>
        {filteredTickets.map((item) => {
          const stStyle =
            TICKET_STATUS_STYLE[item.status] ?? TICKET_STATUS_STYLE.pending
          const evidenceUrls = (item.evidence_urls ?? []).filter(isSafeHttpUrl)

          return (
            <article
              key={item.id}
              className={cn(
                'bg-card ring-foreground/10 space-y-3 rounded-xl border-l-4 p-4 ring-1 transition-shadow duration-150 hover:shadow-xs',
                stStyle.border
              )}
            >
              <div className='flex flex-wrap items-start justify-between gap-3'>
                <div className='min-w-0 flex-1 space-y-1.5'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <span className='text-muted-foreground font-mono text-xs tabular-nums'>
                      #{item.id}
                    </span>
                    <h3 className='text-foreground text-sm font-semibold'>
                      {item.title}
                    </h3>
                    <AdminStatusPill
                      tone={stStyle.tone}
                      icon={stStyle.icon}
                      label={t(TICKET_STATUS_LABEL_KEYS[item.status])}
                    />
                    {item.category ? (
                      <Badge variant='outline' className='text-[11px]'>
                        {item.category}
                      </Badge>
                    ) : null}
                  </div>

                  <div className='text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs'>
                    <span className='inline-flex items-center gap-1'>
                      <User className='size-3' aria-hidden='true' />
                      <span>
                        {t('workspace.admin.userIdTag', { id: item.user_id })}
                      </span>
                      <CopyButton
                        value={String(item.user_id)}
                        size='icon'
                        className='size-5'
                        iconClassName='size-3'
                        aria-label={`${t('workspace.common.copy')} #${item.user_id}`}
                      />
                    </span>
                    {item.contact ? (
                      <span className='inline-flex items-center gap-1'>
                        <Phone className='size-3' aria-hidden='true' />
                        <span>{item.contact}</span>
                        <CopyButton
                          value={item.contact}
                          size='icon'
                          className='size-5'
                          iconClassName='size-3'
                          aria-label={`${t('workspace.common.copy')} ${item.contact}`}
                        />
                      </span>
                    ) : null}
                    {item.created_at ? (
                      <span className='tabular-nums'>
                        {formatTimestampToDate(item.created_at)}
                      </span>
                    ) : null}
                  </div>
                </div>

                <Button
                  type='button'
                  size='sm'
                  variant={item.status === 'pending' ? 'default' : 'outline'}
                  onClick={() => openReplyDialog(item)}
                  className='h-7 shrink-0 gap-1.5 text-xs'
                >
                  <MessageSquareReply className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.admin.replyBtn')}</span>
                </Button>
              </div>

              <p className='text-foreground/90 text-xs leading-relaxed whitespace-pre-wrap'>
                {item.content}
              </p>

              {evidenceUrls.length > 0 ? (
                <div className='flex flex-wrap items-center gap-2'>
                  {evidenceUrls.map((url, idx) => (
                    <a
                      key={url}
                      href={url}
                      target='_blank'
                      rel='noopener noreferrer'
                      className='border-border bg-muted/40 text-foreground hover:bg-muted inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors'
                    >
                      <ImageIcon className='size-3.5' aria-hidden='true' />
                      <span>
                        {t('workspace.admin.ticketAttachmentLabel', {
                          index: idx + 1,
                        })}
                      </span>
                      <ExternalLink
                        className='text-muted-foreground size-3'
                        aria-hidden='true'
                      />
                    </a>
                  ))}
                </div>
              ) : null}

              {item.admin_reply ? (
                <div className='border-primary/20 bg-primary/[0.04] dark:bg-primary/[0.08] space-y-1 rounded-lg border px-3.5 py-2.5 text-xs'>
                  <div className='flex items-center justify-between gap-2'>
                    <span className='text-primary font-medium'>
                      {t('workspace.tickets.adminReplyLabel')}
                    </span>
                    {item.replied_at ? (
                      <span className='text-muted-foreground text-[11px] tabular-nums'>
                        {formatTimestampToDate(item.replied_at)}
                      </span>
                    ) : null}
                  </div>
                  <p className='text-foreground/90 leading-relaxed whitespace-pre-wrap'>
                    {item.admin_reply}
                  </p>
                </div>
              ) : null}
            </article>
          )
        })}
      </div>
    )
  }

  return (
    <div data-testid='admin-tickets-section' className='space-y-4'>
      <AdminStatStrip
        items={[
          {
            id: 'total',
            label:
              kind === 'complaints'
                ? t('workspace.menu.complaint')
                : t('workspace.menu.feedback'),
            value: stats.total,
            icon: Inbox,
            tone: 'primary',
          },
          {
            id: 'pending',
            label: t('workspace.tickets.statusPending'),
            value: stats.pending,
            icon: ShieldAlert,
            tone: stats.pending > 0 ? 'warning' : 'success',
            emphasize: stats.pending > 0,
          },
          {
            id: 'processing',
            label: t('workspace.tickets.statusProcessing'),
            value: stats.processing,
            icon: Clock,
            tone: 'info',
          },
          {
            id: 'resolved',
            label: t('workspace.tickets.statusResolved'),
            value: stats.resolved,
            icon: CheckCircle2,
            tone: 'success',
          },
        ]}
      />

      <AdminToolbar ariaLabel={t('workspace.admin.tabTickets')}>
        <div className='flex flex-wrap items-center gap-2'>
          <AdminSegmentedFilter
            value={kind}
            onChange={(next) => {
              setKind(next)
              setStatusFilter('all')
            }}
            options={kindOptions}
            ariaLabel={t('workspace.admin.tabTickets')}
          />
          <AdminSegmentedFilter
            value={statusFilter}
            onChange={setStatusFilter}
            options={statusFilterOptions}
            ariaLabel={t('workspace.admin.fieldStatus')}
          />
        </div>
        <AdminSearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={t('workspace.admin.ticketsSearchPlaceholder')}
          className='sm:w-56'
        />
      </AdminToolbar>

      {ticketsListContent}

      <Dialog
        open={Boolean(replying)}
        onOpenChange={(open) => {
          if (!open) setReplying(null)
        }}
        title={replying ? `#${replying.id} · ${replying.title}` : ''}
        description={t('workspace.admin.ticketReplyNotifyHint')}
        contentClassName='sm:max-w-2xl'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => setReplying(null)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              disabled={replyMutation.isPending}
              onClick={() => replyMutation.mutate()}
            >
              {t('workspace.common.save')}
            </Button>
          </>
        }
      >
        <div className='space-y-4'>
          {replying ? (
            <div className='border-border/70 bg-muted/35 space-y-1.5 rounded-xl border p-3 text-xs'>
              <div className='text-muted-foreground flex flex-wrap items-center gap-2'>
                <span>
                  {t('workspace.admin.userIdTag', { id: replying.user_id })}
                </span>
                {replying.contact ? <span>· {replying.contact}</span> : null}
                {replying.created_at ? (
                  <span className='tabular-nums'>
                    · {formatTimestampToDate(replying.created_at)}
                  </span>
                ) : null}
              </div>
              <p className='text-foreground/90 leading-relaxed whitespace-pre-wrap'>
                {replying.content}
              </p>
            </div>
          ) : null}

          <div className='space-y-1.5'>
            <Label htmlFor={`${formIdPrefix}-status`}>
              {t('workspace.admin.fieldStatus')}
            </Label>
            <AdminSelectField
              id={`${formIdPrefix}-status`}
              value={status}
              onValueChange={setStatus}
              options={statusSelectOptions}
            />
          </div>

          <div className='space-y-2'>
            <Label htmlFor={`${formIdPrefix}-reply`}>
              {t('workspace.tickets.adminReplyLabel')}
            </Label>
            <AdminQuickTemplates
              label={t('workspace.admin.quickTemplatesLabel')}
              templates={quickReplyTemplates}
              onApply={setReplyText}
            />
            <Textarea
              id={`${formIdPrefix}-reply`}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={t('workspace.admin.ticketReplyPlaceholder')}
              className='min-h-[120px]'
            />
          </div>
        </div>
      </Dialog>
    </div>
  )
}
