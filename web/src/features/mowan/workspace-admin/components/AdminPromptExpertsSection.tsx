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
  Camera,
  CheckCircle2,
  CopyPlus,
  EyeOff,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Pencil,
  Plus,
  Tag,
  Trash2,
  Wand2,
  X,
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
import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ComboboxInput } from '@/components/ui/combobox-input'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  adminBatchUpdatePromptExperts,
  adminCreatePromptExpert,
  adminDeletePromptExpert,
  adminGetPromptExperts,
  adminUpdatePromptExpert,
} from '@/features/mowan/workspace/api'
import type {
  AdminPromptExpertRecord,
  PromptExpertKind,
} from '@/features/mowan/workspace/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { AdminImageUploadField } from './AdminImageUploadField'
import {
  AdminListSkeleton,
  AdminMultiSelectChips,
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
  EXPERT_CATEGORY_PRESETS,
  EXPERT_MIN_REF_PRESETS,
  EXPERT_SLOT_LABEL_KEYS,
  EXPERT_SLOT_OPTIONS,
  isAssetImageUrl,
  SORT_ORDER_PRESETS,
} from './constants'

const EMPTY_EXPERTS: AdminPromptExpertRecord[] = []
const MAX_PROMPT_RUNES = 20_000
const MAX_TAGS = 8
const MAX_TAG_RUNES = 20

const EXPERT_CATEGORY_FILTERS = [
  { id: 'all', labelKey: 'workspace.promptExpert.categoryAll' },
  { id: '通用', labelKey: 'workspace.promptExpert.categoryGeneral' },
  { id: '行业', labelKey: 'workspace.promptExpert.categoryIndustry' },
  { id: '任务型', labelKey: 'workspace.promptExpert.categoryTask' },
] as const

function buildFallbackCoverGradient(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 360
  }
  const h1 = Math.abs(hash) % 360
  const h2 = (h1 + 40) % 360
  return `linear-gradient(135deg, hsl(${h1}, 48%, 24%), hsl(${h2}, 54%, 15%))`
}

