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
import { Link } from '@tanstack/react-router'
import { ExternalLink, Plus, Send, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Header, Main } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  adminCreateHelpArticle,
  adminCreateSiteMessage,
  adminDeleteHelpArticle,
  adminDeleteSiteMessage,
  adminGetComplaints,
  adminGetFeedbacks,
  adminGetHelpArticles,
  adminGetSiteMessages,
  adminGetRelayDefaults,
  adminGetSupportConfig,
  adminGetWorkspaceModels,
  adminReplyComplaint,
  adminReplyFeedback,
  adminUpdateHelpArticle,
  adminUpdateRelayDefaults,
  adminUpdateSupportConfig,
  adminUpsertWorkspaceModelMeta,
} from '@/features/mowan/workspace/api'
import { ModelAvatar } from '@/features/mowan/workspace/components/shared'
import type {
  AdminModelListItem,
  HelpArticleCategory,
  HelpArticleItem,
  SiteMessageCategory,
  SupportConfig,
  TicketStatus,
  WorkspaceTicketItem,
} from '@/features/mowan/workspace/types'
import { formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import {
  AdminPromptExpertsSection,
  AdminSkillsSection,
  AdminVoiceCloneFeesSection,
} from './WorkspaceAdminSections'

type AdminTab =
  | 'models'
  | 'experts'
  | 'skills'
  | 'voiceFees'
  | 'relayDefaults'
  | 'help'
  | 'messages'
  | 'tickets'
  | 'support'

export function WorkspaceAdminPage() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<AdminTab>('models')

  const tabs: ReadonlyArray<{ id: AdminTab; labelKey: string }> = [
    { id: 'models', labelKey: 'workspace.admin.tabModels' },
    { id: 'experts', labelKey: 'workspace.admin.tabExperts' },
    { id: 'skills', labelKey: 'workspace.admin.tabSkills' },
    { id: 'voiceFees', labelKey: 'workspace.admin.tabVoiceFees' },
    { id: 'relayDefaults', labelKey: 'workspace.admin.tabRelayDefaults' },
    { id: 'help', labelKey: 'workspace.admin.tabHelp' },
    { id: 'messages', labelKey: 'workspace.admin.tabMessages' },
    { id: 'tickets', labelKey: 'workspace.admin.tabTickets' },
    { id: 'support', labelKey: 'workspace.admin.tabSupport' },
  ]

  return (
    <>
      <Header>
        <div className='flex w-full items-center justify-between gap-3'>
          <div>
            <h1 className='text-base font-bold tracking-tight'>
              {t('workspace.admin.pageTitle')}
            </h1>
            <p className='text-muted-foreground text-xs'>
              {t('workspace.admin.pageSubtitle')}
            </p>
          </div>
          <Button
            type='button'
            variant='outline'
            size='sm'
            render={<Link to='/workspace' />}
            className='gap-1.5 text-xs'
          >
            <ExternalLink className='size-3.5' aria-hidden='true' />
            <span>{t('workspace.admin.openWorkspaceBtn')}</span>
          </Button>
        </div>
      </Header>

      <Main className='space-y-4'>
        <div
          role='tablist'
          className='border-border bg-muted/40 flex flex-wrap gap-1 rounded-xl border p-1'
        >
          {tabs.map((item) => (
            <button
              key={item.id}
              type='button'
              role='tab'
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                tab === item.id
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t(item.labelKey)}
            </button>
          ))}
        </div>

        {tab === 'models' ? <AdminModelsSection /> : null}
        {tab === 'experts' ? <AdminPromptExpertsSection /> : null}
        {tab === 'skills' ? <AdminSkillsSection /> : null}
        {tab === 'voiceFees' ? <AdminVoiceCloneFeesSection /> : null}
        {tab === 'relayDefaults' ? <AdminRelayDefaultsSection /> : null}
        {tab === 'help' ? <AdminHelpSection /> : null}
        {tab === 'messages' ? <AdminMessagesSection /> : null}
        {tab === 'tickets' ? <AdminTicketsSection /> : null}
        {tab === 'support' ? <AdminSupportSection /> : null}
      </Main>
    </>
  )
}

function AdminModelsSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<AdminModelListItem | null>(null)
  const [category, setCategory] = useState('chat')
  const [displayName, setDisplayName] = useState('')
  const [vendor, setVendor] = useState('')
  const [iconUrl, setIconUrl] = useState('')
  const [summary, setSummary] = useState('')
  const [guideMarkdown, setGuideMarkdown] = useState('')
  const [paramSchemaJson, setParamSchemaJson] = useState('')
  const [isNew, setIsNew] = useState(false)
  const [sortOrder, setSortOrder] = useState(0)
  const [enabled, setEnabled] = useState(true)

  const modelsQuery = useQuery({
    queryKey: ['workspace-admin', 'models'],
    queryFn: ({ signal }) => adminGetWorkspaceModels(signal),
  })

  const openEditor = (item: AdminModelListItem) => {
    setEditing(item)
    setCategory(item.meta?.category || 'chat')
    setDisplayName(item.meta?.display_name || item.model_name)
    setVendor(item.meta?.vendor || '')
    setIconUrl(item.meta?.icon_url || '')
    setSummary(item.meta?.summary || '')
    setGuideMarkdown(item.meta?.guide_markdown || '')
    setParamSchemaJson(item.meta?.param_schema_json || '')
    setIsNew(Boolean(item.meta?.is_new))
    setSortOrder(item.meta?.sort_order ?? 0)
    setEnabled(item.meta ? item.meta.enabled : true)
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!editing) throw new Error('No model selected')
      return adminUpsertWorkspaceModelMeta({
        model_name: editing.model_name,
        category,
        display_name: displayName,
        vendor,
        icon_url: iconUrl,
        summary,
        guide_markdown: guideMarkdown,
        is_new: isNew,
        sort_order: sortOrder,
        param_schema_json: paramSchemaJson,
        enabled,
      })
    },
    onSuccess: () => {
      setEditing(null)
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'models'],
      })
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'bootstrap'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const items = modelsQuery.data ?? []

  return (
    <div className='space-y-3'>
      <div className='grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3'>
        {items.map((item) => (
          <div
            key={item.model_name}
            className='border-border bg-card flex flex-col justify-between gap-3 rounded-xl border p-3.5 text-xs'
          >
            <div>
              <div className='flex items-center justify-between gap-2'>
                <div className='flex min-w-0 items-center gap-2'>
                  <ModelAvatar
                    iconUrl={item.meta?.icon_url}
                    displayName={item.meta?.display_name || item.model_name}
                    className='size-8 rounded-lg'
                  />
                  <span className='text-foreground truncate font-semibold'>
                    {item.meta?.display_name || item.model_name}
                  </span>
                </div>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[10px] font-medium',
                    item.configured_active
                      ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                      : 'bg-muted text-muted-foreground'
                  )}
                >
                  {item.configured_active
                    ? t('workspace.admin.activeBadge')
                    : t('workspace.admin.unconfiguredBadge')}
                </span>
              </div>
              <div className='text-muted-foreground mt-0.5'>
                {item.model_name}
              </div>
              {item.meta?.summary ? (
                <p className='text-muted-foreground mt-1.5 line-clamp-2'>
                  {item.meta.summary}
                </p>
              ) : null}
            </div>
            <div className='flex justify-end'>
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={() => openEditor(item)}
                className='h-7 text-xs'
              >
                {t('workspace.admin.configureBtn')}
              </Button>
            </div>
          </div>
        ))}
      </div>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
        title={editing?.model_name ?? ''}
        description={t('workspace.admin.modelMetaSubtitle')}
        contentClassName='sm:max-w-2xl'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => setEditing(null)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              {t('workspace.common.save')}
            </Button>
          </>
        }
      >
        <div className='grid gap-3 text-xs sm:grid-cols-2'>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldDisplayName')}
            </span>
            <Input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldCategory')}
            </span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className='border-input bg-background flex h-9 w-full rounded-md border px-2.5 text-xs'
            >
              <option value='chat'>chat</option>
              <option value='image'>image</option>
              <option value='video'>video</option>
              <option value='audio'>audio</option>
            </select>
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldVendor')}
            </span>
            <Input value={vendor} onChange={(e) => setVendor(e.target.value)} />
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldSortOrder')}
            </span>
            <Input
              type='number'
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
            />
          </label>
          <label className='space-y-1 sm:col-span-2'>
            <span className='font-medium'>
              {t('workspace.admin.fieldIconUrl')}
            </span>
            <Input
              value={iconUrl}
              onChange={(e) => setIconUrl(e.target.value)}
              placeholder='https://...'
            />
          </label>
          <label className='space-y-1 sm:col-span-2'>
            <span className='font-medium'>
              {t('workspace.admin.fieldSummary')}
            </span>
            <Textarea
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className='min-h-[60px]'
            />
          </label>
          <label className='space-y-1 sm:col-span-2'>
            <span className='font-medium'>
              {t('workspace.admin.fieldGuide')}
            </span>
            <Textarea
              value={guideMarkdown}
              onChange={(e) => setGuideMarkdown(e.target.value)}
              className='min-h-[96px]'
            />
          </label>
          <label className='space-y-1 sm:col-span-2'>
            <span className='font-medium'>
              {t('workspace.admin.fieldParamSchema')}
            </span>
            <Textarea
              value={paramSchemaJson}
              onChange={(e) => setParamSchemaJson(e.target.value)}
              placeholder='{"fields": []}'
              className='min-h-[64px] font-mono'
            />
          </label>
          <div className='flex items-center gap-4 sm:col-span-2'>
            <label className='inline-flex items-center gap-2'>
              <Switch
                checked={isNew}
                onCheckedChange={(v) => setIsNew(Boolean(v))}
              />
              <span>NEW</span>
            </label>
            <label className='inline-flex items-center gap-2'>
              <Switch
                checked={enabled}
                onCheckedChange={(v) => setEnabled(Boolean(v))}
              />
              <span>{t('workspace.admin.fieldEnabled')}</span>
            </label>
          </div>
        </div>
      </Dialog>
    </div>
  )
}

function AdminHelpSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<HelpArticleItem | 'new' | null>(null)
  const [category, setCategory] = useState<HelpArticleCategory>('llm')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [sortOrder, setSortOrder] = useState(10)
  const [published, setPublished] = useState(true)

  const helpQuery = useQuery({
    queryKey: ['workspace-admin', 'help'],
    queryFn: ({ signal }) => adminGetHelpArticles(signal),
  })

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        category,
        title: title.trim(),
        content_markdown: content.trim(),
        sort_order: sortOrder,
        published,
      }
      if (editing === 'new') {
        return adminCreateHelpArticle(payload)
      }
      if (editing) {
        return adminUpdateHelpArticle(editing.id, payload)
      }
      throw new Error('Invalid state')
    },
    onSuccess: () => {
      setEditing(null)
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'help'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => adminDeleteHelpArticle(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'help'],
      })
    },
    onError: (err) => handleServerError(err),
  })

  return (
    <div className='space-y-3 text-xs'>
      <div className='flex justify-end'>
        <Button
          type='button'
          size='sm'
          onClick={() => {
            setEditing('new')
            setCategory('llm')
            setTitle('')
            setContent('')
            setSortOrder(10)
            setPublished(true)
          }}
          className='gap-1 text-xs'
        >
          <Plus className='size-3.5' />
          <span>{t('workspace.admin.newArticleBtn')}</span>
        </Button>
      </div>

      <div className='space-y-2'>
        {(helpQuery.data ?? []).map((art) => (
          <div
            key={art.id}
            className='border-border bg-card flex items-center justify-between gap-3 rounded-xl border p-3.5'
          >
            <div className='min-w-0'>
              <div className='text-foreground truncate font-semibold'>
                {art.title}
              </div>
              <div className='text-muted-foreground'>
                {art.category} · #{art.sort_order} ·{' '}
                {art.published ? 'Published' : 'Draft'}
              </div>
            </div>
            <div className='flex shrink-0 items-center gap-1.5'>
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={() => {
                  setEditing(art)
                  setCategory(art.category)
                  setTitle(art.title)
                  setContent(art.content_markdown)
                  setSortOrder(art.sort_order)
                  setPublished(art.published)
                }}
                className='h-7 text-xs'
              >
                {t('workspace.admin.editBtn')}
              </Button>
              <Button
                type='button'
                size='sm'
                variant='destructive'
                onClick={() => deleteMutation.mutate(art.id)}
                className='h-7 px-2'
              >
                <Trash2 className='size-3.5' />
              </Button>
            </div>
          </div>
        ))}
      </div>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
        title={t('workspace.admin.tabHelp')}
        footer={
          <Button
            type='button'
            disabled={
              !title.trim() || !content.trim() || saveMutation.isPending
            }
            onClick={() => saveMutation.mutate()}
          >
            {t('workspace.common.save')}
          </Button>
        }
      >
        <div className='space-y-3 text-xs'>
          <div className='grid gap-3 sm:grid-cols-2'>
            <label className='space-y-1'>
              <span className='font-medium'>
                {t('workspace.admin.fieldCategory')}
              </span>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as HelpArticleCategory)
                }
                className='border-input bg-background flex h-9 w-full rounded-md border px-2.5 text-xs'
              >
                <option value='llm'>llm</option>
                <option value='agent'>agent</option>
                <option value='openapi'>openapi</option>
                <option value='account'>account</option>
              </select>
            </label>
            <label className='space-y-1'>
              <span className='font-medium'>
                {t('workspace.admin.fieldSortOrder')}
              </span>
              <Input
                type='number'
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
              />
            </label>
          </div>
          <label className='block space-y-1'>
            <span className='font-medium'>
              {t('workspace.tickets.titleLabel')}
            </span>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className='block space-y-1'>
            <span className='font-medium'>
              {t('workspace.tickets.contentLabel')}
            </span>
            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className='min-h-[120px]'
            />
          </label>
          <label className='inline-flex items-center gap-2'>
            <Switch
              checked={published}
              onCheckedChange={(v) => setPublished(Boolean(v))}
            />
            <span>{t('workspace.admin.fieldPublished')}</span>
          </label>
        </div>
      </Dialog>
    </div>
  )
}

function AdminMessagesSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [userId, setUserId] = useState(0)
  const [category, setCategory] = useState<SiteMessageCategory>('account')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')

  const msgQuery = useQuery({
    queryKey: ['workspace-admin', 'messages'],
    queryFn: ({ signal }) => adminGetSiteMessages(signal),
  })

  const createMutation = useMutation({
    mutationFn: () =>
      adminCreateSiteMessage({
        user_id: userId,
        category,
        title: title.trim(),
        content: content.trim(),
      }),
    onSuccess: () => {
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
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'messages'],
      })
    },
    onError: (err) => handleServerError(err),
  })

  return (
    <div className='space-y-4 text-xs'>
      <div className='border-border bg-card space-y-3 rounded-xl border p-4'>
        <div className='grid gap-3 sm:grid-cols-3'>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.targetUserId')} (0 = Broadcast)
            </span>
            <Input
              type='number'
              min={0}
              value={userId}
              onChange={(e) =>
                setUserId(Math.max(0, Number(e.target.value) || 0))
              }
            />
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldCategory')}
            </span>
            <select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as SiteMessageCategory)
              }
              className='border-input bg-background flex h-9 w-full rounded-md border px-2.5 text-xs'
            >
              <option value='fund'>fund</option>
              <option value='package'>package</option>
              <option value='account'>account</option>
              <option value='feedback'>feedback</option>
              <option value='task'>task</option>
            </select>
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.tickets.titleLabel')}
            </span>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
        </div>
        <Textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={t('workspace.tickets.contentPlaceholder')}
          className='min-h-[72px]'
        />
        <div className='flex justify-end'>
          <Button
            type='button'
            size='sm'
            disabled={
              !title.trim() || !content.trim() || createMutation.isPending
            }
            onClick={() => createMutation.mutate()}
            className='gap-1.5 text-xs'
          >
            <Send className='size-3.5' />
            <span>{t('workspace.admin.sendMessageBtn')}</span>
          </Button>
        </div>
      </div>

      <div className='space-y-2'>
        {(msgQuery.data ?? []).map((m) => (
          <div
            key={m.id}
            className='border-border bg-card flex items-center justify-between gap-2 rounded-xl border p-3'
          >
            <div>
              <div className='text-foreground font-semibold'>{m.title}</div>
              <div className='text-muted-foreground'>
                {m.user_id === 0 ? 'Broadcast' : `User #${m.user_id}`} ·{' '}
                {m.category} · {formatTimestampToDate(m.created_at)}
              </div>
            </div>
            <Button
              type='button'
              size='sm'
              variant='destructive'
              onClick={() => deleteMutation.mutate(m.id)}
              className='h-7 px-2'
            >
              <Trash2 className='size-3.5' />
            </Button>
          </div>
        ))}
      </div>
    </div>
  )
}

function AdminTicketsSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [kind, setKind] = useState<'complaints' | 'feedbacks'>('complaints')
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

  return (
    <div className='space-y-3 text-xs'>
      <div className='flex gap-1.5'>
        <Button
          type='button'
          size='sm'
          variant={kind === 'complaints' ? 'default' : 'outline'}
          onClick={() => setKind('complaints')}
          className='text-xs'
        >
          {t('workspace.menu.complaint')}
        </Button>
        <Button
          type='button'
          size='sm'
          variant={kind === 'feedbacks' ? 'default' : 'outline'}
          onClick={() => setKind('feedbacks')}
          className='text-xs'
        >
          {t('workspace.menu.feedback')}
        </Button>
      </div>

      <div className='space-y-2'>
        {(ticketsQuery.data ?? []).map((item) => (
          <div
            key={item.id}
            className='border-border bg-card space-y-2 rounded-xl border p-3.5'
          >
            <div className='flex items-center justify-between gap-2'>
              <span className='text-foreground font-semibold'>
                #{item.id} · User #{item.user_id} · {item.title}
              </span>
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={() => {
                  setReplying(item)
                  setStatus(item.status)
                  setReplyText(item.admin_reply || '')
                }}
                className='h-7 text-xs'
              >
                {t('workspace.admin.replyBtn')}
              </Button>
            </div>
            <p className='text-muted-foreground'>{item.content}</p>
          </div>
        ))}
      </div>

      <Dialog
        open={Boolean(replying)}
        onOpenChange={(open) => {
          if (!open) setReplying(null)
        }}
        title={replying?.title ?? ''}
        footer={
          <Button
            type='button'
            disabled={replyMutation.isPending}
            onClick={() => replyMutation.mutate()}
          >
            {t('workspace.common.save')}
          </Button>
        }
      >
        <div className='space-y-3 text-xs'>
          <label className='block space-y-1'>
            <span className='font-medium'>Status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as TicketStatus)}
              className='border-input bg-background flex h-9 w-full rounded-md border px-2.5 text-xs'
            >
              <option value='pending'>pending</option>
              <option value='processing'>processing</option>
              <option value='resolved'>resolved</option>
              <option value='closed'>closed</option>
            </select>
          </label>
          <label className='block space-y-1'>
            <span className='font-medium'>
              {t('workspace.tickets.adminReplyLabel')}
            </span>
            <Textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              className='min-h-[96px]'
            />
          </label>
        </div>
      </Dialog>
    </div>
  )
}

function AdminSupportSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const supportQuery = useQuery({
    queryKey: ['workspace-admin', 'support'],
    queryFn: ({ signal }) => adminGetSupportConfig(signal),
  })

  const [draft, setDraft] = useState<SupportConfig>({
    online_enabled: true,
    hours: '',
    channels: [],
    contact_wechat: '',
    contact_email: '',
    qr_url: '',
    notice: '',
  })

  useEffect(() => {
    if (supportQuery.data) {
      setDraft(supportQuery.data)
    }
  }, [supportQuery.data])

  const saveMutation = useMutation({
    mutationFn: () => adminUpdateSupportConfig(draft),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'support'],
      })
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'bootstrap'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  return (
    <div className='border-border bg-card max-w-2xl space-y-3 rounded-xl border p-4 text-xs'>
      <label className='block space-y-1'>
        <span className='font-medium'>{t('workspace.admin.supportHours')}</span>
        <Input
          value={draft.hours}
          onChange={(e) => setDraft({ ...draft, hours: e.target.value })}
        />
      </label>
      <div className='grid gap-3 sm:grid-cols-2'>
        <label className='space-y-1'>
          <span className='font-medium'>Email</span>
          <Input
            value={draft.contact_email}
            onChange={(e) =>
              setDraft({ ...draft, contact_email: e.target.value })
            }
          />
        </label>
        <label className='space-y-1'>
          <span className='font-medium'>WeChat</span>
          <Input
            value={draft.contact_wechat}
            onChange={(e) =>
              setDraft({ ...draft, contact_wechat: e.target.value })
            }
          />
        </label>
      </div>
      <label className='block space-y-1'>
        <span className='font-medium'>
          {t('workspace.admin.supportNotice')}
        </span>
        <Textarea
          value={draft.notice}
          onChange={(e) => setDraft({ ...draft, notice: e.target.value })}
          className='min-h-[84px]'
        />
      </label>
      <div className='flex justify-end'>
        <Button
          type='button'
          disabled={saveMutation.isPending}
          onClick={() => saveMutation.mutate()}
        >
          {t('workspace.common.save')}
        </Button>
      </div>
    </div>
  )
}

function AdminRelayDefaultsSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const defaultsQuery = useQuery({
    queryKey: ['workspace-admin', 'relay-defaults'],
    queryFn: ({ signal }) => adminGetRelayDefaults(signal),
  })

  const [retries, setRetries] = useState(2)
  const [injectModelIdentity, setInjectModelIdentity] = useState(true)

  useEffect(() => {
    if (typeof defaultsQuery.data?.default_failover_retries === 'number') {
      setRetries(defaultsQuery.data.default_failover_retries)
    }
    if (typeof defaultsQuery.data?.inject_model_identity === 'boolean') {
      setInjectModelIdentity(defaultsQuery.data.inject_model_identity)
    }
  }, [defaultsQuery.data])

  const saveMutation = useMutation({
    mutationFn: () =>
      adminUpdateRelayDefaults({
        default_failover_retries: Math.min(5, Math.max(0, Math.round(retries))),
        inject_model_identity: injectModelIdentity,
      }),
    onSuccess: (saved) => {
      setRetries(saved.default_failover_retries)
      if (typeof saved.inject_model_identity === 'boolean') {
        setInjectModelIdentity(saved.inject_model_identity)
      }
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'relay-defaults'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  return (
    <div className='border-border bg-card max-w-2xl space-y-4 rounded-xl border p-4 text-xs'>
      <div>
        <h2 className='text-sm font-semibold'>
          {t('workspace.admin.relayDefaultsTitle')}
        </h2>
        <p className='text-muted-foreground mt-1'>
          {t('workspace.admin.relayDefaultsDesc')}
        </p>
      </div>
      <label className='block space-y-1.5'>
        <span className='font-medium'>
          {t('workspace.admin.relayDefaultFailoverLabel')}
        </span>
        <div className='flex items-center gap-2'>
          <Input
            type='number'
            min={0}
            max={5}
            step={1}
            data-testid='admin-default-failover-retries'
            className='w-28'
            value={retries}
            onChange={(e) => {
              const parsed = Number(e.target.value)
              if (Number.isNaN(parsed)) return
              setRetries(Math.min(5, Math.max(0, Math.round(parsed))))
            }}
          />
          <span className='text-muted-foreground'>0–5</span>
        </div>
        <p className='text-muted-foreground'>
          {t('workspace.admin.relayDefaultFailoverHint')}
        </p>
      </label>
      <div className='border-border/70 bg-muted/20 flex items-start justify-between gap-4 rounded-lg border p-3'>
        <div className='space-y-1'>
          <label
            htmlFor='admin-inject-model-identity-switch'
            className='cursor-pointer font-medium'
          >
            {t('workspace.admin.relayInjectModelIdentityLabel')}
          </label>
          <p className='text-muted-foreground leading-relaxed'>
            {t('workspace.admin.relayInjectModelIdentityHint')}
          </p>
        </div>
        <Switch
          id='admin-inject-model-identity-switch'
          data-testid='admin-inject-model-identity'
          checked={injectModelIdentity}
          onCheckedChange={(v) => setInjectModelIdentity(Boolean(v))}
        />
      </div>
      <div className='flex justify-end'>
        <Button
          type='button'
          data-testid='admin-save-relay-defaults'
          disabled={saveMutation.isPending}
          onClick={() => saveMutation.mutate()}
        >
          {t('workspace.common.save')}
        </Button>
      </div>
    </div>
  )
}
