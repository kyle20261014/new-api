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
  Film,
  Image as ImageIcon,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
  Wand2,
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
import { ComboboxInput } from '@/components/ui/combobox-input'
import { IconBadge } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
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
  SORT_ORDER_PRESETS,
} from './constants'

const EMPTY_EXPERTS: AdminPromptExpertRecord[] = []

export function AdminPromptExpertsSection() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const [kindFilter, setKindFilter] = useState<'all' | PromptExpertKind>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const deferredSearch = useDeferredValue(searchQuery.trim().toLowerCase())

  const [editing, setEditing] = useState<
    AdminPromptExpertRecord | 'new' | null
  >(null)
  const [deleteTarget, setDeleteTarget] =
    useState<AdminPromptExpertRecord | null>(null)

  const [kind, setKind] = useState<PromptExpertKind>('image')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [systemPrompt, setSystemPrompt] = useState('')
  const [requiresRef, setRequiresRef] = useState(false)
  const [minRefImages, setMinRefImages] = useState(0)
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
    setCategory('')
    setSystemPrompt('')
    setRequiresRef(false)
    setMinRefImages(0)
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
    setSystemPrompt(item.system_prompt)
    setRequiresRef(item.requires_ref)
    setMinRefImages(item.min_ref_images)
    setRequiredSlots(item.required_slots ?? [])
    setSupportsCameraRec(item.supports_camera_rec)
    setSortOrder(item.sort_order)
    setEnabled(item.enabled)
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        kind,
        name: name.trim(),
        description: description.trim(),
        category: category.trim(),
        system_prompt: systemPrompt.trim(),
        requires_ref:
          requiresRef || minRefImages > 0 || requiredSlots.length > 0,
        min_ref_images: minRefImages,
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

  const items = expertsQuery.data ?? EMPTY_EXPERTS

  const stats = useMemo(() => {
    let imageCount = 0
    let videoCount = 0
    let enabledCount = 0
    for (const item of items) {
      if (item.kind === 'image') imageCount += 1
      if (item.kind === 'video') videoCount += 1
      if (item.enabled) enabledCount += 1
    }
    return {
      total: items.length,
      imageCount,
      videoCount,
      enabledCount,
    }
  }, [items])

  const filteredItems = useMemo(() => {
    if (!deferredSearch) return items
    return items.filter((item) => {
      const haystack = [
        item.name,
        item.category,
        item.description,
        item.system_prompt,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(deferredSearch)
    })
  }, [items, deferredSearch])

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
          searchQuery
            ? t('workspace.admin.noMatchingResults')
            : t('workspace.admin.expertEmpty')
        }
        action={
          searchQuery ? (
            <Button
              type='button'
              size='sm'
              variant='outline'
              onClick={() => setSearchQuery('')}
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
          return (
            <article
              key={item.id}
              data-testid={`admin-expert-row-${item.id}`}
              className={cn(
                'bg-card ring-foreground/10 hover:ring-primary/35 flex flex-col justify-between gap-3 rounded-xl p-4 ring-1 transition-all duration-150 hover:shadow-sm',
                !item.enabled && 'opacity-75'
              )}
            >
              <div className='space-y-3'>
                <div className='flex items-start justify-between gap-3'>
                  <div className='flex min-w-0 items-start gap-2.5'>
                    <IconBadge
                      tone={isVideo ? 'chart-3' : 'chart-2'}
                      size='md'
                      className='mt-0.5'
                    >
                      {isVideo ? (
                        <Film className='size-4' aria-hidden='true' />
                      ) : (
                        <ImageIcon className='size-4' aria-hidden='true' />
                      )}
                    </IconBadge>
                    <div className='min-w-0 space-y-1'>
                      <div className='flex flex-wrap items-center gap-1.5'>
                        <h3 className='text-foreground truncate text-sm font-semibold'>
                          {item.name}
                        </h3>
                        <Badge variant='secondary' className='text-[11px]'>
                          {isVideo
                            ? t('workspace.admin.expertsFilterVideo')
                            : t('workspace.admin.expertsFilterImage')}
                        </Badge>
                        {item.category ? (
                          <Badge variant='outline' className='text-[11px]'>
                            {item.category}
                          </Badge>
                        ) : null}
                        <Badge
                          variant='outline'
                          className='text-muted-foreground text-[11px] tabular-nums'
                        >
                          #{formatNumber(item.sort_order, locale)}
                        </Badge>
                      </div>
                      {item.description ? (
                        <p className='text-muted-foreground line-clamp-2 text-xs leading-relaxed'>
                          {item.description}
                        </p>
                      ) : null}
                    </div>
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

              <footer className='border-border/60 flex items-center justify-end gap-1.5 border-t pt-3'>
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
        <AdminSegmentedFilter
          value={kindFilter}
          onChange={setKindFilter}
          options={kindFilterOptions}
          ariaLabel={t('workspace.admin.fieldKind')}
        />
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
        contentClassName='sm:max-w-2xl max-h-[88vh]'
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
                !name.trim() || !systemPrompt.trim() || saveMutation.isPending
              }
              onClick={() => saveMutation.mutate()}
            >
              {t('workspace.common.save')}
            </Button>
          </>
        }
      >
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
              <span className='text-muted-foreground text-xs tabular-nums'>
                {t('workspace.admin.charCount', {
                  count: formatNumber(systemPrompt.length, locale),
                })}
              </span>
            </div>
            <Textarea
              id={`${formIdPrefix}-prompt`}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              className='min-h-[140px] font-mono text-xs leading-relaxed'
            />
          </div>

          <div className='space-y-1.5 sm:col-span-2'>
            <Label htmlFor={`${formIdPrefix}-min-ref`}>
              {t('workspace.admin.fieldMinRefImages')}
            </Label>
            <div className='flex flex-wrap items-center gap-2.5'>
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
                className='w-24 tabular-nums'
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
