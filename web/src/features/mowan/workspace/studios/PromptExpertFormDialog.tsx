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
import { useMutation } from '@tanstack/react-query'
import {
  ChevronDown,
  ChevronRight,
  ImagePlus,
  Loader2,
  Plus,
  Smile,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { uploadWorkspaceCatalogAsset } from '../api'
import { PrototypeDialog } from '../components/shared'
import type { AutoRoutingStrategy, WorkspaceModelItem } from '../types'
import {
  createPromptExpert,
  optimizeExpertPrompt,
  updatePromptExpert,
} from './api'
import type { PromptExpertItem } from './types'

export const MAX_EXPERT_PROMPT_RUNES = 20_000
export const MAX_EXPERT_TAGS = 8
export const MAX_EXPERT_TAG_RUNES = 20

const EXPERT_CATEGORIES = [
  { value: '通用', labelKey: 'workspace.promptExpert.categoryGeneral' },
  { value: '行业', labelKey: 'workspace.promptExpert.categoryIndustry' },
  { value: '任务型', labelKey: 'workspace.promptExpert.categoryTask' },
] as const

const EXPERT_EMOJI_PRESETS = [
  '🎨',
  '🎬',
  '📸',
  '✨',
  '🧠',
  '🎭',
  '🛍️',
  '🎥',
  '🪄',
  '📐',
] as const

const SLOT_OPTIONS_BY_KIND: Record<
  'image' | 'video',
  ReadonlyArray<{ key: string; labelKey: string }>
> = {
  image: [
    {
      key: 'referenceImage',
      labelKey: 'workspace.videoStudio.slots.referenceImage',
    },
    { key: 'personImage', labelKey: 'workspace.videoStudio.slots.personImage' },
    { key: 'referenceDoc', labelKey: 'workspace.videoStudio.slots.scriptDoc' },
  ],
  video: [
    { key: 'firstFrame', labelKey: 'workspace.videoStudio.slots.firstFrame' },
    { key: 'lastFrame', labelKey: 'workspace.videoStudio.slots.lastFrame' },
    {
      key: 'referenceImage',
      labelKey: 'workspace.videoStudio.slots.referenceImage',
    },
    {
      key: 'referenceVideo',
      labelKey: 'workspace.videoStudio.slots.referenceVideo',
    },
    {
      key: 'referenceAudio',
      labelKey: 'workspace.videoStudio.slots.referenceAudio',
    },
    { key: 'personImage', labelKey: 'workspace.videoStudio.slots.personImage' },
    { key: 'lipReference', labelKey: 'workspace.admin.slotLipReference' },
    { key: 'referenceDoc', labelKey: 'workspace.videoStudio.slots.scriptDoc' },
  ],
}

function isImageUrl(raw?: string): boolean {
  if (!raw) return false
  const trimmed = raw.trim()
  return (
    trimmed.startsWith('/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  )
}

function countRunes(text: string): number {
  return [...text].length
}

export interface PromptExpertFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  kind: 'image' | 'video'
  editingExpert: PromptExpertItem | null
  chatModels: WorkspaceModelItem[]
  defaultModelName?: string
  routingStrategy?: AutoRoutingStrategy
  onSaved: (saved: PromptExpertItem, wasEditing: boolean) => void
}

export function PromptExpertFormDialog(props: PromptExpertFormDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<string>('通用')
  const [coverUrl, setCoverUrl] = useState('')
  const [coverPreviewUrl, setCoverPreviewUrl] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState('')
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false)
  const [tags, setTags] = useState<string[]>([])
  const [tagDraft, setTagDraft] = useState('')
  const [systemPrompt, setSystemPrompt] = useState('')
  const [requiresRef, setRequiresRef] = useState(false)
  const [minRefImages, setMinRefImages] = useState(0)
  const [maxRefImages, setMaxRefImages] = useState(0)
  const [requiredSlots, setRequiredSlots] = useState<string[]>([])
  const [refNote, setRefNote] = useState('')
  const [supportsCameraRec, setSupportsCameraRec] = useState(
    props.kind === 'video'
  )
  const [refSettingsOpen, setRefSettingsOpen] = useState(false)

  const [uploadingCover, setUploadingCover] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [failedCoverPreviewUrl, setFailedCoverPreviewUrl] = useState<
    string | null
  >(null)
  const [failedAvatarPreviewUrl, setFailedAvatarPreviewUrl] = useState<
    string | null
  >(null)

  const [optimizeModel, setOptimizeModel] = useState(
    props.defaultModelName || props.chatModels[0]?.model_name || ''
  )
  const [preOptimizePrompt, setPreOptimizePrompt] = useState<string | null>(
    null
  )

  const coverInputRef = useRef<HTMLInputElement>(null)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!props.open) return
    const target = props.editingExpert
    if (target) {
      setName(target.name)
      setDescription(target.description || '')
      setCategory(target.category || '通用')
      setCoverUrl(target.cover_url || '')
      setCoverPreviewUrl(target.cover_url || '')
      setAvatarUrl(target.avatar_url || '')
      setAvatarPreviewUrl(target.avatar_url || '')
      setTags(target.tags ?? [])
      setTagDraft('')
      setSystemPrompt(target.system_prompt || '')
      setRequiresRef(Boolean(target.requires_ref))
      setMinRefImages(target.min_ref_images || 0)
      setMaxRefImages(target.max_ref_images || 0)
      setRequiredSlots(target.required_slots ?? [])
      setRefNote(target.ref_note || '')
      setSupportsCameraRec(
        Boolean(target.supports_camera_rec || props.kind === 'video')
      )
      setRefSettingsOpen(
        Boolean(
          target.requires_ref ||
          (target.min_ref_images ?? 0) > 0 ||
          (target.max_ref_images ?? 0) > 0 ||
          (target.required_slots?.length ?? 0) > 0 ||
          target.ref_note
        )
      )
    } else {
      setName('')
      setDescription('')
      setCategory('通用')
      setCoverUrl('')
      setCoverPreviewUrl('')
      setAvatarUrl('')
      setAvatarPreviewUrl('')
      setTags([])
      setTagDraft('')
      setSystemPrompt('')
      setRequiresRef(false)
      setMinRefImages(0)
      setMaxRefImages(0)
      setRequiredSlots([])
      setRefNote('')
      setSupportsCameraRec(props.kind === 'video')
      setRefSettingsOpen(false)
    }
    setPreOptimizePrompt(null)
    setOptimizeModel(
      props.defaultModelName || props.chatModels[0]?.model_name || ''
    )
  }, [
    props.open,
    props.editingExpert,
    props.kind,
    props.defaultModelName,
    props.chatModels,
  ])

  const promptRunes = useMemo(() => countRunes(systemPrompt), [systemPrompt])
  const promptOverLimit = promptRunes > MAX_EXPERT_PROMPT_RUNES
  const maxLessThanMin = maxRefImages > 0 && maxRefImages < minRefImages
  const slotOptions = SLOT_OPTIONS_BY_KIND[props.kind]

  const handleUploadImage = async (file: File, target: 'cover' | 'avatar') => {
    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
    if (file.type && !allowedTypes.includes(file.type.toLowerCase())) {
      toast.error(t('workspace.promptExpert.uploadInvalidImageToast'))
      return
    }
    if (target === 'cover') setUploadingCover(true)
    else setUploadingAvatar(true)
    try {
      const res = await uploadWorkspaceCatalogAsset(file)
      if (target === 'cover') {
        setCoverUrl(res.url)
        setCoverPreviewUrl(res.preview_url || res.url)
      } else {
        setAvatarUrl(res.url)
        setAvatarPreviewUrl(res.preview_url || res.url)
      }
      toast.success(t('workspace.promptExpert.uploadSuccessToast'))
    } catch (err) {
      handleServerError(err)
    } finally {
      if (target === 'cover') setUploadingCover(false)
      else setUploadingAvatar(false)
    }
  }

  const handleAddTag = () => {
    const cleaned = tagDraft.trim()
    if (!cleaned) return
    if (tags.length >= MAX_EXPERT_TAGS) {
      toast.warning(
        t('workspace.promptExpert.tagsLimitHint', {
          max: formatNumber(MAX_EXPERT_TAGS, locale),
        })
      )
      return
    }
    const truncated = [...cleaned].slice(0, MAX_EXPERT_TAG_RUNES).join('')
    if (!tags.includes(truncated)) {
      setTags((prev) => [...prev, truncated])
    }
    setTagDraft('')
  }

  const optimizeMutation = useMutation({
    mutationFn: () =>
      optimizeExpertPrompt({
        kind: props.kind,
        name: name.trim(),
        description: description.trim(),
        system_prompt: systemPrompt.trim(),
        model_name: optimizeModel || props.chatModels[0]?.model_name || '',
        routing_strategy: props.routingStrategy,
      }),
    onSuccess: (res) => {
      setPreOptimizePrompt(res.original_prompt || systemPrompt)
      setSystemPrompt(res.optimized_prompt)
      toast.success(t('workspace.promptExpert.optimizeSuccessToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const saveMutation = useMutation({
    mutationFn: () => {
      const effectiveRequiresRef =
        requiresRef || minRefImages > 0 || requiredSlots.length > 0
      const payload = {
        kind: props.kind,
        name: name.trim(),
        description: description.trim(),
        category: category.trim() || '通用',
        cover_url: coverUrl.trim(),
        avatar_url: avatarUrl.trim(),
        tags,
        ref_note: refNote.trim(),
        system_prompt: systemPrompt.trim(),
        requires_ref: effectiveRequiresRef,
        min_ref_images: minRefImages,
        max_ref_images: maxRefImages,
        required_slots: requiredSlots,
        supports_camera_rec: supportsCameraRec || props.kind === 'video',
      }
      if (props.editingExpert) {
        return updatePromptExpert(props.editingExpert.id, payload)
      }
      return createPromptExpert(payload)
    },
    onSuccess: (saved) => {
      props.onSaved(saved, Boolean(props.editingExpert))
      props.onOpenChange(false)
    },
    onError: (err) => handleServerError(err),
  })

  const activeCoverDisplay = coverPreviewUrl || coverUrl
  const activeAvatarDisplay = avatarPreviewUrl || avatarUrl
  const showAvatarPreviewImg =
    isImageUrl(activeAvatarDisplay) &&
    failedAvatarPreviewUrl !== activeAvatarDisplay
  const showCoverPreviewImg =
    isImageUrl(activeCoverDisplay) &&
    failedCoverPreviewUrl !== activeCoverDisplay
  const isEditing = Boolean(props.editingExpert)

  let avatarInner = (
    <Plus className='text-muted-foreground size-5' aria-hidden='true' />
  )
  if (uploadingAvatar) {
    avatarInner = (
      <Loader2
        className='text-muted-foreground size-4 animate-spin'
        aria-hidden='true'
      />
    )
  } else if (showAvatarPreviewImg) {
    avatarInner = (
      <img
        src={activeAvatarDisplay}
        alt=''
        decoding='async'
        onError={() => setFailedAvatarPreviewUrl(activeAvatarDisplay)}
        className='size-full object-cover'
      />
    )
  } else if (activeAvatarDisplay.trim() && !isImageUrl(activeAvatarDisplay)) {
    avatarInner = <span className='text-2xl'>{activeAvatarDisplay.trim()}</span>
  }

  return (
    <PrototypeDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      nested
      closeOnOutsideClick={false}
      title={
        isEditing
          ? t('workspace.promptExpert.editDialogTitle')
          : t('workspace.promptExpert.createDialogTitle')
      }
      contentClassName='zjbj-dialog max-h-[92vh] sm:p-5'
      footerClassName='sm:-mx-5 sm:-mb-5 sm:px-5 sm:py-3.5'
      footer={
        <>
          <Button
            type='button'
            variant='outline'
            onClick={() => props.onOpenChange(false)}
          >
            {t('workspace.common.cancel')}
          </Button>
          <Button
            type='button'
            data-testid='expert-editor-save-btn'
            disabled={
              !name.trim() ||
              !systemPrompt.trim() ||
              promptOverLimit ||
              maxLessThanMin ||
              uploadingCover ||
              uploadingAvatar ||
              saveMutation.isPending
            }
            onClick={() => saveMutation.mutate()}
            className='bxgzt-accent-btn'
          >
            {saveMutation.isPending ? (
              <Loader2
                className='mr-1.5 size-3.5 animate-spin'
                aria-hidden='true'
              />
            ) : null}
            {isEditing
              ? t('workspace.promptExpert.updateCustomBtn')
              : t('workspace.promptExpert.saveCustomBtn')}
          </Button>
        </>
      }
    >
      <div
        data-testid='expert-custom-editor-form'
        className='space-y-2.5 text-xs'
      >
        {/* Compact Avatar + Cover Upload Row */}
        <div className='zjbj-media-row'>
          <div className='space-y-1.5'>
            <div className='flex items-center justify-between'>
              <span className='text-foreground text-xs font-medium'>
                {t('workspace.promptExpert.avatarShortLabel')}
              </span>
              <Popover open={emojiPickerOpen} onOpenChange={setEmojiPickerOpen}>
                <PopoverTrigger
                  render={
                    <button
                      type='button'
                      aria-label={t(
                        'workspace.promptExpert.avatarQuickPickLabel'
                      )}
                      title={t('workspace.promptExpert.avatarQuickPickLabel')}
                      className='text-muted-foreground hover:text-foreground rounded p-0.5 transition-colors'
                    />
                  }
                >
                  <Smile className='size-3.5' aria-hidden='true' />
                </PopoverTrigger>
                <PopoverContent align='start' className='w-auto p-2'>
                  <div className='grid grid-cols-5 gap-1'>
                    {EXPERT_EMOJI_PRESETS.map((emoji) => (
                      <button
                        key={emoji}
                        type='button'
                        onClick={() => {
                          setAvatarUrl(emoji)
                          setAvatarPreviewUrl(emoji)
                          setEmojiPickerOpen(false)
                        }}
                        className={cn(
                          'flex size-7 items-center justify-center rounded-md border text-sm transition-colors',
                          avatarUrl === emoji
                            ? 'border-orange-500 bg-orange-500/15'
                            : 'border-border/60 bg-background hover:border-border'
                        )}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            <div className='relative w-fit'>
              <input
                ref={avatarInputRef}
                data-testid='expert-form-avatar-input'
                type='file'
                accept='image/png,image/jpeg,image/webp,image/gif'
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void handleUploadImage(file, 'avatar')
                  e.target.value = ''
                }}
              />
              <button
                type='button'
                data-testid='expert-form-avatar-upload'
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                aria-label={t('workspace.promptExpert.uploadAvatarBtn')}
                className='zjbj-avatar-drop'
              >
                {avatarInner}
              </button>
              {avatarUrl ? (
                <button
                  type='button'
                  aria-label={t('workspace.common.clear')}
                  onClick={() => {
                    setAvatarUrl('')
                    setAvatarPreviewUrl('')
                  }}
                  className='absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-black/75 text-white hover:bg-black/90'
                >
                  <X className='size-3' aria-hidden='true' />
                </button>
              ) : null}
            </div>
          </div>

          <div className='space-y-1.5'>
            <span className='text-foreground block text-xs font-medium'>
              {t('workspace.promptExpert.coverOptionalLabel')}
            </span>
            <div className='relative'>
              <input
                ref={coverInputRef}
                data-testid='expert-form-cover-input'
                type='file'
                accept='image/png,image/jpeg,image/webp,image/gif'
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void handleUploadImage(file, 'cover')
                  e.target.value = ''
                }}
              />
              <button
                type='button'
                data-testid='expert-form-cover-upload'
                disabled={uploadingCover}
                onClick={() => coverInputRef.current?.click()}
                className='zjbj-cover-drop'
              >
                {showCoverPreviewImg ? (
                  <>
                    <img
                      src={activeCoverDisplay}
                      alt={name || t('workspace.promptExpert.coverUploadLabel')}
                      decoding='async'
                      onError={() =>
                        setFailedCoverPreviewUrl(activeCoverDisplay)
                      }
                      className='size-full object-cover'
                    />
                    <span className='absolute inset-0 flex items-center justify-center bg-black/35 text-xs font-medium text-white opacity-0 transition-opacity hover:opacity-100'>
                      {t('workspace.promptExpert.uploadCoverBtn')}
                    </span>
                  </>
                ) : (
                  <span className='text-muted-foreground flex items-center gap-1.5 text-xs'>
                    {uploadingCover ? (
                      <Loader2
                        className='size-3.5 animate-spin'
                        aria-hidden='true'
                      />
                    ) : (
                      <ImagePlus className='size-4' aria-hidden='true' />
                    )}
                    <span>{t('workspace.promptExpert.uploadImageLabel')}</span>
                  </span>
                )}
              </button>
              {coverUrl ? (
                <button
                  type='button'
                  aria-label={t('workspace.promptExpert.clearCoverAria')}
                  onClick={() => {
                    setCoverUrl('')
                    setCoverPreviewUrl('')
                  }}
                  className='absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-black/75 text-white hover:bg-black/90'
                >
                  <X className='size-3' aria-hidden='true' />
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Name & Compact Category Selector */}
        <div className='grid gap-3 sm:grid-cols-12'>
          <div className='space-y-1 sm:col-span-7'>
            <Label htmlFor='expert-form-name' className='text-xs'>
              {t('workspace.promptExpert.expertNameLabel')}
              <span className='text-destructive ml-0.5'>*</span>
            </Label>
            <Input
              id='expert-form-name'
              data-testid='expert-editor-name-input'
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('workspace.promptExpert.customNamePlaceholder')}
              className='h-8 text-xs'
            />
          </div>

          <div className='space-y-1 sm:col-span-5'>
            <span className='text-foreground block text-xs font-medium'>
              {t('workspace.promptExpert.expertCategoryLabel')}
            </span>
            <div className='flex flex-wrap items-center gap-1.5 pt-0.5'>
              {EXPERT_CATEGORIES.map((cat) => (
                <button
                  key={cat.value}
                  type='button'
                  aria-pressed={category === cat.value}
                  onClick={() => setCategory(cat.value)}
                  className={cn(
                    'rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors',
                    category === cat.value
                      ? 'border-orange-500/70 bg-orange-500/15 text-orange-600 dark:text-orange-300'
                      : 'border-border text-muted-foreground hover:text-foreground'
                  )}
                >
                  {t(cat.labelKey)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* One-Line Summary */}
        <div className='space-y-1'>
          <Label htmlFor='expert-form-desc' className='text-xs'>
            {t('workspace.promptExpert.oneLineIntroLabel')}
          </Label>
          <Input
            id='expert-form-desc'
            data-testid='expert-editor-desc-input'
            maxLength={300}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('workspace.promptExpert.customDescPlaceholder')}
            className='h-8 text-xs'
          />
        </div>

        {/* Tags Editor (<= 8) */}
        <div className='space-y-1'>
          <div className='flex items-center justify-between'>
            <Label htmlFor='expert-form-tag-input' className='text-xs'>
              {t('workspace.promptExpert.tagsLabel')}
            </Label>
            <span className='text-muted-foreground text-[11px] tabular-nums'>
              {formatNumber(tags.length, locale)} /{' '}
              {formatNumber(MAX_EXPERT_TAGS, locale)}
            </span>
          </div>
          <div className='flex items-center gap-1.5'>
            <Input
              id='expert-form-tag-input'
              data-testid='expert-form-tag-input'
              value={tagDraft}
              maxLength={MAX_EXPERT_TAG_RUNES}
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
              disabled={!tagDraft.trim() || tags.length >= MAX_EXPERT_TAGS}
              onClick={handleAddTag}
              className='h-8 gap-1 px-2.5 text-xs'
            >
              <Plus className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.promptExpert.addTagBtn')}</span>
            </Button>
          </div>
          {tags.length > 0 ? (
            <div className='flex flex-wrap gap-1.5 pt-0.5'>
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
                      setTags((prev) => prev.filter((item) => item !== tag))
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

        {/* System Prompt + Model Switcher + AI Optimize & Undo + Bottom-Right Counter */}
        <div className='space-y-1.5'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <Label htmlFor='expert-form-prompt' className='text-xs'>
              {t('workspace.admin.fieldSystemPrompt')}
              <span className='text-destructive ml-0.5'>*</span>
            </Label>

            <div className='flex flex-wrap items-center gap-1.5'>
              {props.chatModels.length > 0 ? (
                <select
                  aria-label={t('workspace.promptExpert.optimizeModelLabel')}
                  data-testid='expert-optimize-model-select'
                  value={optimizeModel}
                  onChange={(e) => setOptimizeModel(e.target.value)}
                  className='ws-native-select border-input bg-background text-foreground h-7 max-w-[160px] rounded-md border px-2 text-[11px]'
                >
                  {props.chatModels.map((m) => (
                    <option key={m.model_name} value={m.model_name}>
                      {m.display_name || m.model_name}
                    </option>
                  ))}
                </select>
              ) : null}

              {preOptimizePrompt !== null ? (
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  data-testid='expert-optimize-undo-btn'
                  onClick={() => {
                    setSystemPrompt(preOptimizePrompt)
                    setPreOptimizePrompt(null)
                    toast.info(t('workspace.promptExpert.optimizeUndoneToast'))
                  }}
                  className='h-7 gap-1 px-2 text-[11px]'
                >
                  <Undo2 className='size-3' aria-hidden='true' />
                  <span>{t('workspace.promptExpert.undoOptimizeBtn')}</span>
                </Button>
              ) : null}

              <Button
                type='button'
                size='sm'
                variant='outline'
                data-testid='expert-optimize-btn'
                disabled={
                  !systemPrompt.trim() ||
                  promptOverLimit ||
                  props.chatModels.length === 0 ||
                  optimizeMutation.isPending
                }
                onClick={() => optimizeMutation.mutate()}
                className='h-7 gap-1 border-orange-500/40 bg-orange-500/12 px-2.5 text-[11px] text-orange-600 hover:bg-orange-500/20 dark:text-orange-300'
              >
                {optimizeMutation.isPending ? (
                  <Loader2 className='size-3 animate-spin' aria-hidden='true' />
                ) : (
                  <Sparkles className='size-3' aria-hidden='true' />
                )}
                <span>
                  {optimizeMutation.isPending
                    ? t('workspace.promptExpert.optimizingBtn')
                    : t('workspace.promptExpert.aiOptimizeBtn')}
                </span>
              </Button>
            </div>
          </div>

          <p className='text-muted-foreground text-[11px] leading-relaxed'>
            {t('workspace.promptExpert.systemPromptHelper')}
          </p>

          <Textarea
            id='expert-form-prompt'
            data-testid='expert-editor-prompt-input'
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            placeholder={t(
              'workspace.promptExpert.customSystemPromptPlaceholder'
            )}
            className={cn(
              'min-h-[116px] text-xs leading-relaxed',
              promptOverLimit && 'border-destructive'
            )}
          />

          <div className='flex items-center justify-between gap-2'>
            <div>
              {promptOverLimit ? (
                <p className='text-destructive text-[11px]'>
                  {t('workspace.promptExpert.promptOverLimitHint', {
                    max: formatNumber(MAX_EXPERT_PROMPT_RUNES, locale),
                  })}
                </p>
              ) : null}
            </div>
            <span
              data-testid='expert-editor-char-count'
              className={cn(
                'text-[11px] tabular-nums',
                promptOverLimit
                  ? 'font-medium text-red-600 dark:text-red-400'
                  : 'text-muted-foreground'
              )}
            >
              {formatNumber(promptRunes, locale)} /{' '}
              {formatNumber(MAX_EXPERT_PROMPT_RUNES, locale)}
            </span>
          </div>
        </div>

        {/* Collapsible Reference Material Requirements */}
        <div className='border-border bg-muted/15 rounded-xl border'>
          <button
            type='button'
            data-testid='expert-form-ref-settings-toggle'
            aria-expanded={refSettingsOpen}
            onClick={() => setRefSettingsOpen((prev) => !prev)}
            className='flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left'
          >
            <span className='flex flex-col gap-0.5'>
              <span className='flex items-center gap-1.5 font-medium'>
                {refSettingsOpen ? (
                  <ChevronDown className='size-3.5' aria-hidden='true' />
                ) : (
                  <ChevronRight className='size-3.5' aria-hidden='true' />
                )}
                <span>{t('workspace.promptExpert.refSettingsTitle')}</span>
              </span>
              <span className='text-muted-foreground pl-5 text-[11px] font-normal'>
                {t('workspace.promptExpert.refSettingsSubtitle')}
              </span>
            </span>
            <span className='text-muted-foreground shrink-0 text-[11px] font-normal'>
              {requiresRef || minRefImages > 0 || requiredSlots.length > 0
                ? t('workspace.promptExpert.refSettingsConfigured')
                : t('workspace.promptExpert.refSettingsOptional')}
            </span>
          </button>

          {refSettingsOpen ? (
            <div className='border-border/60 space-y-3 border-t p-3.5'>
              <div className='grid gap-3 sm:grid-cols-2'>
                <div className='flex items-center justify-between gap-2'>
                  <Label
                    htmlFor='expert-form-min-ref'
                    className='text-[11px] font-normal'
                  >
                    {t('workspace.promptExpert.minRefsInputLabel')}
                  </Label>
                  <Input
                    id='expert-form-min-ref'
                    type='number'
                    min={0}
                    max={16}
                    value={minRefImages}
                    onChange={(e) => {
                      const val = Math.max(
                        0,
                        Math.min(16, Number(e.target.value) || 0)
                      )
                      setMinRefImages(val)
                      if (val > 0) setRequiresRef(true)
                    }}
                    className='h-8 w-20 text-xs tabular-nums'
                  />
                </div>
                <div className='flex items-center justify-between gap-2'>
                  <Label
                    htmlFor='expert-form-max-ref'
                    className='text-[11px] font-normal'
                  >
                    {t('workspace.promptExpert.maxRefsInputLabel')}
                  </Label>
                  <Input
                    id='expert-form-max-ref'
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
                      'h-8 w-20 text-xs tabular-nums',
                      maxLessThanMin && 'border-destructive'
                    )}
                  />
                </div>
              </div>
              {maxLessThanMin ? (
                <p className='text-destructive text-[11px]'>
                  {t('workspace.promptExpert.maxLessThanMinError')}
                </p>
              ) : null}

              <div className='space-y-1.5'>
                <Label className='text-[11px]'>
                  {t('workspace.admin.fieldRequiredSlots')}
                </Label>
                <div className='flex flex-wrap gap-1.5'>
                  {slotOptions.map((opt) => {
                    const active = requiredSlots.includes(opt.key)
                    return (
                      <button
                        key={opt.key}
                        type='button'
                        aria-pressed={active}
                        onClick={() => {
                          setRequiredSlots((prev) => {
                            const next = prev.includes(opt.key)
                              ? prev.filter((k) => k !== opt.key)
                              : [...prev, opt.key]
                            if (next.length > 0) setRequiresRef(true)
                            return next
                          })
                        }}
                        className={cn(
                          'rounded-full border px-2.5 py-1 text-[11px] transition-colors',
                          active
                            ? 'border-orange-500/75 bg-orange-500/15 text-orange-600 dark:text-orange-300'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {t(opt.labelKey)}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className='space-y-1'>
                <Label htmlFor='expert-form-ref-note' className='text-[11px]'>
                  {t('workspace.promptExpert.refNoteLabel')}
                </Label>
                <Input
                  id='expert-form-ref-note'
                  maxLength={300}
                  value={refNote}
                  onChange={(e) => setRefNote(e.target.value)}
                  placeholder={t('workspace.promptExpert.refNotePlaceholder')}
                  className='h-8 text-xs'
                />
              </div>

              <div className='flex items-center justify-between gap-3 pt-1'>
                <div>
                  <div className='font-medium'>
                    {t('workspace.admin.fieldRequiresRef')}
                  </div>
                  <p className='text-muted-foreground text-[11px]'>
                    {t('workspace.promptExpert.requiresRefHint')}
                  </p>
                </div>
                <Switch
                  checked={requiresRef}
                  onCheckedChange={(v) => setRequiresRef(Boolean(v))}
                />
              </div>

              {props.kind === 'video' ? (
                <div className='flex items-center justify-between gap-3 pt-1'>
                  <Label
                    htmlFor='expert-form-camera-rec'
                    className='cursor-pointer text-xs'
                  >
                    {t('workspace.admin.fieldSupportsCameraRec')}
                  </Label>
                  <Switch
                    id='expert-form-camera-rec'
                    checked={supportsCameraRec}
                    onCheckedChange={(v) => setSupportsCameraRec(Boolean(v))}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </PrototypeDialog>
  )
}
