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
  BookOpen,
  Bot,
  CheckCircle2,
  Code2,
  Eye,
  FileEdit,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  UserCheck,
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

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { IconBadge, type IconBadgeTone } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Markdown } from '@/components/ui/markdown'
import {
  adminCreateHelpArticle,
  adminDeleteHelpArticle,
  adminGetHelpArticles,
  adminUpdateHelpArticle,
} from '@/features/mowan/workspace/api'
import type {
  HelpArticleCategory,
  HelpArticleItem,
} from '@/features/mowan/workspace/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import {
  AdminListSkeleton,
  AdminMarkdownField,
  AdminPresetPills,
  AdminSearchInput,
  AdminSegmentedFilter,
  AdminSelectField,
  AdminStatStrip,
  AdminStatusPill,
  AdminSwitchCard,
  AdminToolbar,
} from './AdminShared'
import {
  HELP_CATEGORIES,
  HELP_CATEGORY_LABEL_KEYS,
  SORT_ORDER_PRESETS,
} from './constants'

type HelpStatusFilter = 'all' | 'published' | 'draft'

const HELP_CATEGORY_META: Record<
  HelpArticleCategory,
  { icon: LucideIcon; tone: IconBadgeTone }
> = {
  llm: { icon: MessageSquare, tone: 'primary' },
  agent: { icon: Bot, tone: 'chart-3' },
  openapi: { icon: Code2, tone: 'chart-2' },
  account: { icon: UserCheck, tone: 'info' },
}

const EMPTY_ARTICLES: HelpArticleItem[] = []

