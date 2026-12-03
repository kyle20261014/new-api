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
import { Bell, Megaphone, Send, Trash2, User } from 'lucide-react'
import {
  useDeferredValue,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { ComboboxInput } from '@/components/ui/combobox-input'
import { IconBadge } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  adminCreateSiteMessage,
  adminDeleteSiteMessage,
  adminGetSiteMessages,
} from '@/features/mowan/workspace/api'
import type {
  AdminSiteMessageRecord,
  SiteMessageCategory,
} from '@/features/mowan/workspace/types'
import { getUsers, searchUsers } from '@/features/users/api'
import type { User as GatewayUser } from '@/features/users/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import {
  AdminListSkeleton,
  AdminSearchInput,
  AdminSegmentedFilter,
  AdminSelectField,
  AdminStatusPill,
} from './AdminShared'
import { MESSAGE_CATEGORIES, MESSAGE_CATEGORY_LABEL_KEYS } from './constants'

type AudienceMode = 'broadcast' | 'targeted'
type HistoryFilter = 'all' | 'broadcast' | 'targeted'

const EMPTY_MESSAGES: AdminSiteMessageRecord[] = []
const EMPTY_USERS: GatewayUser[] = []

function formatUserOptionLabel(u: GatewayUser): string {
  const displayName = u.display_name?.trim()
  if (displayName && displayName !== u.username) {
    return `${displayName} (@${u.username}) · #${u.id}`
  }
  return `@${u.username} · #${u.id}`
}

