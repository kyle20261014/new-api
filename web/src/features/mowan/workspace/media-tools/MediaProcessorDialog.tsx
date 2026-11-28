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
  Download,
  Film,
  FolderPlus,
  History,
  Image as ImageIcon,
  Info,
  LoaderCircle,
  Music,
  Play,
  Upload,
  Wand2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { HelpPopover, PrototypeDialog as Dialog } from '../components/shared'
import {
  deleteMediaJob,
  getMediaJobOutputUrl,
  listMediaJobs,
  saveMediaJobToAssets,
  submitMediaJob,
} from './api'
import {
  processImageWithCanvas,
  supportsClientCanvasFastPath,
  type ClientCanvasResult,
} from './clientCanvasOps'
import { MediaHistoryPanel } from './MediaHistoryPanel'
import { MediaParamControls } from './MediaParamControls'
import { getOperationsByCategory, MEDIA_OPERATION_MAP } from './operations'
import { useMediaToolsStore } from './store'
import type {
  MediaCategory,
  MediaInputRef,
  MediaJobRecord,
  MediaProbeMeta,
} from './types'

const CATEGORY_META: Array<{
  id: MediaCategory
  labelKey: string
  count: number
  Icon: typeof Info
}> = [
  {
    id: 'probe',
    labelKey: 'workspace.mediaTools.category.probe',
    count: 1,
    Icon: Info,
  },
  {
    id: 'image',
    labelKey: 'workspace.mediaTools.category.image',
    count: 6,
    Icon: ImageIcon,
  },
  {
    id: 'video',
    labelKey: 'workspace.mediaTools.category.video',
    count: 10,
    Icon: Film,
  },
  {
    id: 'audio',
    labelKey: 'workspace.mediaTools.category.audio',
    count: 1,
    Icon: Music,
  },
]

function buildPrefillRefs(
  prefill: ReturnType<typeof useMediaToolsStore.getState>['prefill']
): MediaInputRef[] {
  if (!prefill) return []
  const refs: MediaInputRef[] = []
  if (prefill.jobId) {
    refs.push({
      kind: 'job',
      id: prefill.jobId,
      file_name: prefill.fileName,
      mime_type: prefill.mimeType,
    })
  } else if (prefill.uploadId) {
    refs.push({
      kind: 'upload',
      id: prefill.uploadId,
      file_name: prefill.fileName,
      mime_type: prefill.mimeType,
    })
  } else if (prefill.assetId) {
    refs.push({
      kind:
        prefill.sourceOrigin === 'chat_attachment' ||
        prefill.sourceOrigin === 'chat_generated'
          ? prefill.sourceOrigin
          : 'asset',
      id: prefill.assetId,
      file_name: prefill.fileName,
      mime_type: prefill.mimeType,
    })
  } else if (prefill.studioTaskId) {
    const outputIdx =
      typeof prefill.outputIndex === 'number' && prefill.outputIndex >= 0
        ? Math.floor(prefill.outputIndex)
        : 0
    refs.push({
      kind: 'studio_task',
      id: `studio_task:${prefill.studioTaskId}:${outputIdx}`,
      file_name: prefill.fileName,
      mime_type: prefill.mimeType,
    })
  }
  if (prefill.secondaryRef) {
    refs.push(prefill.secondaryRef)
  }
  return refs
}

function getAcceptForInputMedia(inputMedia: string): string {
  if (inputMedia === 'image') {
    return 'image/png,image/jpeg,image/webp,image/gif'
  }
  if (inputMedia === 'video') {
    return 'video/*'
  }
  if (inputMedia === 'audio') {
    return 'audio/*'
  }
  return 'image/*,video/*,audio/*'
}

function ProbeTable(props: { probe: MediaProbeMeta; locale?: string }) {
  const { t } = useTranslation()
  const p = props.probe
  const rows: Array<[string, string]> = [
    [t('workspace.mediaTools.probe.format'), p.format_name || '-'],
    [
      t('workspace.mediaTools.probe.duration'),
      p.duration_sec != null
        ? `${formatNumber(p.duration_sec, props.locale)} s`
        : '-',
    ],
    [
      t('workspace.mediaTools.probe.resolution'),
      p.width && p.height ? `${p.width} × ${p.height}` : '-',
    ],
    [
      t('workspace.mediaTools.probe.fps'),
      p.fps ? `${formatNumber(p.fps, props.locale)} fps` : '-',
    ],
    [t('workspace.mediaTools.probe.videoCodec'), p.video_codec || '-'],
    [t('workspace.mediaTools.probe.audioCodec'), p.audio_codec || '-'],
    [
      t('workspace.mediaTools.probe.sampleRate'),
      p.sample_rate ? `${formatNumber(p.sample_rate, props.locale)} Hz` : '-',
    ],
    [
      t('workspace.mediaTools.probe.size'),
      p.size_bytes
        ? `${formatNumber(p.size_bytes / 1024, props.locale)} KB`
        : '-',
    ],
  ]

  return (
    <div
      data-testid='media-probe-table'
      className='border-border grid grid-cols-2 gap-1.5 rounded-lg border p-2.5 text-xs sm:grid-cols-4'
    >
      {rows.map(([label, val]) => (
        <div key={label} className='bg-muted/40 rounded-md px-2 py-1.5'>
          <div className='text-muted-foreground text-[10px]'>{label}</div>
          <div className='truncate font-medium'>{val}</div>
        </div>
      ))}
    </div>
  )
}