export function AdminPromptExpertsSection() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const [kindFilter, setKindFilter] = useState<'all' | PromptExpertKind>('all')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const deferredSearch = useDeferredValue(searchQuery.trim().toLowerCase())

  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const [editing, setEditing] = useState<
    AdminPromptExpertRecord | 'new' | null
  >(null)
  const [deleteTarget, setDeleteTarget] =
    useState<AdminPromptExpertRecord | null>(null)

  const [kind, setKind] = useState<PromptExpertKind>('image')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('通用')
  const [coverUrl, setCoverUrl] = useState('')
  const [coverPreviewUrl, setCoverPreviewUrl] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [tagDraft, setTagDraft] = useState('')
  const [refNote, setRefNote] = useState('')
  const [systemPrompt, setSystemPrompt] = useState('')
  const [requiresRef, setRequiresRef] = useState(false)
  const [minRefImages, setMinRefImages] = useState(0)
  const [maxRefImages, setMaxRefImages] = useState(0)
  const [requiredSlots, setRequiredSlots] = useState<string[]>([])
  const [supportsCameraRec, setSupportsCameraRec] = useState(false)
  const [sortOrder, setSortOrder] = useState(10)
  const [enabled, setEnabled] = useState(true)

  const formIdPrefix = useId()

  const expertsQuery = useQuery({
    queryKey: ['workspace-admin', 'prompt-experts', kindFilter],
    queryFn: ({ signal }) => adminGetPromptExperts(kindFilter, signal),
  })

  const openNew = () => {
    setEditing('new')
    setKind(kindFilter === 'video' ? 'video' : 'image')
    setName('')
    setDescription('')
    setCategory('通用')
    setCoverUrl('')
    setCoverPreviewUrl('')
    setAvatarUrl('')
    setAvatarPreviewUrl('')
    setTags([])
    setTagDraft('')
    setRefNote('')
    setSystemPrompt('')
    setRequiresRef(false)
    setMinRefImages(0)
    setMaxRefImages(0)
    setRequiredSlots([])
    setSupportsCameraRec(kindFilter === 'video')
    setSortOrder(10)
    setEnabled(true)
  }

  const openEdit = (item: AdminPromptExpertRecord) => {
    setEditing(item)
    setKind(item.kind)
    setName(item.name)
    setDescription(item.description)
    setCategory(item.category)
    setCoverUrl(item.cover_url ?? '')
    setCoverPreviewUrl(item.cover_url ?? '')
    setAvatarUrl(item.avatar_url ?? '')
    setAvatarPreviewUrl(item.avatar_url ?? '')
    setTags(item.tags ?? [])
    setTagDraft('')
    setRefNote(item.ref_note ?? '')
    setSystemPrompt(item.system_prompt)
    setRequiresRef(item.requires_ref)
    setMinRefImages(item.min_ref_images)
    setMaxRefImages(item.max_ref_images ?? 0)
    setRequiredSlots(item.required_slots ?? [])
    setSupportsCameraRec(item.supports_camera_rec)
    setSortOrder(item.sort_order)
    setEnabled(item.enabled)
  }

  const openDuplicate = (item: AdminPromptExpertRecord) => {
    setEditing('new')
    setKind(item.kind)
    setName(`${item.name} (${t('workspace.admin.copySuffix')})`)
    setDescription(item.description)
    setCategory(item.category || '通用')
    setCoverUrl(item.cover_url ?? '')
    setCoverPreviewUrl(item.cover_url ?? '')
    setAvatarUrl(item.avatar_url ?? '')
    setAvatarPreviewUrl(item.avatar_url ?? '')
    setTags(item.tags ?? [])
    setTagDraft('')
    setRefNote(item.ref_note ?? '')
    setSystemPrompt(item.system_prompt)
    setRequiresRef(item.requires_ref)
    setMinRefImages(item.min_ref_images)
    setMaxRefImages(item.max_ref_images ?? 0)
    setRequiredSlots(item.required_slots ?? [])
    setSupportsCameraRec(item.supports_camera_rec)
    setSortOrder(item.sort_order + 1)
    setEnabled(item.enabled)
  }

  const handleAddTag = () => {
    const cleaned = tagDraft.trim()
    if (!cleaned || tags.length >= MAX_TAGS) return
    const next = [...cleaned].slice(0, MAX_TAG_RUNES).join('')
    if (!tags.includes(next)) {
      setTags((prev) => [...prev, next])
    }
    setTagDraft('')
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        kind,
        name: name.trim(),
        description: description.trim(),
        category: category.trim(),
        cover_url: coverUrl.trim(),
        avatar_url: avatarUrl.trim(),
        tags,
        ref_note: refNote.trim(),
        system_prompt: systemPrompt.trim(),
        requires_ref:
          requiresRef || minRefImages > 0 || requiredSlots.length > 0,
        min_ref_images: minRefImages,
        max_ref_images: maxRefImages,
        required_slots: requiredSlots,
        supports_camera_rec: supportsCameraRec || kind === 'video',
        sort_order: sortOrder,
        enabled,
      }
      if (editing === 'new') {
        return adminCreatePromptExpert(payload)
      }
      if (editing) {
        return adminUpdatePromptExpert(editing.id, payload)
      }
      throw new Error('Invalid state')
    },
    onSuccess: () => {
      setEditing(null)
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'prompt-experts'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminDeletePromptExpert(id),
    onSuccess: () => {
      setDeleteTarget(null)
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'prompt-experts'],
      })
      toast.success(t('workspace.admin.deletedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const batchMutation = useMutation({
    mutationFn: (payload: { ids: string[]; enabled: boolean }) =>
      adminBatchUpdatePromptExperts(payload),
    onSuccess: (res) => {
      setSelectedIds([])
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'prompt-experts'],
      })
      toast.success(
        t('workspace.admin.batchUpdatedToast', {
          count: formatNumber(res.updated, locale),
        })
      )
    },
    onError: (err) => handleServerError(err),
  })

  const items = expertsQuery.data ?? EMPTY_EXPERTS

  const stats = useMemo(() => {
    let imageCount = 0
    let videoCount = 0
    let enabledCount = 0
    const byCategory: Record<string, number> = {
      all: items.length,
      通用: 0,
      行业: 0,
      任务型: 0,
    }
    for (const item of items) {
      if (item.kind === 'image') imageCount += 1
      if (item.kind === 'video') videoCount += 1
      if (item.enabled) enabledCount += 1
      const cat = item.category?.trim()
      if (cat && Object.hasOwn(byCategory, cat)) {
        byCategory[cat] += 1
      }
    }
    return {
      total: items.length,
      imageCount,
      videoCount,
      enabledCount,
      byCategory,
    }
  }, [items])

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (
        categoryFilter !== 'all' &&
        (item.category?.trim() || '') !== categoryFilter
      ) {
        return false
      }
      if (!deferredSearch) return true
      const haystack = [
        item.name,
        item.category,
        item.description,
        item.ref_note ?? '',
        ...(item.tags ?? []),
        item.system_prompt,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(deferredSearch)
    })
  }, [items, categoryFilter, deferredSearch])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const visibleSelectedCount = useMemo(
    () => filteredItems.filter((item) => selectedSet.has(item.id)).length,
    [filteredItems, selectedSet]
  )
  const allVisibleSelected =
    filteredItems.length > 0 && visibleSelectedCount === filteredItems.length

  const toggleSelectOne = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      if (!checked) return prev.filter((item) => item !== id)
      return prev.includes(id) ? prev : [...prev, id]
    })
  }

  const toggleSelectAllVisible = (checked: boolean) => {
    if (checked) {
      setSelectedIds(filteredItems.map((item) => item.id))
    } else {
      const visibleIds = new Set(filteredItems.map((item) => item.id))
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.has(id)))
    }
  }

  const kindFilterOptions = useMemo(
    () => [
      { value: 'all' as const, label: t('workspace.admin.expertsFilterAll') },
      {
        value: 'image' as const,
        label: t('workspace.admin.expertsFilterImage'),
      },
      {
        value: 'video' as const,
        label: t('workspace.admin.expertsFilterVideo'),
      },
    ],
    [t]
  )

  const categoryFilterOptions = useMemo(
    () =>
      EXPERT_CATEGORY_FILTERS.map((cat) => ({
        value: cat.id,
        label: t(cat.labelKey),
        count: stats.byCategory[cat.id] ?? 0,
      })),
    [stats.byCategory, t]
  )

  const kindSelectOptions = useMemo(
    () => [
      {
        value: 'image' as const,
        label: t('workspace.admin.expertsFilterImage'),
      },
      {
        value: 'video' as const,
        label: t('workspace.admin.expertsFilterVideo'),
      },
    ],
    [t]
  )

  const categoryComboOptions = useMemo(() => {
    const seen = new Set<string>()
    const list: { value: string; label: string }[] = []
    for (const preset of EXPERT_CATEGORY_PRESETS[kind]) {
      if (!seen.has(preset)) {
        seen.add(preset)
        list.push({ value: preset, label: preset })
      }
    }
    for (const item of items) {
      const trimmed = item.category?.trim()
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed)
        list.push({ value: trimmed, label: trimmed })
      }
    }
    return list
  }, [items, kind])

  const slotChipOptions = useMemo(() => {
    const primary = EXPERT_SLOT_OPTIONS.filter((s) => s.kinds.includes(kind))
    const secondary = EXPERT_SLOT_OPTIONS.filter((s) => !s.kinds.includes(kind))
    return [...primary, ...secondary].map((s) => ({
      value: s.value,
      label: t(s.labelKey),
      code: s.value,
    }))
  }, [kind, t])

  const minRefPresetOptions = useMemo(
    () =>
      EXPERT_MIN_REF_PRESETS.map((n) => ({
        value: n,
        label: formatNumber(n, locale),
      })),
    [locale]
  )

  const sortPresetOptions = useMemo(
    () =>
      SORT_ORDER_PRESETS.map((n) => ({
        value: n,
        label: formatNumber(n, locale),
      })),
    [locale]
  )

  const promptRunes = useMemo(() => [...systemPrompt].length, [systemPrompt])
  const promptOverLimit = promptRunes > MAX_PROMPT_RUNES
  const maxLessThanMin = maxRefImages > 0 && maxRefImages < minRefImages

  if (expertsQuery.isError && !expertsQuery.data) {
    return (
      <ErrorState
        title={t('workspace.admin.loadFailed')}
        onRetry={() => void expertsQuery.refetch()}
      />
    )
  }

  let expertsListContent: ReactNode
  if (expertsQuery.isLoading) {
    expertsListContent = <AdminListSkeleton count={4} />
  } else if (filteredItems.length === 0) {
    expertsListContent = (
      <EmptyState
        bordered
        icon={Wand2}
        title={
          searchQuery || categoryFilter !== 'all'
            ? t('workspace.admin.noMatchingResults')
            : t('workspace.admin.expertEmpty')
        }
        action={
          searchQuery || categoryFilter !== 'all' ? (
            <Button
              type='button'
              size='sm'
              variant='outline'
              onClick={() => {
                setSearchQuery('')
                setCategoryFilter('all')
              }}
            >
              {t('workspace.admin.resetFiltersBtn')}
            </Button>
          ) : (
            <Button type='button' size='sm' onClick={openNew}>
              <Plus className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.admin.newExpertBtn')}</span>
            </Button>
          )
        }
      />
    )
  } else {
    expertsListContent = (
      <div className='grid gap-3 lg:grid-cols-2'>
        {filteredItems.map((item) => {
          const isVideo = item.kind === 'video'
          const isSelected = selectedSet.has(item.id)
          const hasCover = isAssetImageUrl(item.cover_url)
          const hasAvatarImg = isAssetImageUrl(item.avatar_url)
          const itemTags = item.tags ?? []

          return (
            <article
              key={item.id}
              data-testid={`admin-expert-row-${item.id}`}
              className={cn(
                'bg-card ring-foreground/10 hover:ring-primary/35 flex flex-col justify-between overflow-hidden rounded-xl ring-1 transition-all duration-150 hover:shadow-sm',
                isSelected && 'ring-primary/70 ring-2',
                !item.enabled && 'opacity-75'
              )}
            >
              {/* WYSIWYG 16:9 Cover + Floating Avatar Header */}
              <div
                className='relative aspect-[21/8] w-full overflow-hidden'
                style={
                  hasCover
                    ? undefined
                    : {
                        background: buildFallbackCoverGradient(
                          item.id || item.name
                        ),
                      }
                }
              >
                {hasCover && item.cover_url ? (
                  <img
                    src={item.cover_url}
                    alt={item.name}
                    loading='lazy'
                    className='size-full object-cover'
                  />
                ) : null}
                <div className='absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/15' />

                {/* Top-Left Batch Selection Checkbox + Top-Right Status Pill */}
                <div className='absolute top-2.5 right-3 left-3 flex items-center justify-between gap-2'>
                  <div className='bg-background/90 flex items-center gap-1.5 rounded-md px-1.5 py-1 shadow-xs backdrop-blur-xs'>
                    <Checkbox
                      data-testid={`admin-expert-select-${item.id}`}
                      checked={isSelected}
                      aria-label={t('workspace.admin.selectItemAria', {
                        name: item.name,
                      })}
                      onCheckedChange={(checked) =>
                        toggleSelectOne(item.id, Boolean(checked))
                      }
                    />
                    <Badge
                      variant='secondary'
                      className='h-4 px-1.5 text-[10px]'
                    >
                      {isVideo
                        ? t('workspace.admin.expertsFilterVideo')
                        : t('workspace.admin.expertsFilterImage')}
                    </Badge>
                    {item.category ? (
                      <Badge
                        variant='outline'
                        className='bg-background/70 h-4 px-1.5 text-[10px]'
                      >
                        {item.category}
                      </Badge>
                    ) : null}
                  </div>
                  <AdminStatusPill
                    tone={item.enabled ? 'success' : 'neutral'}
                    label={
                      item.enabled
                        ? t('workspace.admin.statusActive')
                        : t('workspace.admin.statusHidden')
                    }
                  />
                </div>

                {/* Bottom Avatar + Title */}
                <div className='absolute right-3 bottom-2.5 left-3 flex items-center gap-2.5'>
                  <span className='bg-card/95 ring-background/90 flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full text-sm font-semibold shadow-sm ring-2'>
                    {hasAvatarImg && item.avatar_url ? (
                      <img
                        src={item.avatar_url}
                        alt=''
                        loading='lazy'
                        className='size-full object-cover'
                      />
                    ) : (
                      <span>
                        {item.avatar_url?.trim() || item.name.slice(0, 1)}
                      </span>
                    )}
                  </span>
                  <div className='min-w-0 flex-1'>
                    <div className='flex items-center gap-1.5'>
                      <h3 className='truncate text-sm font-semibold text-white drop-shadow-xs'>
                        {item.name}
                      </h3>
                      <span className='rounded bg-black/45 px-1.5 py-0.25 text-[10px] text-white/85 tabular-nums'>
                        #{formatNumber(item.sort_order, locale)}
                      </span>
                    </div>
                    {item.description ? (
                      <p className='line-clamp-1 text-xs text-white/80'>
                        {item.description}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className='flex flex-1 flex-col gap-2.5 p-3.5'>
                {itemTags.length > 0 ? (
                  <div className='flex flex-wrap items-center gap-1'>
                    {itemTags.map((tag) => (
                      <Badge
                        key={tag}
                        variant='secondary'
                        className='gap-0.5 text-[10px]'
                      >
                        <Tag
                          className='size-2.5 opacity-60'
                          aria-hidden='true'
                        />
                        <span>{tag}</span>
                      </Badge>
                    ))}
                  </div>
                ) : null}

                {item.ref_note ? (
                  <p className='border-border/60 bg-muted/30 text-muted-foreground rounded-lg border px-2.5 py-1.5 text-[11px] leading-relaxed'>
                    {item.ref_note}
                  </p>
                ) : null}

                {item.system_prompt ? (
                  <div className='border-border/60 bg-muted/35 relative rounded-lg border px-3 py-2 pr-9'>
                    <p className='text-muted-foreground line-clamp-2 font-mono text-[11px] leading-relaxed'>
                      {item.system_prompt}
                    </p>
                    <CopyButton
                      value={item.system_prompt}
                      size='icon'
                      className='absolute top-1.5 right-1.5 size-6'
                      iconClassName='size-3'
                      aria-label={t('workspace.admin.copySystemPromptAria')}
                    />
                  </div>
                ) : null}

                <div className='flex flex-wrap items-center gap-1.5'>
                  {item.requires_ref || item.min_ref_images > 0 ? (
                    <Badge
                      variant='outline'
                      className='text-muted-foreground gap-1 text-[11px]'
                    >
                      <ImagePlus className='size-3' aria-hidden='true' />
                      <span>
                        {t('workspace.admin.expertRefBadge', {
                          count: formatNumber(
                            Math.max(1, item.min_ref_images),
                            locale
                          ),
                        })}
                        {item.max_ref_images && item.max_ref_images > 0
                          ? ` / <=${formatNumber(item.max_ref_images, locale)}`
                          : ''}
                      </span>
                    </Badge>
                  ) : null}
                  {item.supports_camera_rec ? (
                    <Badge
                      variant='outline'
                      className='text-muted-foreground gap-1 text-[11px]'
                    >
                      <Camera className='size-3' aria-hidden='true' />
                      <span>{t('workspace.admin.fieldSupportsCameraRec')}</span>
                    </Badge>
                  ) : null}
                  {(item.required_slots ?? []).map((slot) => {
                    const labelKey = EXPERT_SLOT_LABEL_KEYS[slot]
                    return (
                      <Badge
                        key={slot}
                        variant='outline'
                        className='text-[10px]'
                      >
                        {labelKey ? t(labelKey) : slot}
                      </Badge>
                    )
                  })}
                </div>
              </div>

              <footer className='border-border/60 flex items-center justify-end gap-1.5 border-t px-3.5 py-2.5'>
                <Button
                  type='button'
                  size='sm'
                  variant='ghost'
                  data-testid={`admin-expert-duplicate-${item.id}`}
                  onClick={() => openDuplicate(item)}
                  className='h-7 gap-1 text-xs'
                >
                  <CopyPlus className='size-3' aria-hidden='true' />
                  <span>{t('workspace.admin.duplicateBtn')}</span>
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  onClick={() => openEdit(item)}
                  className='h-7 gap-1 text-xs'
                >
                  <Pencil className='size-3' aria-hidden='true' />
                  <span>{t('workspace.admin.editBtn')}</span>
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant='destructive'
                  onClick={() => setDeleteTarget(item)}
                  aria-label={`${t('workspace.common.delete')} ${item.name}`}
                  className='h-7 px-2'
                >
                  <Trash2 className='size-3.5' aria-hidden='true' />
                </Button>
              </footer>
            </article>
          )
        })}
      </div>
    )
  }

  const activeCoverPreview = coverPreviewUrl || coverUrl
  const activeAvatarPreview = avatarPreviewUrl || avatarUrl

  return (
    <div data-testid='admin-experts-section' className='space-y-4'>
      <AdminStatStrip
        items={[
          {
            id: 'total',
            label: t('workspace.admin.expertsTitle'),
            value: stats.total,
            icon: Wand2,
            tone: 'primary',
          },
          {
            id: 'image',
            label: t('workspace.admin.statExpertsImage'),
            value: stats.imageCount,
            icon: ImageIcon,
            tone: 'chart-2',
          },
          {
            id: 'video',
            label: t('workspace.admin.statExpertsVideo'),
            value: stats.videoCount,
            icon: Film,
            tone: 'chart-3',
          },
          {
            id: 'enabled',
            label: t('workspace.admin.statusActive'),
            value: stats.enabledCount,
            icon: CheckCircle2,
            tone: 'success',
          },
        ]}
      />

      <AdminToolbar ariaLabel={t('workspace.admin.expertsTitle')}>
        <div className='flex flex-wrap items-center gap-2'>
          <AdminSegmentedFilter
            value={kindFilter}
            onChange={(next) => {
              setKindFilter(next)
              setSelectedIds([])
            }}
            options={kindFilterOptions}
            ariaLabel={t('workspace.admin.fieldKind')}
          />
          <AdminSegmentedFilter
            value={categoryFilter}
            onChange={setCategoryFilter}
            options={categoryFilterOptions}
            ariaLabel={t('workspace.admin.fieldCategory')}
          />
        </div>
        <div className='flex w-full flex-wrap items-center gap-2 sm:w-auto'>
          <AdminSearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={t('workspace.admin.expertsSearchPlaceholder')}
            className='sm:w-56'
          />
          <Button
            type='button'
            size='sm'
            data-testid='admin-new-expert-btn'
            onClick={openNew}
            className='h-8 gap-1.5 text-xs'
          >
            <Plus className='size-3.5' aria-hidden='true' />
            <span>{t('workspace.admin.newExpertBtn')}</span>
          </Button>
        </div>
      </AdminToolbar>

      {/* Multi-Select & Batch Action Bar */}
      {filteredItems.length > 0 ? (
        <div
          data-testid='admin-experts-batch-bar'
          className='border-border/70 bg-muted/25 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs'
        >
          <label className='inline-flex cursor-pointer items-center gap-2 font-medium'>
            <Checkbox
              data-testid='admin-experts-select-all'
              checked={allVisibleSelected}
              onCheckedChange={(v) => toggleSelectAllVisible(Boolean(v))}
            />
            <span>{t('workspace.admin.selectAllFiltered')}</span>
            {selectedIds.length > 0 ? (
              <Badge variant='secondary' className='text-[11px] tabular-nums'>
                {t('workspace.admin.selectedCountTag', {
                  count: formatNumber(selectedIds.length, locale),
                })}
              </Badge>
            ) : null}
          </label>
          {selectedIds.length > 0 ? (
            <div className='flex flex-wrap items-center gap-1.5'>
              <Button
                type='button'
                size='sm'
                variant='outline'
                data-testid='admin-experts-batch-enable'
                disabled={batchMutation.isPending}
                onClick={() =>
                  batchMutation.mutate({ ids: selectedIds, enabled: true })
                }
                className='h-7 gap-1 text-xs'
              >
                <CheckCircle2 className='size-3' aria-hidden='true' />
                <span>{t('workspace.admin.batchEnableBtn')}</span>
              </Button>
              <Button
                type='button'
                size='sm'
                variant='outline'
                data-testid='admin-experts-batch-disable'
                disabled={batchMutation.isPending}
                onClick={() =>
                  batchMutation.mutate({ ids: selectedIds, enabled: false })
                }
                className='h-7 gap-1 text-xs'
              >
                <EyeOff className='size-3' aria-hidden='true' />
                <span>{t('workspace.admin.batchDisableBtn')}</span>
              </Button>
              <Button
                type='button'
                size='sm'
                variant='ghost'
                onClick={() => setSelectedIds([])}
                className='h-7 text-xs'
              >
                {t('workspace.common.clear')}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {expertsListContent}

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
        title={
          editing === 'new'
            ? t('workspace.admin.newExpertBtn')
            : t('workspace.admin.editExpertTitle')
        }
        description={t('workspace.admin.expertsTitle')}
        contentClassName='sm:max-w-3xl max-h-[90vh]'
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
                !name.trim() ||
                !systemPrompt.trim() ||
                promptOverLimit ||
                maxLessThanMin ||
                saveMutation.isPending
              }
              onClick={() => saveMutation.mutate()}
            >
              {t('workspace.common.save')}
            </Button>
          </>
        }
      >
        <div className='space-y-4'>
          {/* WYSIWYG Live Preview Card */}
          <div className='border-border overflow-hidden rounded-xl border'>
            <div
              className='relative aspect-[21/7] w-full overflow-hidden'
              style={
                isAssetImageUrl(activeCoverPreview)
                  ? undefined
                  : {
                      background: buildFallbackCoverGradient(name || kind),
                    }
              }
            >
              {isAssetImageUrl(activeCoverPreview) ? (
                <img
                  src={activeCoverPreview}
                  alt={name || t('workspace.admin.fieldName')}
                  className='size-full object-cover'
                />
              ) : null}
              <div className='absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent' />
              <div className='absolute right-3 bottom-2.5 left-3 flex items-center gap-2.5'>
                <span className='bg-card/95 ring-background/90 flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full text-sm font-semibold shadow-sm ring-2'>
                  {isAssetImageUrl(activeAvatarPreview) ? (
                    <img
                      src={activeAvatarPreview}
                      alt=''
                      className='size-full object-cover'
                    />
                  ) : (
                    <span>
                      {activeAvatarPreview.trim() ||
                        name.trim().slice(0, 1) ||
                        '✨'}
                    </span>
                  )}
                </span>
                <div className='min-w-0 flex-1 text-white'>
                  <div className='flex items-center gap-1.5'>
                    <span className='truncate text-sm font-semibold'>
                      {name.trim() || t('workspace.admin.fieldName')}
                    </span>
                    {category.trim() ? (
                      <span className='rounded bg-black/45 px-1.5 py-0.25 text-[10px]'>
                        {category.trim()}
                      </span>
                    ) : null}
                  </div>
                  <p className='truncate text-xs text-white/80'>
                    {description.trim() ||
                      t('workspace.admin.fieldDescription')}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className='grid gap-4 sm:grid-cols-2'>
            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-kind`}>
                {t('workspace.admin.fieldKind')}
              </Label>
              <AdminSelectField
                id={`${formIdPrefix}-kind`}
                value={kind}
                onValueChange={setKind}
                options={kindSelectOptions}
              />
            </div>

            <div className='space-y-1.5'>
              <div className='flex items-center gap-1'>
                <Label htmlFor={`${formIdPrefix}-name`}>
                  {t('workspace.admin.fieldName')}
                </Label>
                <span aria-hidden='true' className='text-destructive text-xs'>
                  *
                </span>
              </div>
              <Input
                id={`${formIdPrefix}-name`}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-category`}>
                {t('workspace.admin.fieldCategory')}
              </Label>
              <ComboboxInput
                id={`${formIdPrefix}-category`}
                options={categoryComboOptions}
                value={category}
                onValueChange={setCategory}
                allowCustomValue
                placeholder={t('workspace.admin.expertCategoryPlaceholder')}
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

            <div className='sm:col-span-2'>
              <AdminImageUploadField
                id={`${formIdPrefix}-cover-url`}
                label={t('workspace.admin.fieldCoverUrl')}
                value={coverUrl}
                onChange={setCoverUrl}
                previewUrl={coverPreviewUrl}
                onPreviewUrlChange={setCoverPreviewUrl}
                aspect='video'
                placeholder='/images/mowan/workspace/experts/...'
                uploadTestId='admin-expert-cover-upload'
              />
            </div>

            <div className='sm:col-span-2'>
              <AdminImageUploadField
                id={`${formIdPrefix}-avatar-url`}
                label={t('workspace.admin.fieldAvatar')}
                value={avatarUrl}
                onChange={setAvatarUrl}
                previewUrl={avatarPreviewUrl}
                onPreviewUrlChange={setAvatarPreviewUrl}
                aspect='square'
                placeholder='/images/mowan/workspace/experts/... or ✨'
                uploadTestId='admin-expert-avatar-upload'
              />
            </div>

            <div className='space-y-1.5 sm:col-span-2'>
              <Label htmlFor={`${formIdPrefix}-desc`}>
                {t('workspace.admin.fieldDescription')}
              </Label>
              <Input
                id={`${formIdPrefix}-desc`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {/* Tags Editor */}
            <div className='space-y-1.5 sm:col-span-2'>
              <div className='flex items-center justify-between'>
                <Label htmlFor={`${formIdPrefix}-tags`}>
                  {t('workspace.promptExpert.tagsLabel')}
                </Label>
                <span className='text-muted-foreground text-xs tabular-nums'>
                  {formatNumber(tags.length, locale)} /{' '}
                  {formatNumber(MAX_TAGS, locale)}
                </span>
              </div>
              <div className='flex items-center gap-2'>
                <Input
                  id={`${formIdPrefix}-tags`}
                  value={tagDraft}
                  maxLength={MAX_TAG_RUNES}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAddTag()
                    }
                  }}
                  placeholder={t('workspace.promptExpert.tagsPlaceholder')}
                  className='h-8 flex-1 text-xs'
                />
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  disabled={!tagDraft.trim() || tags.length >= MAX_TAGS}
                  onClick={handleAddTag}
                  className='h-8 gap-1 text-xs'
                >
                  <Plus className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.promptExpert.addTagBtn')}</span>
                </Button>
              </div>
              {tags.length > 0 ? (
                <div className='flex flex-wrap gap-1.5'>
                  {tags.map((tag) => (
                    <Badge
                      key={tag}
                      variant='secondary'
                      className='gap-1 pr-1 text-[11px]'
                    >
                      <span>{tag}</span>
                      <button
                        type='button'
                        aria-label={`${t('workspace.common.delete')} ${tag}`}
                        onClick={() =>
                          setTags((prev) => prev.filter((x) => x !== tag))
                        }
                        className='hover:text-destructive rounded-full p-0.5'
                      >
                        <X className='size-2.5' aria-hidden='true' />
                      </button>
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>

            <div className='space-y-1.5 sm:col-span-2'>
              <div className='flex items-center justify-between gap-2'>
                <div className='flex items-center gap-1'>
                  <Label htmlFor={`${formIdPrefix}-prompt`}>
                    {t('workspace.admin.fieldSystemPrompt')}
                  </Label>
                  <span aria-hidden='true' className='text-destructive text-xs'>
                    *
                  </span>
                </div>
                <span
                  className={cn(
                    'text-xs tabular-nums',
                    promptOverLimit
                      ? 'text-destructive font-medium'
                      : 'text-muted-foreground'
                  )}
                >
                  {formatNumber(promptRunes, locale)} /{' '}
                  {formatNumber(MAX_PROMPT_RUNES, locale)}
                </span>
              </div>
              <Textarea
                id={`${formIdPrefix}-prompt`}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                className={cn(
                  'min-h-[140px] font-mono text-xs leading-relaxed',
                  promptOverLimit && 'border-destructive'
                )}
              />
            </div>

            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-min-ref`}>
                {t('workspace.admin.fieldMinRefImages')}
              </Label>
              <div className='flex flex-wrap items-center gap-2'>
                <Input
                  id={`${formIdPrefix}-min-ref`}
                  type='number'
                  min={0}
                  max={16}
                  value={minRefImages}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value) || 0
                    setMinRefImages(nextVal)
                    if (nextVal > 0) setRequiresRef(true)
                  }}
                  className='w-20 tabular-nums'
                />
                <AdminPresetPills
                  value={minRefImages}
                  onSelect={(val) => {
                    setMinRefImages(val)
                    if (val > 0) setRequiresRef(true)
                  }}
                  options={minRefPresetOptions}
                  ariaLabel={t('workspace.admin.fieldMinRefImages')}
                />
              </div>
            </div>

            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-max-ref`}>
                {t('workspace.promptExpert.maxRefsInputLabel')}
              </Label>
              <Input
                id={`${formIdPrefix}-max-ref`}
                type='number'
                min={0}
                max={16}
                value={maxRefImages}
                onChange={(e) =>
                  setMaxRefImages(
                    Math.max(0, Math.min(16, Number(e.target.value) || 0))
                  )
                }
                className={cn(
                  'w-24 tabular-nums',
                  maxLessThanMin && 'border-destructive'
                )}
              />
              {maxLessThanMin ? (
                <p className='text-destructive text-xs'>
                  {t('workspace.promptExpert.maxLessThanMinError')}
                </p>
              ) : null}
            </div>

            <div className='space-y-1.5 sm:col-span-2'>
              <Label htmlFor={`${formIdPrefix}-ref-note`}>
                {t('workspace.promptExpert.refNoteLabel')}
              </Label>
              <Input
                id={`${formIdPrefix}-ref-note`}
                maxLength={300}
                value={refNote}
                onChange={(e) => setRefNote(e.target.value)}
                placeholder={t('workspace.promptExpert.refNotePlaceholder')}
              />
            </div>

            <div className='space-y-2 sm:col-span-2'>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <Label>{t('workspace.admin.fieldRequiredSlots')}</Label>
                {requiredSlots.length > 0 ? (
                  <Button
                    type='button'
                    size='xs'
                    variant='ghost'
                    onClick={() => setRequiredSlots([])}
                    className='text-muted-foreground h-6 px-1.5 text-[11px]'
                  >
                    {t('workspace.common.clear')}
                  </Button>
                ) : null}
              </div>
              <AdminMultiSelectChips
                selected={requiredSlots}
                onChange={(next) => {
                  setRequiredSlots(next)
                  if (next.length > 0) setRequiresRef(true)
                }}
                options={slotChipOptions}
                ariaLabel={t('workspace.admin.fieldRequiredSlots')}
                showCode
              />
              <p className='text-muted-foreground text-xs'>
                {t('workspace.admin.expertSlotsHint')}
              </p>
            </div>

            <div className='grid gap-2.5 sm:col-span-2 sm:grid-cols-3'>
              <AdminSwitchCard
                id={`${formIdPrefix}-requires-ref`}
                checked={requiresRef}
                onCheckedChange={setRequiresRef}
                label={t('workspace.admin.fieldRequiresRef')}
              />
              <AdminSwitchCard
                id={`${formIdPrefix}-camera-rec`}
                checked={supportsCameraRec}
                onCheckedChange={setSupportsCameraRec}
                label={t('workspace.admin.fieldSupportsCameraRec')}
              />
              <AdminSwitchCard
                id={`${formIdPrefix}-enabled`}
                checked={enabled}
                onCheckedChange={setEnabled}
                label={t('workspace.admin.fieldEnabled')}
              />
            </div>
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title={t('workspace.admin.deleteConfirmTitle')}
        desc={t('workspace.admin.deleteItemConfirmDesc', {
          name: deleteTarget?.name ?? '',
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