export function AdminMessagesSection() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const formIdPrefix = useId()

  const [audienceMode, setAudienceMode] = useState<AudienceMode>('broadcast')
  const [targetUserInput, setTargetUserInput] = useState('')
  const [targetUserId, setTargetUserId] = useState<number | null>(null)
  const [pinnedUser, setPinnedUser] = useState<GatewayUser | null>(null)
  const deferredUserSearch = useDeferredValue(targetUserInput.trim())
  const [category, setCategory] = useState<SiteMessageCategory>('account')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [confirmBroadcast, setConfirmBroadcast] = useState(false)

  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all')
  const [categoryFilter, setCategoryFilter] = useState<
    'all' | SiteMessageCategory
  >('all')
  const [searchQuery, setSearchQuery] = useState('')
  const deferredSearch = useDeferredValue(searchQuery.trim().toLowerCase())

  const [deleteTarget, setDeleteTarget] =
    useState<AdminSiteMessageRecord | null>(null)

  const msgQuery = useQuery({
    queryKey: ['workspace-admin', 'messages'],
    queryFn: ({ signal }) => adminGetSiteMessages(signal),
  })

  const userSearchKeyword =
    pinnedUser && deferredUserSearch === String(pinnedUser.id)
      ? ''
      : deferredUserSearch

  const usersQuery = useQuery({
    queryKey: ['workspace-admin', 'user-picker', userSearchKeyword],
    enabled: audienceMode === 'targeted',
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      try {
        if (userSearchKeyword) {
          const res = await searchUsers({
            keyword: userSearchKeyword,
            p: 1,
            page_size: 20,
          })
          return res.data?.items ?? EMPTY_USERS
        }
        const res = await getUsers({ p: 1, page_size: 20 })
        return res.data?.items ?? EMPTY_USERS
      } catch {
        return EMPTY_USERS
      }
    },
  })

  const fetchedUsers = usersQuery.data ?? EMPTY_USERS

  const userComboOptions = useMemo(() => {
    const seen = new Set<number>()
    const list: { value: string; label: string }[] = []
    if (pinnedUser) {
      seen.add(pinnedUser.id)
      list.push({
        value: String(pinnedUser.id),
        label: formatUserOptionLabel(pinnedUser),
      })
    }
    for (const u of fetchedUsers) {
      if (!seen.has(u.id)) {
        seen.add(u.id)
        list.push({
          value: String(u.id),
          label: formatUserOptionLabel(u),
        })
      }
    }
    return list
  }, [fetchedUsers, pinnedUser])

  const handleTargetUserChange = (nextVal: string) => {
    setTargetUserInput(nextVal)
    const trimmed = nextVal.trim()
    const matched = fetchedUsers.find((u) => String(u.id) === trimmed)
    if (matched) {
      setTargetUserId(matched.id)
      setPinnedUser(matched)
      return
    }
    if (pinnedUser && String(pinnedUser.id) === trimmed) {
      setTargetUserId(pinnedUser.id)
      return
    }
    if (/^\d+$/.test(trimmed) && Number(trimmed) > 0) {
      setTargetUserId(Number(trimmed))
      setPinnedUser(null)
      return
    }
    setTargetUserId(null)
  }

  const effectiveUserId = audienceMode === 'broadcast' ? 0 : (targetUserId ?? 0)

  const createMutation = useMutation({
    mutationFn: () =>
      adminCreateSiteMessage({
        user_id: effectiveUserId,
        category,
        title: title.trim(),
        content: content.trim(),
      }),
    onSuccess: () => {
      setConfirmBroadcast(false)
      setTitle('')
      setContent('')
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'messages'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => adminDeleteSiteMessage(id),
    onSuccess: () => {
      setDeleteTarget(null)
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'messages'],
      })
      toast.success(t('workspace.admin.deletedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const messages = msgQuery.data ?? EMPTY_MESSAGES

  const filteredMessages = useMemo(() => {
    return messages.filter((m) => {
      if (historyFilter === 'broadcast' && m.user_id !== 0) return false
      if (historyFilter === 'targeted' && m.user_id === 0) return false
      if (categoryFilter !== 'all' && m.category !== categoryFilter) {
        return false
      }
      if (!deferredSearch) return true
      return `${m.title} ${m.content} #${m.user_id}`
        .toLowerCase()
        .includes(deferredSearch)
    })
  }, [messages, historyFilter, categoryFilter, deferredSearch])

  const categorySelectOptions = useMemo(
    () =>
      MESSAGE_CATEGORIES.map((cat) => ({
        value: cat,
        label: t(MESSAGE_CATEGORY_LABEL_KEYS[cat]),
      })),
    [t]
  )

  const categoryFilterOptions = useMemo(
    () => [
      {
        value: 'all' as const,
        label: t('workspace.admin.filterAllCategories'),
      },
      ...categorySelectOptions,
    ],
    [categorySelectOptions, t]
  )

  const historyFilterOptions = useMemo(
    () => [
      { value: 'all' as const, label: t('workspace.admin.filterAll') },
      {
        value: 'broadcast' as const,
        label: t('workspace.admin.messageBroadcastLabel'),
      },
      {
        value: 'targeted' as const,
        label: t('workspace.admin.messageTargetedLabel'),
      },
    ],
    [t]
  )

  const canSend =
    Boolean(title.trim()) &&
    Boolean(content.trim()) &&
    (audienceMode === 'broadcast' ||
      (targetUserId !== null && targetUserId > 0)) &&
    !createMutation.isPending

  const handleSendClick = () => {
    if (!canSend) return
    if (audienceMode === 'broadcast') {
      setConfirmBroadcast(true)
      return
    }
    createMutation.mutate()
  }

  let messageHistoryContent: ReactNode
  if (msgQuery.isError && !msgQuery.data) {
    messageHistoryContent = (
      <ErrorState
        title={t('workspace.admin.loadFailed')}
        onRetry={() => void msgQuery.refetch()}
      />
    )
  } else if (msgQuery.isLoading) {
    messageHistoryContent = <AdminListSkeleton count={4} />
  } else if (filteredMessages.length === 0) {
    messageHistoryContent = (
      <EmptyState
        bordered
        icon={Bell}
        title={t('workspace.admin.messagesEmpty')}
        className='min-h-[240px]'
      />
    )
  } else {
    messageHistoryContent = (
      <div className='space-y-2.5'>
        {filteredMessages.map((m) => {
          const isBroadcast = m.user_id === 0
          return (
            <article
              key={m.id}
              className='border-border/80 bg-background/60 hover:border-primary/30 space-y-2 rounded-xl border p-3.5 transition-colors'
            >
              <div className='flex items-start justify-between gap-2'>
                <div className='min-w-0 space-y-1'>
                  <h3 className='text-foreground text-sm font-semibold'>
                    {m.title}
                  </h3>
                  <div className='flex flex-wrap items-center gap-1.5'>
                    <AdminStatusPill
                      tone={isBroadcast ? 'info' : 'neutral'}
                      icon={isBroadcast ? Megaphone : User}
                      label={
                        isBroadcast
                          ? t('workspace.admin.messageBroadcastLabel')
                          : t('workspace.admin.userIdTag', {
                              id: m.user_id,
                            })
                      }
                    />
                    {!isBroadcast ? (
                      <CopyButton
                        value={String(m.user_id)}
                        size='icon'
                        className='size-5'
                        iconClassName='size-3'
                        aria-label={`${t('workspace.common.copy')} #${m.user_id}`}
                      />
                    ) : null}
                    <Badge variant='secondary' className='text-[11px]'>
                      {t(MESSAGE_CATEGORY_LABEL_KEYS[m.category])}
                    </Badge>
                    <span className='text-muted-foreground text-xs tabular-nums'>
                      {formatTimestampToDate(m.created_at)}
                    </span>
                  </div>
                </div>
                <Button
                  type='button'
                  size='sm'
                  variant='destructive'
                  onClick={() => setDeleteTarget(m)}
                  aria-label={`${t('workspace.common.delete')} ${m.title}`}
                  className='h-7 shrink-0 px-2'
                >
                  <Trash2 className='size-3.5' aria-hidden='true' />
                </Button>
              </div>
              {m.content ? (
                <p className='text-muted-foreground text-xs leading-relaxed whitespace-pre-wrap'>
                  {m.content}
                </p>
              ) : null}
            </article>
          )
        })}
      </div>
    )
  }

  return (
    <div
      data-testid='admin-messages-section'
      className='grid gap-4 lg:grid-cols-12'
    >
      {/* Left: Compose Message */}
      <Card className='h-fit lg:sticky lg:top-0 lg:col-span-5'>
        <CardHeader className='border-b'>
          <div className='flex items-center gap-2.5'>
            <IconBadge tone='primary' size='md'>
              <Send className='size-4' aria-hidden='true' />
            </IconBadge>
            <div>
              <CardTitle>{t('workspace.admin.messageComposerTitle')}</CardTitle>
              <CardDescription className='text-xs'>
                {t('workspace.admin.messageComposerDesc')}
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className='space-y-4'>
          {/* Audience selector */}
          <div className='space-y-2'>
            <Label>{t('workspace.admin.messageAudienceLabel')}</Label>
            <div className='grid grid-cols-2 gap-2'>
              <button
                type='button'
                aria-pressed={audienceMode === 'broadcast'}
                onClick={() => setAudienceMode('broadcast')}
                className={cn(
                  'focus-visible:ring-ring/50 flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 text-left transition-all outline-none focus-visible:ring-2',
                  audienceMode === 'broadcast'
                    ? 'border-primary bg-primary/8 text-foreground'
                    : 'border-border bg-background text-muted-foreground hover:border-border/90 hover:text-foreground'
                )}
              >
                <IconBadge
                  tone={audienceMode === 'broadcast' ? 'primary' : 'neutral'}
                  size='sm'
                >
                  <Megaphone className='size-3.5' aria-hidden='true' />
                </IconBadge>
                <div className='min-w-0'>
                  <p className='truncate text-xs font-semibold'>
                    {t('workspace.admin.messageBroadcastLabel')}
                  </p>
                  <p className='text-muted-foreground truncate text-[11px]'>
                    {t('workspace.admin.messageBroadcastHint')}
                  </p>
                </div>
              </button>

              <button
                type='button'
                aria-pressed={audienceMode === 'targeted'}
                onClick={() => setAudienceMode('targeted')}
                className={cn(
                  'focus-visible:ring-ring/50 flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 text-left transition-all outline-none focus-visible:ring-2',
                  audienceMode === 'targeted'
                    ? 'border-primary bg-primary/8 text-foreground'
                    : 'border-border bg-background text-muted-foreground hover:border-border/90 hover:text-foreground'
                )}
              >
                <IconBadge
                  tone={audienceMode === 'targeted' ? 'info' : 'neutral'}
                  size='sm'
                >
                  <User className='size-3.5' aria-hidden='true' />
                </IconBadge>
                <div className='min-w-0'>
                  <p className='truncate text-xs font-semibold'>
                    {t('workspace.admin.messageTargetedLabel')}
                  </p>
                  <p className='text-muted-foreground truncate text-[11px]'>
                    {t('workspace.admin.messageTargetedHint')}
                  </p>
                </div>
              </button>
            </div>
          </div>

          <div className='space-y-3'>
            {audienceMode === 'targeted' ? (
              <div className='space-y-1.5'>
                <Label htmlFor={`${formIdPrefix}-uid`}>
                  {t('workspace.admin.messageTargetUidLabel')}
                </Label>
                <ComboboxInput
                  id={`${formIdPrefix}-uid`}
                  options={userComboOptions}
                  value={targetUserInput}
                  onValueChange={handleTargetUserChange}
                  allowCustomValue
                  placeholder={t(
                    'workspace.admin.messageTargetUserPlaceholder'
                  )}
                  emptyText='workspace.admin.messageTargetUserEmpty'
                />
                {targetUserId ? (
                  <p className='text-muted-foreground text-xs'>
                    {t('workspace.admin.messageSelectedUserHint', {
                      id: targetUserId,
                    })}
                  </p>
                ) : (
                  <p className='text-muted-foreground text-xs'>
                    {t('workspace.admin.messageTargetUserHint')}
                  </p>
                )}
              </div>
            ) : null}

            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-cat`}>
                {t('workspace.admin.fieldCategory')}
              </Label>
              <AdminSelectField
                id={`${formIdPrefix}-cat`}
                value={category}
                onValueChange={setCategory}
                options={categorySelectOptions}
              />
            </div>
          </div>

          <div className='space-y-1.5'>
            <div className='flex items-center gap-1'>
              <Label htmlFor={`${formIdPrefix}-title`}>
                {t('workspace.tickets.titleLabel')}
              </Label>
              <span aria-hidden='true' className='text-destructive text-xs'>
                *
              </span>
            </div>
            <Input
              id={`${formIdPrefix}-title`}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('workspace.admin.messageTitlePlaceholder')}
            />
          </div>

          <div className='space-y-1.5'>
            <div className='flex items-center justify-between gap-2'>
              <div className='flex items-center gap-1'>
                <Label htmlFor={`${formIdPrefix}-content`}>
                  {t('workspace.tickets.contentLabel')}
                </Label>
                <span aria-hidden='true' className='text-destructive text-xs'>
                  *
                </span>
              </div>
              <span className='text-muted-foreground text-xs tabular-nums'>
                {t('workspace.admin.charCount', {
                  count: formatNumber(content.length, locale),
                })}
              </span>
            </div>
            <Textarea
              id={`${formIdPrefix}-content`}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t('workspace.tickets.contentPlaceholder')}
              className='min-h-[112px]'
            />
          </div>
        </CardContent>

        <CardFooter className='justify-end'>
          <Button
            type='button'
            size='sm'
            disabled={!canSend}
            onClick={handleSendClick}
            className='gap-1.5 text-xs'
          >
            <Send className='size-3.5' aria-hidden='true' />
            <span>{t('workspace.admin.sendMessageBtn')}</span>
          </Button>
        </CardFooter>
      </Card>

      {/* Right: Message History */}
      <Card className='lg:col-span-7'>
        <CardHeader className='border-b'>
          <div className='flex items-center gap-2.5'>
            <IconBadge tone='info' size='md'>
              <Bell className='size-4' aria-hidden='true' />
            </IconBadge>
            <div>
              <CardTitle>{t('workspace.admin.messageHistoryTitle')}</CardTitle>
              <CardDescription className='text-xs'>
                {t('workspace.admin.messageHistoryCount', {
                  count: formatNumber(messages.length, locale),
                })}
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className='space-y-4'>
          <search
            aria-label={t('workspace.admin.messageHistoryTitle')}
            className='flex flex-wrap items-center justify-between gap-2'
          >
            <div className='flex flex-wrap items-center gap-2'>
              <AdminSegmentedFilter
                value={historyFilter}
                onChange={setHistoryFilter}
                options={historyFilterOptions}
                ariaLabel={t('workspace.admin.messageAudienceLabel')}
              />
              <div className='w-36'>
                <AdminSelectField
                  size='sm'
                  value={categoryFilter}
                  onValueChange={setCategoryFilter}
                  options={categoryFilterOptions}
                  ariaLabel={t('workspace.admin.fieldCategory')}
                />
              </div>
            </div>
            <AdminSearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder={t('workspace.admin.messagesSearchPlaceholder')}
              className='sm:w-48'
            />
          </search>

          {messageHistoryContent}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmBroadcast}
        onOpenChange={setConfirmBroadcast}
        title={t('workspace.admin.broadcastConfirmTitle')}
        desc={t('workspace.admin.broadcastConfirmDesc', {
          title: title.trim(),
        })}
        confirmText={t('workspace.admin.sendMessageBtn')}
        isLoading={createMutation.isPending}
        handleConfirm={() => createMutation.mutate()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title={t('workspace.admin.deleteConfirmTitle')}
        desc={t('workspace.admin.deleteItemConfirmDesc', {
          name: deleteTarget?.title ?? '',
        })}
        confirmText={t('workspace.common.delete')}
        destructive
        isLoading={deleteMutation.isPending}
        handleConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
        }}
      />
    </div>
  )
}