export function MediaProcessorDialog() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const open = useMediaToolsStore((s) => s.open)
  const activeTab = useMediaToolsStore((s) => s.activeTab)
  const activeCategory = useMediaToolsStore((s) => s.activeCategory)
  const selectedOperation = useMediaToolsStore((s) => s.selectedOperation)
  const params = useMediaToolsStore((s) => s.params)
  const prefill = useMediaToolsStore((s) => s.prefill)
  const closeProcessor = useMediaToolsStore((s) => s.closeProcessor)
  const setActiveTab = useMediaToolsStore((s) => s.setActiveTab)
  const setCategory = useMediaToolsStore((s) => s.setCategory)
  const setOperation = useMediaToolsStore((s) => s.setOperation)
  const setParams = useMediaToolsStore((s) => s.setParams)
  const resetPrefill = useMediaToolsStore((s) => s.resetPrefill)

  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const [secondaryFile, setSecondaryFile] = useState<File | null>(null)
  const [useCanvasFastPath, setUseCanvasFastPath] = useState(false)
  const [canvasPreview, setCanvasPreview] = useState<ClientCanvasResult | null>(
    null
  )
  const [activeOutputJob, setActiveOutputJob] = useState<MediaJobRecord | null>(
    null
  )

  const primaryInputRef = useRef<HTMLInputElement>(null)
  const secondaryInputRef = useRef<HTMLInputElement>(null)

  const currentSpec = MEDIA_OPERATION_MAP[selectedOperation]
  const categoryOps = useMemo(
    () => getOperationsByCategory(activeCategory),
    [activeCategory]
  )

  useEffect(() => {
    return () => {
      if (canvasPreview?.objectUrl) {
        URL.revokeObjectURL(canvasPreview.objectUrl)
      }
    }
  }, [canvasPreview])

  const historyQuery = useQuery({
    queryKey: ['workspace', 'media-jobs'],
    queryFn: ({ signal }) => listMediaJobs({ limit: 50 }, signal),
    enabled: open,
  })

  const runMutation = useMutation({
    mutationFn: async () => {
      const refs = buildPrefillRefs(prefill)
      const uploadFiles: File[] = [...selectedFiles]
      if (currentSpec.secondaryType && secondaryFile) {
        uploadFiles.push(secondaryFile)
      }

      // Optional client HTML5 Canvas fast path for simple image operations
      if (
        useCanvasFastPath &&
        supportsClientCanvasFastPath(selectedOperation) &&
        params.format !== 'gif' &&
        (selectedFiles[0] || prefill?.mediaUrl)
      ) {
        const src = selectedFiles[0] ?? (prefill?.mediaUrl as string)
        const baseName =
          selectedFiles[0]?.name ?? prefill?.fileName ?? 'image.png'
        const result = await processImageWithCanvas({
          source: src,
          baseFilename: baseName,
          operation: selectedOperation,
          opParams: params,
        })
        if (canvasPreview?.objectUrl) {
          URL.revokeObjectURL(canvasPreview.objectUrl)
        }
        setCanvasPreview(result)
        setActiveOutputJob(null)
        return null
      }

      if (uploadFiles.length === 0 && refs.length === 0) {
        throw new Error(t('workspace.mediaTools.errors.selectFileFirst'))
      }

      const job = await submitMediaJob({
        operation: selectedOperation,
        params,
        sourceOrigin: prefill?.sourceOrigin ?? 'upload',
        conversationId: prefill?.conversationId,
        files: uploadFiles,
        inputRefs: refs,
        sync: true,
      })
      setCanvasPreview(null)
      setActiveOutputJob(job)
      return job
    },
    onSuccess: (job) => {
      if (job) {
        void queryClient.invalidateQueries({
          queryKey: ['workspace', 'media-jobs'],
        })
        if (job.status === 'failed') {
          toast.error(
            job.error_message || t('workspace.mediaTools.toast.failed')
          )
        } else {
          toast.success(t('workspace.mediaTools.toast.completed'))
        }
      } else {
        toast.success(t('workspace.mediaTools.toast.canvasPreviewReady'))
      }
    },
    onError: (err) => handleServerError(err),
  })

  const saveAssetMutation = useMutation({
    mutationFn: (jobId: string) => saveMediaJobToAssets(jobId),
    onSuccess: (res) => {
      toast.success(t('workspace.mediaTools.toast.savedToAssets'))
      setActiveOutputJob((prev) =>
        prev && prev.id === res.job_id
          ? { ...prev, saved_asset_id: res.asset_id }
          : prev
      )
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'media-jobs'],
      })
    },
    onError: (err) => handleServerError(err),
  })

  const deleteMutation = useMutation({
    mutationFn: (jobId: string) => deleteMediaJob(jobId),
    onSuccess: (_res, jobId) => {
      toast.success(t('workspace.mediaTools.toast.deleted'))
      setActiveOutputJob((prev) => (prev?.id === jobId ? null : prev))
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'media-jobs'],
      })
    },
    onError: (err) => handleServerError(err),
  })

  const acceptPrimary = getAcceptForInputMedia(currentSpec.inputMedia)

  const canUseCanvas =
    supportsClientCanvasFastPath(selectedOperation) && params.format !== 'gif'

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) closeProcessor()
      }}
      title={t('workspace.mediaTools.title')}
      description={t('workspace.mediaTools.subtitle')}
      contentClassName='sm:max-w-4xl'
    >
      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          if (val === 'workbench' || val === 'history') {
            setActiveTab(val)
          }
        }}
        className='space-y-4'
      >
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <TabsList>
            <TabsTrigger value='workbench' className='gap-1.5 text-xs'>
              <Wand2 className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.mediaTools.tabs.workbench')}</span>
            </TabsTrigger>
            <TabsTrigger value='history' className='gap-1.5 text-xs'>
              <History className='size-3.5' aria-hidden='true' />
              <span>
                {t('workspace.mediaTools.tabs.history')} (
                {formatNumber(historyQuery.data?.length ?? 0, locale)})
              </span>
            </TabsTrigger>
          </TabsList>

          <Badge variant='outline' className='text-[11px]'>
            {t('workspace.mediaTools.opsCountBadge', { count: 18 })}
          </Badge>
        </div>

        <TabsContent value='workbench' className='space-y-4'>
          {/* Prefill source banner (Asset Library / Generation Result Card / In-Chat Binding) */}
          {prefill ? (
            <div
              data-testid='media-tools-prefill-banner'
              className='border-border bg-muted/40 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs'
            >
              <div className='flex min-w-0 items-center gap-2'>
                <Badge variant='secondary' className='text-[10px]'>
                  {t(`workspace.mediaTools.origin.${prefill.sourceOrigin}`)}
                </Badge>
                <span className='truncate font-medium'>
                  {prefill.fileName ||
                    prefill.mediaUrl ||
                    prefill.assetId ||
                    prefill.studioTaskId}
                </span>
              </div>
              <Button
                type='button'
                size='sm'
                variant='ghost'
                aria-label={t('workspace.mediaTools.actions.clearPrefill')}
                onClick={resetPrefill}
                className='h-6 px-1.5 text-xs'
              >
                <X className='size-3.5' aria-hidden='true' />
              </Button>
            </div>
          ) : null}

          {/* 4 Category Groups: Probe (1) / Image (6) / Video (10) / Audio (1) */}
          <div className='flex flex-wrap gap-1.5' role='tablist'>
            {CATEGORY_META.map((cat) => {
              const Icon = cat.Icon
              const isActive = activeCategory === cat.id
              return (
                <Button
                  key={cat.id}
                  type='button'
                  size='sm'
                  variant={isActive ? 'default' : 'outline'}
                  data-testid={`media-cat-${cat.id}`}
                  onClick={() => setCategory(cat.id)}
                  className='h-8 gap-1.5 rounded-full px-3 text-xs'
                >
                  <Icon className='size-3.5' aria-hidden='true' />
                  <span>{t(cat.labelKey)}</span>
                  <span className='opacity-75'>({cat.count})</span>
                </Button>
              )
            })}
          </div>

          {/* Operation Grid with Wave-1 HelpPopover `?` on EVERY operation */}
          <div
            data-testid='media-tools-op-grid'
            className='grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5'
          >
            {categoryOps.map((op) => {
              const selected = selectedOperation === op.id
              return (
                <div
                  key={op.id}
                  className={cn(
                    'border-border flex items-center justify-between gap-1 rounded-xl border px-2.5 py-2 text-xs transition-colors',
                    selected
                      ? 'border-sky-500 bg-sky-500/10 text-foreground font-semibold'
                      : 'bg-card hover:bg-accent/50'
                  )}
                >
                  <button
                    type='button'
                    data-testid={`media-op-${op.id}`}
                    aria-pressed={selected}
                    onClick={() => setOperation(op.id)}
                    className='min-w-0 flex-1 truncate text-left'
                  >
                    {t(op.labelKey)}
                  </button>
                  <HelpPopover
                    ariaLabel={t(op.helpTitleKey)}
                    title={t(op.helpTitleKey)}
                  >
                    <p>{t(op.helpDescKey)}</p>
                  </HelpPopover>
                </div>
              )
            })}
          </div>

          {/* Input Selection Section */}
          <div className='border-border bg-card space-y-3 rounded-xl border p-3.5'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <Label className='text-xs font-semibold'>
                {t('workspace.mediaTools.input.title')}
              </Label>
              <div className='flex items-center gap-2'>
                <input
                  ref={primaryInputRef}
                  type='file'
                  accept={acceptPrimary}
                  multiple={
                    currentSpec.maxInputs > 1 && !currentSpec.secondaryType
                  }
                  className='hidden'
                  onChange={(e) => {
                    const list = [...(e.target.files ?? [])]
                    if (list.length > 0) {
                      setSelectedFiles(list)
                    }
                  }}
                />
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  onClick={() => primaryInputRef.current?.click()}
                  className='h-7 gap-1.5 text-xs'
                >
                  <Upload className='size-3.5' aria-hidden='true' />
                  <span>
                    {currentSpec.id === 'join'
                      ? t('workspace.mediaTools.input.selectMultiVideos')
                      : t('workspace.mediaTools.input.selectPrimary')}
                  </span>
                </Button>

                {currentSpec.secondaryType ? (
                  <>
                    <input
                      ref={secondaryInputRef}
                      type='file'
                      accept='audio/*'
                      className='hidden'
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null
                        setSecondaryFile(file)
                      }}
                    />
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      onClick={() => secondaryInputRef.current?.click()}
                      className='h-7 gap-1.5 text-xs'
                    >
                      <Music className='size-3.5' aria-hidden='true' />
                      <span>
                        {t('workspace.mediaTools.input.selectSecondaryAudio')}
                      </span>
                    </Button>
                  </>
                ) : null}
              </div>
            </div>

            {selectedFiles.length > 0 ? (
              <div className='flex flex-wrap gap-1.5 text-[11px]'>
                {selectedFiles.map((f) => (
                  <Badge
                    key={`${f.name}-${f.size}-${f.lastModified}`}
                    variant='secondary'
                  >
                    {f.name} ({formatNumber(f.size / 1024, locale)} KB)
                  </Badge>
                ))}
              </div>
            ) : null}

            {secondaryFile ? (
              <div className='text-muted-foreground text-[11px]'>
                {t('workspace.mediaTools.input.secondaryTrackLabel')}:{' '}
                <span className='text-foreground font-medium'>
                  {secondaryFile.name}
                </span>
              </div>
            ) : null}

            {/* Parameters for selected operation */}
            <div className='border-border/60 border-t pt-3'>
              <MediaParamControls
                operation={selectedOperation}
                params={params}
                onChange={setParams}
              />
            </div>

            {/* Footer Run Row + Optional Client Canvas Fast Path Toggle */}
            <div className='border-border/60 flex flex-wrap items-center justify-between gap-3 border-t pt-3'>
              {canUseCanvas ? (
                <div className='flex items-center gap-2'>
                  <Switch
                    id='media-canvas-fast-path'
                    checked={useCanvasFastPath}
                    onCheckedChange={setUseCanvasFastPath}
                  />
                  <Label
                    htmlFor='media-canvas-fast-path'
                    className='text-muted-foreground text-xs font-normal'
                  >
                    {t('workspace.mediaTools.canvasFastPathLabel')}
                  </Label>
                </div>
              ) : (
                <span className='text-muted-foreground text-[11px]'>
                  {t('workspace.mediaTools.serverFfmpegHint')}
                </span>
              )}

              <Button
                type='button'
                size='sm'
                data-testid='media-tools-run-btn'
                disabled={runMutation.isPending}
                onClick={() => runMutation.mutate()}
                className='h-8 gap-1.5 rounded-full px-4 text-xs'
              >
                {runMutation.isPending ? (
                  <LoaderCircle
                    className='size-3.5 animate-spin'
                    aria-hidden='true'
                  />
                ) : (
                  <Play className='size-3.5' aria-hidden='true' />
                )}
                <span>{t('workspace.mediaTools.actions.run')}</span>
              </Button>
            </div>
          </div>

          {/* Live Output Preview / Player */}
          {canvasPreview ? (
            <div
              data-testid='media-tools-canvas-output'
              className='border-border bg-card space-y-2.5 rounded-xl border p-3.5'
            >
              <div className='flex items-center justify-between gap-2 text-xs'>
                <span className='font-semibold'>
                  {canvasPreview.filename} ({canvasPreview.width}×
                  {canvasPreview.height})
                </span>
                <a
                  href={canvasPreview.objectUrl}
                  download={canvasPreview.filename}
                  className='border-border hover:bg-accent inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs'
                >
                  <Download className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.mediaTools.actions.download')}</span>
                </a>
              </div>
              <img
                src={canvasPreview.objectUrl}
                alt={canvasPreview.filename}
                className='max-h-64 rounded-lg object-contain'
              />
            </div>
          ) : null}

          {activeOutputJob && activeOutputJob.status === 'succeeded' ? (
            <div
              data-testid='media-tools-server-output'
              className='border-border bg-card space-y-3 rounded-xl border p-3.5'
            >
              <div className='flex flex-wrap items-center justify-between gap-2 text-xs'>
                <div className='flex items-center gap-2'>
                  <span className='font-semibold'>
                    {activeOutputJob.output_filename}
                  </span>
                  <Badge variant='outline' className='text-[10px]'>
                    {activeOutputJob.output_mime}
                  </Badge>
                </div>
                <div className='flex items-center gap-2'>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    disabled={
                      Boolean(activeOutputJob.saved_asset_id) ||
                      saveAssetMutation.isPending
                    }
                    onClick={() => saveAssetMutation.mutate(activeOutputJob.id)}
                    className='h-7 gap-1 text-xs'
                  >
                    <FolderPlus className='size-3.5' aria-hidden='true' />
                    <span>
                      {activeOutputJob.saved_asset_id
                        ? t('workspace.mediaTools.actions.savedAsset')
                        : t('workspace.mediaTools.actions.saveAsset')}
                    </span>
                  </Button>
                  <a
                    href={
                      activeOutputJob.download_url ||
                      getMediaJobOutputUrl(activeOutputJob.id, true)
                    }
                    download={activeOutputJob.output_filename || undefined}
                    className='border-border hover:bg-accent inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs'
                  >
                    <Download className='size-3.5' aria-hidden='true' />
                    <span>{t('workspace.mediaTools.actions.download')}</span>
                  </a>
                </div>
              </div>

              {activeOutputJob.output_mime.startsWith('image/') ? (
                <img
                  src={
                    activeOutputJob.output_url ||
                    getMediaJobOutputUrl(activeOutputJob.id)
                  }
                  alt={activeOutputJob.output_filename}
                  className='max-h-64 rounded-lg object-contain'
                />
              ) : null}

              {activeOutputJob.output_mime.startsWith('video/') ? (
                <video
                  controls
                  src={
                    activeOutputJob.output_url ||
                    getMediaJobOutputUrl(activeOutputJob.id)
                  }
                  className='max-h-72 w-full rounded-lg bg-black'
                />
              ) : null}

              {activeOutputJob.output_mime.startsWith('audio/') ? (
                <audio
                  controls
                  src={
                    activeOutputJob.output_url ||
                    getMediaJobOutputUrl(activeOutputJob.id)
                  }
                  className='w-full'
                />
              ) : null}

              {activeOutputJob.output_meta?.probe ? (
                <ProbeTable
                  probe={activeOutputJob.output_meta.probe}
                  locale={locale}
                />
              ) : null}
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value='history'>
          <MediaHistoryPanel
            jobs={historyQuery.data ?? []}
            isLoading={historyQuery.isLoading}
            savingJobId={
              saveAssetMutation.isPending
                ? (saveAssetMutation.variables ?? null)
                : null
            }
            onSelectPreview={(job) => {
              setCanvasPreview(null)
              setActiveOutputJob(job)
              setActiveTab('workbench')
            }}
            onSaveAsset={(jobId) => saveAssetMutation.mutate(jobId)}
            onDeleteJob={(jobId) => deleteMutation.mutate(jobId)}
          />
        </TabsContent>
      </Tabs>
    </Dialog>
  )
}