export function AdminHelpSection() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const formIdPrefix = useId()

  const [categoryFilter, setCategoryFilter] = useState<
    'all' | HelpArticleCategory
  >('all')
  const [statusFilter, setStatusFilter] = useState<HelpStatusFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const deferredSearch = useDeferredValue(searchQuery.trim().toLowerCase())

  const [editing, setEditing] = useState<HelpArticleItem | 'new' | null>(null)
  const [previewing, setPreviewing] = useState<HelpArticleItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<HelpArticleItem | null>(null)

  const [category, setCategory] = useState<HelpArticleCategory>('llm')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [sortOrder, setSortOrder] = useState(10)
  const [published, setPublished] = useState(true)

  const helpQuery = useQuery({
    queryKey: ['workspace-admin', 'help'],
    queryFn: ({ signal }) => adminGetHelpArticles(signal),
  })

  const openNew = () => {
    setEditing('new')
    setCategory(categoryFilter === 'all' ? 'llm' : categoryFilter)
    setTitle('')
    setContent('')
    setSortOrder(10)
    setPublished(true)
  }

  const openEdit = (art: HelpArticleItem) => {
    setEditing(art)
    setCategory(art.category)
    setTitle(art.title)
    setContent(art.content_markdown)
    setSortOrder(art.sort_order)
    setPublished(art.published)
  }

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
      setDeleteTarget(null)
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'help'],
      })
      toast.success(t('workspace.admin.deletedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const articles = helpQuery.data ?? EMPTY_ARTICLES

  const stats = useMemo(() => {
    let publishedCount = 0
    let draftCount = 0
    const categories = new Set<string>()
    for (const art of articles) {
      if (art.published) publishedCount += 1
      else draftCount += 1
      categories.add(art.category)
    }
    return {
      total: articles.length,
      publishedCount,
      draftCount,
      categoryCount: categories.size,
    }
  }, [articles])

  const filteredArticles = useMemo(() => {
    return articles.filter((art) => {
      if (categoryFilter !== 'all' && art.category !== categoryFilter) {
        return false
      }
      if (statusFilter === 'published' && !art.published) return false
      if (statusFilter === 'draft' && art.published) return false
      if (!deferredSearch) return true
      return `${art.title} ${art.content_markdown}`
        .toLowerCase()
        .includes(deferredSearch)
    })
  }, [articles, categoryFilter, statusFilter, deferredSearch])

  const categoryFilterOptions = useMemo(
    () => [
      { value: 'all' as const, label: t('workspace.admin.filterAll') },
      ...HELP_CATEGORIES.map((cat) => ({
        value: cat,
        label: t(HELP_CATEGORY_LABEL_KEYS[cat]),
      })),
    ],
    [t]
  )

  const categorySelectOptions = useMemo(
    () =>
      HELP_CATEGORIES.map((cat) => ({
        value: cat,
        label: t(HELP_CATEGORY_LABEL_KEYS[cat]),
      })),
    [t]
  )

  const statusSelectOptions = useMemo(
    () => [
      { value: 'all' as const, label: t('workspace.admin.filterAll') },
      {
        value: 'published' as const,
        label: t('workspace.admin.fieldPublished'),
      },
      { value: 'draft' as const, label: t('workspace.admin.statusDraft') },
    ],
    [t]
  )

  const sortPresetOptions = useMemo(
    () =>
      SORT_ORDER_PRESETS.map((n) => ({
        value: n,
        label: formatNumber(n, locale),
      })),
    [locale]
  )

  const hasFilter =
    categoryFilter !== 'all' || statusFilter !== 'all' || Boolean(searchQuery)

  if (helpQuery.isError && !helpQuery.data) {
    return (
      <ErrorState
        title={t('workspace.admin.loadFailed')}
        onRetry={() => void helpQuery.refetch()}
      />
    )
  }

  let helpListContent: ReactNode
  if (helpQuery.isLoading) {
    helpListContent = <AdminListSkeleton count={4} />
  } else if (filteredArticles.length === 0) {
    helpListContent = (
      <EmptyState
        bordered
        icon={BookOpen}
        title={
          hasFilter
            ? t('workspace.admin.noMatchingResults')
            : t('workspace.admin.helpEmpty')
        }
        action={
          hasFilter ? (
            <Button
              type='button'
              size='sm'
              variant='outline'
              onClick={() => {
                setCategoryFilter('all')
                setStatusFilter('all')
                setSearchQuery('')
              }}
            >
              {t('workspace.admin.resetFiltersBtn')}
            </Button>
          ) : (
            <Button type='button' size='sm' onClick={openNew}>
              <Plus className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.admin.newArticleBtn')}</span>
            </Button>
          )
        }
      />
    )
  } else {
    helpListContent = (
      <div className='space-y-2.5'>
        {filteredArticles.map((art) => {
          const meta = HELP_CATEGORY_META[art.category] ?? {
            icon: BookOpen,
            tone: 'neutral' as IconBadgeTone,
          }
          const CatIcon = meta.icon
          const plainSnippet = art.content_markdown
            .replaceAll(/[#>*_`[\]()]/g, ' ')
            .replaceAll(/\s+/g, ' ')
            .trim()

          return (
            <article
              key={art.id}
              className={cn(
                'bg-card ring-foreground/10 hover:ring-primary/35 flex flex-col justify-between gap-3 rounded-xl p-4 ring-1 transition-all duration-150 sm:flex-row sm:items-start',
                !art.published && 'opacity-80'
              )}
            >
              <div className='flex min-w-0 flex-1 items-start gap-3'>
                <IconBadge tone={meta.tone} size='md' className='mt-0.5'>
                  <CatIcon className='size-4' aria-hidden='true' />
                </IconBadge>
                <div className='min-w-0 flex-1 space-y-1.5'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <h3 className='text-foreground truncate text-sm font-semibold'>
                      {art.title}
                    </h3>
                    <Badge variant='secondary' className='text-[11px]'>
                      {t(HELP_CATEGORY_LABEL_KEYS[art.category])}
                    </Badge>
                    <Badge
                      variant='outline'
                      className='text-muted-foreground text-[11px] tabular-nums'
                    >
                      #{formatNumber(art.sort_order, locale)}
                    </Badge>
                    <AdminStatusPill
                      tone={art.published ? 'success' : 'warning'}
                      label={
                        art.published
                          ? t('workspace.admin.fieldPublished')
                          : t('workspace.admin.statusDraft')
                      }
                    />
                  </div>
                  {plainSnippet ? (
                    <p className='text-muted-foreground line-clamp-2 text-xs leading-relaxed'>
                      {plainSnippet}
                    </p>
                  ) : null}
                  {art.updated_at ? (
                    <p className='text-muted-foreground/80 text-[11px] tabular-nums'>
                      {t('workspace.admin.updatedAtLabel')}:{' '}
                      {formatTimestampToDate(art.updated_at)}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className='flex shrink-0 items-center justify-end gap-1.5'>
                <Button
                  type='button'
                  size='sm'
                  variant='ghost'
                  onClick={() => setPreviewing(art)}
                  className='h-7 gap-1 px-2 text-xs'
                >
                  <Eye className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.admin.markdownPreview')}</span>
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  onClick={() => openEdit(art)}
                  className='h-7 gap-1 text-xs'
                >
                  <Pencil className='size-3' aria-hidden='true' />
                  <span>{t('workspace.admin.editBtn')}</span>
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant='destructive'
                  onClick={() => setDeleteTarget(art)}
                  aria-label={`${t('workspace.common.delete')} ${art.title}`}
                  className='h-7 px-2'
                >
                  <Trash2 className='size-3.5' aria-hidden='true' />
                </Button>
              </div>
            </article>
          )
        })}
      </div>
    )
  }

  return (
    <div data-testid='admin-help-section' className='space-y-4'>
      <AdminStatStrip
        items={[
          {
            id: 'total',
            label: t('workspace.admin.tabHelp'),
            value: stats.total,
            icon: BookOpen,
            tone: 'primary',
          },
          {
            id: 'published',
            label: t('workspace.admin.fieldPublished'),
            value: stats.publishedCount,
            icon: CheckCircle2,
            tone: 'success',
          },
          {
            id: 'drafts',
            label: t('workspace.admin.statusDraft'),
            value: stats.draftCount,
            icon: FileEdit,
            tone: stats.draftCount > 0 ? 'warning' : 'neutral',
          },
          {
            id: 'categories',
            label: t('workspace.admin.statHelpCategories'),
            value: stats.categoryCount,
            icon: Code2,
            tone: 'info',
          },
        ]}
      />

      <AdminToolbar ariaLabel={t('workspace.admin.tabHelp')}>
        <div className='flex flex-wrap items-center gap-2'>
          <AdminSegmentedFilter
            value={categoryFilter}
            onChange={setCategoryFilter}
            options={categoryFilterOptions}
            ariaLabel={t('workspace.admin.fieldCategory')}
          />
          <div className='w-32'>
            <AdminSelectField
              size='sm'
              value={statusFilter}
              onValueChange={setStatusFilter}
              options={statusSelectOptions}
              ariaLabel={t('workspace.admin.fieldStatus')}
            />
          </div>
        </div>
        <div className='flex w-full flex-wrap items-center gap-2 sm:w-auto'>
          <AdminSearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={t('workspace.manual.searchPlaceholder')}
            className='sm:w-56'
          />
          <Button
            type='button'
            size='sm'
            onClick={openNew}
            className='h-8 gap-1.5 text-xs'
          >
            <Plus className='size-3.5' aria-hidden='true' />
            <span>{t('workspace.admin.newArticleBtn')}</span>
          </Button>
        </div>
      </AdminToolbar>

      {helpListContent}

      {/* Markdown Preview Dialog */}
      <Dialog
        open={Boolean(previewing)}
        onOpenChange={(open) => {
          if (!open) setPreviewing(null)
        }}
        title={previewing?.title ?? ''}
        description={
          previewing
            ? `${t(HELP_CATEGORY_LABEL_KEYS[previewing.category])} · #${formatNumber(previewing.sort_order, locale)}`
            : undefined
        }
        contentClassName='sm:max-w-3xl max-h-[85vh]'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => setPreviewing(null)}
            >
              {t('workspace.common.close')}
            </Button>
            {previewing ? (
              <Button
                type='button'
                onClick={() => {
                  const target = previewing
                  setPreviewing(null)
                  openEdit(target)
                }}
              >
                {t('workspace.admin.editBtn')}
              </Button>
            ) : null}
          </>
        }
      >
        <div className='prose-sm py-1'>
          <Markdown>{previewing?.content_markdown ?? ''}</Markdown>
        </div>
      </Dialog>

      {/* Create / Edit Dialog */}
      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
        title={
          editing === 'new'
            ? t('workspace.admin.newArticleBtn')
            : t('workspace.admin.editArticleTitle')
        }
        description={t('workspace.admin.tabHelp')}
        contentClassName='sm:max-w-3xl max-h-[88vh]'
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
              disabled={
                !title.trim() || !content.trim() || saveMutation.isPending
              }
              onClick={() => saveMutation.mutate()}
            >
              {t('workspace.common.save')}
            </Button>
          </>
        }
      >
        <div className='space-y-4'>
          <div className='grid gap-4 sm:grid-cols-2'>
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

            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-sort`}>
                {t('workspace.admin.fieldSortOrder')}
              </Label>
              <Input
                id={`${formIdPrefix}-sort`}
                type='number'
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
              />
              <AdminPresetPills
                value={sortOrder}
                onSelect={setSortOrder}
                options={sortPresetOptions}
                ariaLabel={t('workspace.admin.fieldSortOrder')}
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
            />
          </div>

          <AdminMarkdownField
            id={`${formIdPrefix}-content`}
            label={t('workspace.tickets.contentLabel')}
            required
            value={content}
            onChange={setContent}
            minHeightClassName='min-h-[180px]'
          />

          <AdminSwitchCard
            id={`${formIdPrefix}-published`}
            checked={published}
            onCheckedChange={setPublished}
            label={t('workspace.admin.fieldPublished')}
            description={t('workspace.admin.helpPublishedHint')}
          />
        </div>
      </Dialog>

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
