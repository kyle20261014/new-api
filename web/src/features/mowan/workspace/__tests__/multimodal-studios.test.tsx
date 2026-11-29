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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n, { resources } from '@/i18n/config'

import { useMediaToolsStore } from '../media-tools'
import {
  applyImageParamChange,
  AudioStudioStage,
  CAMERA_CATEGORY_TABS,
  CAMERA_PRESETS,
  CameraDialog,
  CloneVoiceDialog,
  DEFAULT_IMAGE_PARAMS,
  estimateTTSBillableChars,
  FALLBACK_PRESET_VOICES,
  getStudioTaskPollInterval,
  getStudioTaskPollIntervalForView,
  ImageStudioStage,
  LyricsGeneratorDialog,
  PromptExpertStudioDialog,
  resetStudioOptimisticTasksStore,
  resolveSmartDurationMaxSec,
  TaskPanel,
  toggleCameraSelection,
  useStudioOptimisticTasksStore,
  validateCustomAspectRatio,
  VIDEO_FLOW_MAP,
  VIDEO_FLOW_SPECS,
  VideoStudioStage,
  VoicePickerDialog,
  type AudioMusicGeneratePayload,
  type AudioTTSGeneratePayload,
  type ImageGeneratePayload,
  type PromptExpertItem,
  type StudioTaskItem,
  type VideoGeneratePayload,
} from '../studios'
import * as studiosApi from '../studios/api'
import type { UserPrefs, WorkspaceModelItem } from '../types'

const ALL_7_LOCALES = ['en', 'zh', 'zh-TW', 'fr', 'ja', 'ru', 'vi'] as const

const MOCK_PREFS: UserPrefs = {
  user_id: 1,
  theme_preset: 'dark',
  custom_bg_color: '',
  custom_bg_url: '',
  locale: 'zh',
  sidebar_collapsed: false,
  privacy_mode: false,
  low_balance_alert: false,
  pinned_models: [],
  mine_models: [],
  enter_to_send: true,
  routing_strategy: 'balanced',
  manual_channels: {},
  channel_exclusions: {},
  updated_at: 0,
}

function makeModel(
  modelName: string,
  category: WorkspaceModelItem['category']
): WorkspaceModelItem {
  return {
    model_name: modelName,
    display_name: modelName,
    category,
    vendor: 'TestVendor',
    icon_url: '',
    summary: `Summary for ${modelName}`,
    guide_markdown: '',
    is_new: false,
    sort_order: 1,
    success_rate: 99.5,
    samples_24h: 100,
    latency_ms: 420,
    response_samples_1h: 20,
    selectable_channel_count: 2,
    quote: {
      comparison: 'available',
      estimated_total: 0.04,
      currency: 'USD',
      prices: [],
    },
    attachment_limits: {
      max_count: 8,
      max_image_count: 8,
      max_doc_count: 4,
      max_single_mb: 20,
      max_total_mb: 100,
      supported_types: ['image/png', 'image/jpeg'],
    },
  }
}

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return function Wrapper(props: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        {props.children}
      </QueryClientProvider>
    )
  }
}

beforeEach(async () => {
  i18n.addResourceBundle(
    'en',
    'translation',
    resources.en.translation,
    true,
    true
  )
  i18n.addResourceBundle(
    'zhCN',
    'translation',
    resources.zhCN.translation,
    true,
    true
  )
  await i18n.changeLanguage('zhCN')
  useMediaToolsStore.setState({ open: false, prefill: null })
  resetStudioOptimisticTasksStore()
})

afterEach(() => {
  cleanup()
  resetStudioOptimisticTasksStore()
  vi.restoreAllMocks()
})

describe('Multimodal Studios (A12, A13, A14, A15) Contracts & 7-Locale Parity', () => {
  it('guarantees 7-locale i18n parity for all studio namespaces and all 23 Camera Plaza presets', () => {
    const requiredKeys = [
      'workspace.tasks.reEditBtn',
      'workspace.tasks.mediaProcessBtn',
      'workspace.imageStudio.customRatioExceeds3',
      'workspace.videoStudio.smartDurationNotice',
      'workspace.cameraPlaza.wholeClipDisclaimer',
      'workspace.promptExpert.missingRefGuard',
      'workspace.audioStudio.lyricsModalTitle',
      'workspace.voiceClone.promptWarningBody',
      'workspace.imageStudio.qualityLabel',
      'workspace.imageStudio.complexityLabel',
      'workspace.imageStudio.thinkingLabel',
      'workspace.imageStudio.mjStyleLabel',
      'workspace.audioStudio.versionLabel',
      'workspace.audioStudio.countLabel',
      'workspace.audioStudio.pitches.deep',
      'workspace.audioStudio.pitches.standard',
      'workspace.audioStudio.pitches.bright',
      'workspace.audioStudio.effects.echo',
      'workspace.audioStudio.effects.phone',
      'workspace.audioStudio.effects.robotic',
      'workspace.tasks.refModeAll',
      'workspace.tasks.webSearchAll',
      'workspace.tasks.bitrateAll',
      ...CAMERA_PRESETS.flatMap((p) => [p.labelKey, p.descKey]),
    ]
    const localeMap: Record<
      (typeof ALL_7_LOCALES)[number],
      Record<string, string>
    > = {
      en: resources.en.translation as Record<string, string>,
      zh: resources.zhCN.translation as Record<string, string>,
      'zh-TW': resources.zhTW.translation as Record<string, string>,
      fr: resources.fr.translation as Record<string, string>,
      ja: resources.ja.translation as Record<string, string>,
      ru: resources.ru.translation as Record<string, string>,
      vi: resources.vi.translation as Record<string, string>,
    }
    for (const locale of ALL_7_LOCALES) {
      const bundle = localeMap[locale]
      for (const key of requiredKeys) {
        expect(bundle[key], `Missing ${key} in ${locale}`).toBeTruthy()
      }
    }
  })

  it('A12: renders TaskPanel with dynamic filters, refund status, Before->After compare, Re-Edit backfill, and Media Processor launch', async () => {
    const nowSec = Math.floor(Date.now() / 1000)
    const tasks: StudioTaskItem[] = [
      {
        id: 'simg_01',
        user_id: 1,
        category: 'image',
        model_name: 'gpt-image-1',
        gateway_task_id: '',
        protocol: 'openai_images',
        status: 'succeeded',
        prompt: 'Neon cyberpunk street portrait',
        params: { aspect_ratio: '16:9', resolution: '2K', count: 1 },
        outputs: [
          {
            kind: 'image',
            url: 'https://cdn.example.com/after.png',
            title: 'after.png',
          },
        ],
        reference_assets: [
          {
            asset_id: 'ast_1',
            kind: 'image',
            url: 'https://cdn.example.com/before.png',
            slot: 'reference',
          },
        ],
        channel_id: 1,
        channel_name: 'Primary',
        pre_deducted_quota: 0,
        settled_quota: 500,
        refunded_quota: 0,
        refund_status: 'none',
        smart_duration: false,
        smart_duration_max_sec: 0,
        actual_duration_sec: 0,
        upstream_error: '',
        progress: 100,
        created_at: nowSec,
        updated_at: nowSec,
        finished_at: nowSec,
      },
      {
        id: 'simg_02',
        user_id: 1,
        category: 'image',
        model_name: 'gpt-image-1',
        gateway_task_id: 'gw_err',
        protocol: 'openai_images',
        status: 'failed',
        prompt: 'Failed prompt sample',
        params: { aspect_ratio: '1:1', resolution: '1K', count: 1 },
        outputs: [],
        reference_assets: [],
        channel_id: 1,
        channel_name: 'Primary',
        pre_deducted_quota: 800,
        settled_quota: 0,
        refunded_quota: 800,
        refund_status: 'refunded',
        smart_duration: false,
        smart_duration_max_sec: 0,
        actual_duration_sec: 0,
        upstream_error: 'Upstream safety filter rejected prompt',
        progress: 100,
        created_at: nowSec - 60,
        updated_at: nowSec - 60,
        finished_at: nowSec - 60,
      },
    ]

    vi.spyOn(studiosApi, 'listStudioTasks').mockResolvedValue({
      items: tasks,
      total: tasks.length,
    })

    const onReEdit = vi.fn()
    const onRegenerate = vi.fn()

    render(
      <TaskPanel
        category='image'
        activeModelName='gpt-image-1'
        onReEdit={onReEdit}
        onRegenerate={onRegenerate}
      />,
      { wrapper: createWrapper() }
    )

    await waitFor(() => {
      expect(screen.getByTestId('studio-task-card-simg_01')).toBeTruthy()
    })

    // Image category dynamic filters exist
    expect(screen.getByTestId('task-filter-image-ratio')).toBeTruthy()
    expect(screen.getByTestId('task-filter-image-res')).toBeTruthy()

    // Automatic Before -> After compare renders on image-to-image task
    expect(screen.getByTestId('task-before-after-simg_01')).toBeTruthy()

    // Failed task displays exact upstream_error and refunded status
    const refundBanner = screen.getByTestId('task-refund-banner-simg_02')
    expect(refundBanner.textContent).toContain(
      'Upstream safety filter rejected prompt'
    )
    expect(refundBanner.textContent).toContain('800')

    // Re-Edit invokes callback with lossless task payload
    fireEvent.click(screen.getByTestId('task-reedit-simg_01'))
    expect(onReEdit).toHaveBeenCalledWith(tasks[0])

    // Media Processing button opens Wave-2 MediaProcessor with sourceOrigin: 'generation'
    fireEvent.click(screen.getByTestId('task-media-process-simg_01-0'))
    const mediaState = useMediaToolsStore.getState()
    expect(mediaState.open).toBe(true)
    expect(mediaState.prefill?.sourceOrigin).toBe('generation')
    expect(mediaState.prefill?.mediaUrl).toBe(
      'https://cdn.example.com/after.png'
    )
  })

  it('A13: enforces Image Studio adaptive bidirectional cascade, transparent->PNG lock, GIF lock, <=3:1 custom ratio, and 3-column Prompt Expert missing-ref guard', async () => {
    // Pure cascade invariants
    const step1 = applyImageParamChange(DEFAULT_IMAGE_PARAMS, {
      ratio: 'adaptive',
    })
    expect(step1.resolution).toBe('adaptive')
    const step2 = applyImageParamChange(step1, { ratio: '16:9' })
    expect(step2.resolution).toBe('1K')
    const step3 = applyImageParamChange(step2, {
      outputFormat: 'WEBP',
      transparent: true,
    })
    expect(step3.outputFormat).toBe('PNG')
    const step4 = applyImageParamChange(step3, { mode: 'gif' })
    expect(step4.outputFormat).toBe('GIF')
    expect(step4.transparent).toBe(false)

    // Custom aspect ratio <= 3:1 validation
    expect(validateCustomAspectRatio(3, 1).ok).toBe(true)
    expect(validateCustomAspectRatio(4, 1).ok).toBe(false)
    expect(validateCustomAspectRatio(1, 4).ok).toBe(false)

    // UI Cascade test in ImageStudioStage
    vi.spyOn(studiosApi, 'listStudioTasks').mockResolvedValue({
      items: [],
      total: 0,
    })
    render(
      <ImageStudioStage
        activeModel={makeModel('gpt-image-1', 'image')}
        models={[
          makeModel('gpt-image-1', 'image'),
          makeModel('gpt-4o', 'chat'),
        ]}
        prefs={MOCK_PREFS}
        sessionEpoch={1}
        onOpenGuide={vi.fn()}
        onToggleEnterToSend={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )

    const ratioSelect = screen.getByTestId(
      'image-ratio-select'
    ) as HTMLSelectElement
    const resSelect = screen.getByTestId(
      'image-resolution-select'
    ) as HTMLSelectElement
    fireEvent.change(ratioSelect, { target: { value: 'adaptive' } })
    expect(resSelect.value).toBe('adaptive')
    fireEvent.change(ratioSelect, { target: { value: '16:9' } })
    expect(resSelect.value).toBe('1K')

    const transparentToggle = screen.getByTestId(
      'image-transparent-toggle'
    ) as HTMLInputElement
    const formatSelect = screen.getByTestId(
      'image-format-select'
    ) as HTMLSelectElement
    fireEvent.change(formatSelect, { target: { value: 'WEBP' } })
    fireEvent.click(transparentToggle)
    expect(formatSelect.value).toBe('PNG')
    expect(formatSelect.disabled).toBe(true)

    // 3-column Prompt Expert Studio Missing-Ref Guard + 1-click Apply
    const experts: PromptExpertItem[] = [
      {
        id: 'exp_free',
        kind: 'image',
        scope: 'official',
        user_id: 0,
        name: 'General Photographer',
        description: 'No reference required',
        category: 'general',
        system_prompt: 'sys',
        requires_ref: false,
        min_ref_images: 0,
        required_slots: [],
        supports_camera_rec: false,
        sort_order: 1,
        enabled: true,
        created_at: 0,
        updated_at: 0,
      },
      {
        id: 'exp_need_ref',
        kind: 'image',
        scope: 'official',
        user_id: 0,
        name: 'Character Consistency Master',
        description: 'Needs reference image',
        category: 'character',
        system_prompt: 'sys',
        requires_ref: true,
        min_ref_images: 2,
        required_slots: [],
        supports_camera_rec: false,
        sort_order: 2,
        enabled: true,
        created_at: 0,
        updated_at: 0,
      },
    ]
    vi.spyOn(studiosApi, 'listPromptExperts').mockResolvedValue(experts)
    vi.spyOn(studiosApi, 'listPromptExpertHistory').mockResolvedValue([])
    vi.spyOn(studiosApi, 'generateExpertPrompt').mockResolvedValue({
      id: 'hist_1',
      prompt: 'Masterpiece editorial shot with rim light',
      recommended_cameras: [],
      quota_cost: 50,
      model_name: 'gpt-4o',
      history_item: {
        id: 'hist_1',
        user_id: 1,
        kind: 'image',
        expert_id: 'exp_free',
        expert_name: 'General Photographer',
        model_name: 'gpt-4o',
        idea: 'cat',
        ref_count: 0,
        target_duration_sec: 0,
        recommend_camera: false,
        generated_prompt: 'Masterpiece editorial shot with rim light',
        recommended_cameras: [],
        quota_cost: 50,
        created_at: 1,
      },
    })

    const onApplyPrompt = vi.fn()
    render(
      <PromptExpertStudioDialog
        open
        onOpenChange={vi.fn()}
        kind='image'
        chatModels={[makeModel('gpt-4o', 'chat')]}
        initialIdea='cat'
        initialRefs={[]}
        onApplyPrompt={onApplyPrompt}
      />,
      { wrapper: createWrapper() }
    )

    await waitFor(() => {
      expect(screen.getByTestId('expert-card-exp_need_ref')).toBeTruthy()
    })
    expect(
      screen
        .getByTestId('expert-card-exp_need_ref')
        .getAttribute('data-blocked')
    ).toBe('true')
    expect(
      screen.getByTestId('expert-missing-ref-guard-exp_need_ref').textContent
    ).toContain('素材不够，先补齐再选')

    fireEvent.click(screen.getByTestId('expert-generate-btn'))
    await waitFor(() => {
      const out = screen.getByTestId(
        'expert-generated-output'
      ) as HTMLTextAreaElement
      expect(out.value).toContain('Masterpiece editorial shot')
    })
    fireEvent.click(screen.getByTestId('expert-apply-btn'))
    expect(onApplyPrompt).toHaveBeenCalledWith(
      'Masterpiece editorial shot with rim light',
      [],
      []
    )
  })

  it('A14: validates 12 VideoFlow modes, Smart Duration (-1), and 1:1 Camera Plaza (6 tabs, 23 local WebP presets, fixed mutex, max 3, whole-clip note)', async () => {
    expect(VIDEO_FLOW_SPECS).toHaveLength(12)
    expect(CAMERA_CATEGORY_TABS).toHaveLength(6)
    expect(CAMERA_PRESETS).toHaveLength(23)
    for (const preset of CAMERA_PRESETS) {
      expect(preset.staticSrc).toBe(
        `/images/mowan/workspace/yunjing/${preset.key}.webp`
      )
      expect(preset.animSrc).toBe(
        `/images/mowan/workspace/yunjing/${preset.key}-anim.webp`
      )
    }

    // Pure Camera selection rules: fixed mutex + max 3
    const s1 = toggleCameraSelection(['push_in', 'pan_left'], 'fixed')
    expect(s1.next).toEqual(['fixed'])
    expect(s1.reason).toBe('fixed_replaced_others')

    const s2 = toggleCameraSelection(['fixed'], 'drone')
    expect(s2.next).toEqual(['drone'])
    expect(s2.reason).toBe('other_replaced_fixed')

    const s3 = toggleCameraSelection(['push_in', 'pan_left', 'rise'], 'drone')
    expect(s3.next).toEqual(['push_in', 'pan_left', 'rise'])
    expect(s3.reason).toBe('max_limit_reached')

    // Render CameraDialog and verify animated WebP switch + whole-clip disclaimer
    const onConfirmCameras = vi.fn()
    render(
      <CameraDialog
        open
        onOpenChange={vi.fn()}
        selectedCameras={[]}
        onConfirm={onConfirmCameras}
      />,
      { wrapper: createWrapper() }
    )
    expect(
      screen.getByTestId('camera-plaza-whole-clip-note').textContent
    ).toContain('运镜默认作用于整段视频，分段运动请在文字里描述')
    const pushBtn = screen.getByTestId('camera-card-push_in')
    fireEvent.click(pushBtn)
    const imgEl = pushBtn.querySelector('img') as HTMLImageElement
    expect(imgEl.getAttribute('src')).toBe(
      '/images/mowan/workspace/yunjing/push_in-anim.webp'
    )
    fireEvent.click(screen.getByTestId('camera-plaza-confirm-btn'))
    expect(onConfirmCameras).toHaveBeenCalledWith(['push_in'])

    // VideoStudioStage renders all 12 flows + Smart Duration (-1) notice
    vi.spyOn(studiosApi, 'listStudioTasks').mockResolvedValue({
      items: [],
      total: 0,
    })
    render(
      <VideoStudioStage
        activeModel={makeModel('seedance-2.0', 'video')}
        models={[
          makeModel('seedance-2.0', 'video'),
          makeModel('gpt-4o', 'chat'),
        ]}
        prefs={MOCK_PREFS}
        sessionEpoch={1}
        onOpenGuide={vi.fn()}
        onToggleEnterToSend={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )

    for (const spec of VIDEO_FLOW_SPECS) {
      expect(screen.getByTestId(`video-flow-${spec.id}`)).toBeTruthy()
    }
    fireEvent.click(screen.getByTestId('video-flow-first-last'))
    expect(screen.getByTestId('video-slot-firstFrame')).toBeTruthy()
    expect(screen.getByTestId('video-slot-lastFrame')).toBeTruthy()

    const durSelect = screen.getByTestId(
      'video-duration-select'
    ) as HTMLSelectElement
    fireEvent.change(durSelect, { target: { value: '-1' } })
    expect(screen.getByTestId('video-smart-duration-notice')).toBeTruthy()
  })

  it('A15: validates Structured AI Lyrics modal, TTS 1-CJK=2-char counter, 7-category 40-voice picker, and CloneVoiceDialog mandatory prompt-audio risk warning', async () => {
    expect(FALLBACK_PRESET_VOICES.length).toBeGreaterThanOrEqual(38)
    expect(estimateTTSBillableChars('你好AB')).toBe(6)

    vi.spyOn(studiosApi, 'listStudioTasks').mockResolvedValue({
      items: [],
      total: 0,
    })
    vi.spyOn(studiosApi, 'listStudioVoices').mockResolvedValue({
      preset_voices: [...FALLBACK_PRESET_VOICES],
      cloned_voices: [],
      fees: {
        creation_usd: 0,
        activation_usd: 0.5,
        creation_quota: 0,
        activation_quota: 250000,
        expiry_days: 7,
      },
    })

    // AudioStudioStage TTS counter check
    render(
      <AudioStudioStage
        activeModel={makeModel('tts-1-hd', 'audio')}
        models={[makeModel('tts-1-hd', 'audio'), makeModel('gpt-4o', 'chat')]}
        prefs={MOCK_PREFS}
        sessionEpoch={1}
        onOpenGuide={vi.fn()}
        onToggleEnterToSend={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )

    fireEvent.change(screen.getByTestId('audio-tts-textarea'), {
      target: { value: '你好世界' },
    })
    expect(
      screen.getByTestId('tts-billable-char-counter').textContent
    ).toContain('8')

    // VoicePickerDialog displays 7 scenario tabs + My Cloned Voices tab
    render(
      <VoicePickerDialog
        open
        onOpenChange={vi.fn()}
        presetVoices={[...FALLBACK_PRESET_VOICES]}
        clonedVoices={[]}
        selectedVoiceId='voice-01'
        selectedClonedVoiceId=''
        onSelectPreset={vi.fn()}
        onSelectCloned={vi.fn()}
        onOpenCloneDialog={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )
    expect(screen.getByTestId('voice-tab-cloned')).toBeTruthy()
    expect(screen.getByTestId('voice-cat-general')).toBeTruthy()
    expect(screen.getByTestId('voice-cat-audiobook')).toBeTruthy()
    expect(screen.getByTestId('voice-item-voice-40')).toBeTruthy()

    // CloneVoiceDialog displays prominent mandatory risk warning and blocks submit without ack when prompt audio attached
    render(
      <CloneVoiceDialog
        open
        onOpenChange={vi.fn()}
        fees={{
          creation_usd: 0,
          activation_usd: 0.5,
          creation_quota: 0,
          activation_quota: 250000,
          expiry_days: 7,
        }}
        onCreated={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )
    expect(
      screen.getByTestId('clone-prompt-risk-warning').textContent
    ).toContain('重复播报')
    const submitBtn = screen.getByTestId(
      'clone-voice-submit-btn'
    ) as HTMLButtonElement
    expect(submitBtn.disabled).toBe(true)

    fireEvent.change(screen.getByLabelText(/音色名称/), {
      target: { value: 'Host Voice' },
    })
    fireEvent.change(screen.getByTestId('clone-source-file-input'), {
      target: {
        files: [
          new File([new Uint8Array(100)], 'source.wav', { type: 'audio/wav' }),
        ],
      },
    })
    expect(submitBtn.disabled).toBe(false)

    // Attaching optional prompt audio re-locks submit until risk ack checkbox is ticked!
    fireEvent.change(screen.getByTestId('clone-prompt-file-input'), {
      target: {
        files: [
          new File([new Uint8Array(64)], 'prompt.wav', { type: 'audio/wav' }),
        ],
      },
    })
    expect(submitBtn.disabled).toBe(true)
    fireEvent.click(screen.getByTestId('clone-prompt-warning-ack'))
    expect(submitBtn.disabled).toBe(false)

    // LyricsGeneratorDialog calls generateStructuredLyrics and backfills title & lyrics
    vi.spyOn(studiosApi, 'generateStructuredLyrics').mockResolvedValue({
      title: 'Starlight Echo',
      lyrics: '[Verse 1]\nUnder silver clouds',
      style: 'Dream Pop',
      model_name: 'gpt-4o',
      quota_cost: 60,
    })
    const onApplyLyrics = vi.fn()
    render(
      <LyricsGeneratorDialog
        open
        onOpenChange={vi.fn()}
        chatModels={[makeModel('gpt-4o', 'chat')]}
        initialTitle=''
        initialLyrics=''
        initialStyle=''
        onApply={onApplyLyrics}
      />,
      { wrapper: createWrapper() }
    )
    fireEvent.change(screen.getByLabelText(/描述/), {
      target: { value: 'Dreamy night sky' },
    })
    fireEvent.click(screen.getByTestId('lyrics-generate-submit-btn'))
    await waitFor(() => {
      expect(onApplyLyrics).toHaveBeenCalledWith({
        title: 'Starlight Echo',
        lyrics: '[Verse 1]\nUnder silver clouds',
        style: 'Dream Pop',
      })
    })
  })

  it('Iteration-2: verifies Image capsules (SVG/quality/complexity/thinking/MJ), Audio bitrates/version/count/SFX/pitches, cross-model Re-Edit preservation, direct Regenerate, and TaskPanel dynamic filters', async () => {
    const nowSec = Math.floor(Date.now() / 1000)

    // 1. Image Studio: SVG + quality + complexity + Midjourney capsules + direct Regenerate (no stale closure)
    const imgTargetTask: StudioTaskItem = {
      id: 'simg_regen',
      user_id: 1,
      category: 'image',
      model_name: 'midjourney-v7',
      gateway_task_id: 'mj_1',
      protocol: 'midjourney',
      status: 'succeeded',
      prompt: 'Exact historical MJ prompt',
      params: {
        mode: 'gif',
        output_format: 'GIF',
        count: 3,
        quality: 'hd',
        complexity: 'high',
        mj_style: 'raw',
        mj_quality: '2',
        mj_stylize: 250,
        mj_chaos: 15,
      },
      outputs: [],
      reference_assets: [],
      channel_id: 1,
      channel_name: 'MJ',
      pre_deducted_quota: 0,
      settled_quota: 0,
      refunded_quota: 0,
      refund_status: 'none',
      smart_duration: false,
      smart_duration_max_sec: 0,
      actual_duration_sec: 0,
      upstream_error: '',
      progress: 100,
      created_at: nowSec,
      updated_at: nowSec,
      finished_at: nowSec,
    }
    vi.spyOn(studiosApi, 'listStudioTasks').mockResolvedValue({
      items: [imgTargetTask],
      total: 1,
    })
    const imgGenSpy = vi
      .spyOn(studiosApi, 'generateStudioImage')
      .mockResolvedValue(imgTargetTask)

    render(
      <ImageStudioStage
        activeModel={makeModel('midjourney-v7', 'image')}
        models={[
          makeModel('midjourney-v7', 'image'),
          makeModel('gpt-4o', 'chat'),
        ]}
        prefs={MOCK_PREFS}
        sessionEpoch={1}
        onOpenGuide={vi.fn()}
        onToggleEnterToSend={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )

    const fmtOptions = [
      ...(screen.getByTestId('image-format-select') as HTMLSelectElement)
        .options,
    ].map((o) => o.value)
    expect(fmtOptions).toContain('SVG')
    expect(screen.getByTestId('image-quality-select')).toBeTruthy()
    expect(screen.getByTestId('image-complexity-select')).toBeTruthy()
    expect(screen.getByTestId('image-mj-style-select')).toBeTruthy()
    expect(screen.getByTestId('image-mj-quality-select')).toBeTruthy()
    expect(screen.getByTestId('image-mj-stylize-input')).toBeTruthy()
    expect(screen.getByTestId('image-mj-chaos-input')).toBeTruthy()

    // Type a DIFFERENT draft prompt, then click Regenerate on historical task -> must submit target task directly!
    fireEvent.change(screen.getByTestId('image-prompt-textarea'), {
      target: { value: 'Unsaved draft in editor' },
    })
    await waitFor(() => {
      expect(screen.getByTestId('task-regenerate-simg_regen')).toBeTruthy()
    })
    fireEvent.click(screen.getByTestId('task-regenerate-simg_regen'))
    await waitFor(() => {
      expect(imgGenSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          model_name: 'midjourney-v7',
          prompt: 'Exact historical MJ prompt',
          mode: 'gif',
          output_format: 'GIF',
          count: 3,
          mj_style: 'raw',
          mj_stylize: 250,
          mj_chaos: 15,
        })
      )
    })

    cleanup()

    // 2. Image Studio on thinking-capable model renders thinking selector
    vi.spyOn(studiosApi, 'listStudioTasks').mockResolvedValue({
      items: [],
      total: 0,
    })
    render(
      <ImageStudioStage
        activeModel={makeModel('gemini-2.5-flash-image', 'image')}
        models={[makeModel('gemini-2.5-flash-image', 'image')]}
        prefs={MOCK_PREFS}
        sessionEpoch={1}
        onOpenGuide={vi.fn()}
        onToggleEnterToSend={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )
    expect(screen.getByTestId('image-thinking-select')).toBeTruthy()
    cleanup()

    // 3. Video Studio direct Regenerate without stale closure
    const vidTargetTask: StudioTaskItem = {
      id: 'svid_regen',
      user_id: 1,
      category: 'video',
      model_name: 'seedance-2.0',
      gateway_task_id: 'gw_v1',
      protocol: 'task_plugin',
      status: 'succeeded',
      prompt: 'Historical aerial shot',
      params: {
        flow: 'text',
        duration: -1,
        smart_duration_max_sec: 30,
        aspect_ratio: '9:16',
        resolution: '1080p',
        count: 2,
      },
      outputs: [],
      reference_assets: [],
      channel_id: 1,
      channel_name: 'Doubao',
      pre_deducted_quota: 0,
      settled_quota: 0,
      refunded_quota: 0,
      refund_status: 'none',
      smart_duration: true,
      smart_duration_max_sec: 30,
      actual_duration_sec: 0,
      upstream_error: '',
      progress: 100,
      created_at: nowSec,
      updated_at: nowSec,
      finished_at: nowSec,
    }
    vi.spyOn(studiosApi, 'listStudioTasks').mockResolvedValue({
      items: [vidTargetTask],
      total: 1,
    })
    const vidGenSpy = vi
      .spyOn(studiosApi, 'generateStudioVideo')
      .mockResolvedValue(vidTargetTask)

    render(
      <VideoStudioStage
        activeModel={makeModel('seedance-2.0', 'video')}
        models={[makeModel('seedance-2.0', 'video')]}
        prefs={MOCK_PREFS}
        sessionEpoch={1}
        onOpenGuide={vi.fn()}
        onToggleEnterToSend={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )
    fireEvent.change(screen.getByTestId('video-prompt-textarea'), {
      target: { value: 'Draft video prompt' },
    })
    await waitFor(() => {
      expect(screen.getByTestId('task-regenerate-svid_regen')).toBeTruthy()
    })
    fireEvent.click(screen.getByTestId('task-regenerate-svid_regen'))
    await waitFor(() => {
      expect(vidGenSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          prompt: 'Historical aerial shot',
          duration: -1,
          aspect_ratio: '9:16',
          count: 2,
        })
      )
    })
    cleanup()

    // 4. Audio Studio: Hailuo bitrates (NO 320000), version & count, TTS pitches & SFX,
    //    AND cross-model Re-Edit preserving state across activeModel prop switch!
    const sunoTask: StudioTaskItem = {
      id: 'saud_suno',
      user_id: 1,
      category: 'audio',
      model_name: 'music-2.5-plus',
      gateway_task_id: 'gw_m1',
      protocol: 'hailuo_music',
      status: 'succeeded',
      prompt: 'Midnight Synth Pop',
      params: {
        mode: 'song',
        title: 'Neon Highway',
        lyrics: '[Verse 1]\nCity lights glowing',
        style: 'Synthwave 80s',
        version: 'music-2.5+',
        voice_gender: 'female',
        sample_rate: 48000,
        bitrate: 192000,
        count: 4,
      },
      outputs: [],
      reference_assets: [],
      channel_id: 1,
      channel_name: 'Hailuo',
      pre_deducted_quota: 0,
      settled_quota: 0,
      refunded_quota: 0,
      refund_status: 'none',
      smart_duration: false,
      smart_duration_max_sec: 0,
      actual_duration_sec: 0,
      upstream_error: '',
      progress: 100,
      created_at: nowSec,
      updated_at: nowSec,
      finished_at: nowSec,
    }
    vi.spyOn(studiosApi, 'listStudioTasks').mockResolvedValue({
      items: [sunoTask],
      total: 1,
    })
    vi.spyOn(studiosApi, 'listStudioVoices').mockResolvedValue({
      preset_voices: [...FALLBACK_PRESET_VOICES],
      cloned_voices: [],
      fees: {
        creation_usd: 0,
        activation_usd: 0.5,
        creation_quota: 0,
        activation_quota: 250000,
        expiry_days: 7,
      },
    })
    const musicGenSpy = vi
      .spyOn(studiosApi, 'generateStudioMusic')
      .mockResolvedValue(sunoTask)

    const ttsModel = makeModel('tts-1-hd', 'audio')
    const hailuoModel = makeModel('music-2.5-plus', 'audio')

    function AudioHarness() {
      const [active, setActive] = useState<WorkspaceModelItem>(ttsModel)
      return (
        <AudioStudioStage
          activeModel={active}
          models={[ttsModel, hailuoModel]}
          prefs={MOCK_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
          onSelectModel={(name) => {
            if (name === 'music-2.5-plus') setActive(hailuoModel)
          }}
        />
      )
    }

    render(<AudioHarness />, { wrapper: createWrapper() })

    // Verify TTS pitch & SFX options align strictly with spec A15 & audio.go
    const pitchOpts = [
      ...(screen.getByTestId('audio-tts-pitch-select') as HTMLSelectElement)
        .options,
    ].map((o) => o.value)
    expect(pitchOpts).toEqual(['deep', 'low', 'standard', 'high', 'bright'])
    const sfxOpts = [
      ...(screen.getByTestId('audio-tts-sfx-select') as HTMLSelectElement)
        .options,
    ].map((o) => o.value)
    expect(sfxOpts).toEqual(['none', 'echo', 'hall', 'phone', 'robotic'])

    // Click Re-Edit on cross-model music task while viewing tts-1-hd -> switches activeModel to music-2.5-plus
    // WITHOUT wiping restored form state!
    await waitFor(() => {
      expect(screen.getByTestId('task-reedit-saud_suno')).toBeTruthy()
    })
    fireEvent.click(screen.getByTestId('task-reedit-saud_suno'))

    await waitFor(() => {
      expect(
        (screen.getByTestId('audio-lyrics-textarea') as HTMLTextAreaElement)
          .value
      ).toBe('[Verse 1]\nCity lights glowing')
    })
    expect(
      (screen.getByTestId('audio-music-count-input') as HTMLInputElement).value
    ).toBe('4')
    expect(
      (screen.getByTestId('audio-music-gender-select') as HTMLSelectElement)
        .value
    ).toBe('female')
    const bitrateSelect = screen.getByTestId(
      'audio-music-bitrate-select'
    ) as HTMLSelectElement
    expect(bitrateSelect.value).toBe('192000')
    expect([...bitrateSelect.options].map((o) => o.value)).toEqual([
      '64000',
      '128000',
      '192000',
      '256000',
    ])

    // Direct Regenerate submits exact payload immediately
    await waitFor(() => {
      expect(screen.getByTestId('task-regenerate-saud_suno')).toBeTruthy()
    })
    fireEvent.click(screen.getByTestId('task-regenerate-saud_suno'))
    await waitFor(() => {
      expect(musicGenSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          model_name: 'music-2.5-plus',
          title: 'Neon Highway',
          version: 'music-2.5+',
          vocal_gender: 'female',
          bitrate: 192000,
          count: 4,
        })
      )
    })
    cleanup()

    // 5. TaskPanel dynamic filters: ref_mode & web_search (image) + bitrate (audio)
    const listSpy = vi
      .spyOn(studiosApi, 'listStudioTasks')
      .mockResolvedValue({ items: [], total: 0 })

    const { rerender } = render(
      <TaskPanel
        category='image'
        activeModelName='gpt-image-1'
        onReEdit={vi.fn()}
        onRegenerate={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )
    fireEvent.change(screen.getByTestId('task-filter-image-ref-mode'), {
      target: { value: 'reference' },
    })
    fireEvent.change(screen.getByTestId('task-filter-image-web-search'), {
      target: { value: 'on' },
    })
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({ ref_mode: 'reference', web_search: 'on' }),
        expect.anything()
      )
    })

    rerender(
      <TaskPanel
        category='audio'
        activeModelName='music-2.5-plus'
        onReEdit={vi.fn()}
        onRegenerate={vi.fn()}
      />
    )
    fireEvent.change(screen.getByTestId('task-filter-audio-bitrate'), {
      target: { value: '192000' },
    })
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({ bitrate: '192000' }),
        expect.anything()
      )
    })

    // 6. BILL-3 & polish invariants: per-model Smart Duration cap and MV required referenceImage
    expect(resolveSmartDurationMaxSec('doubao-seedance-1-5-pro-251215')).toBe(
      12
    )
    expect(resolveSmartDurationMaxSec('doubao-seedance-2-0-260128')).toBe(15)
    expect(resolveSmartDurationMaxSec('doubao-seedance-2-5-260628')).toBe(30)
    expect(
      VIDEO_FLOW_MAP.get('mv')?.slots.find((s) => s.slot === 'referenceImage')
        ?.required
    ).toBe(true)
    expect(
      VIDEO_FLOW_MAP.get('omni')?.slots.find((s) => s.slot === 'referenceImage')
        ?.required
    ).toBe(false)
  })

  it('0ms optimistic studio submit: clears draft like reference site, preserves DOM node identity on ack, allows concurrent submits, retries with same client_task_id, restores draft, and accelerates polling', async () => {
    const nowSec = Math.floor(Date.now() / 1000)

    // 1. Poll interval accelerates to 1500ms for fresh/local tasks, 3000ms for older gateway tasks, false when idle
    const makeTask = (overrides: Partial<StudioTaskItem>): StudioTaskItem => ({
      id: 'stk_1',
      user_id: 1,
      category: 'image',
      model_name: 'gpt-image-1',
      gateway_task_id: '',
      protocol: 'openai_images',
      status: 'queued',
      prompt: 'Test prompt',
      params: {},
      outputs: [],
      reference_assets: [],
      channel_id: 1,
      channel_name: 'Primary',
      pre_deducted_quota: 0,
      settled_quota: 0,
      refunded_quota: 0,
      refund_status: 'none',
      smart_duration: false,
      smart_duration_max_sec: 0,
      actual_duration_sec: 0,
      upstream_error: '',
      progress: 5,
      created_at: nowSec,
      updated_at: nowSec,
      finished_at: 0,
      ...overrides,
    })
    expect(getStudioTaskPollInterval([makeTask({ status: 'succeeded' })])).toBe(
      false
    )
    expect(
      getStudioTaskPollInterval([
        makeTask({ status: 'running', gateway_task_id: '' }),
      ])
    ).toBe(1500)
    expect(
      getStudioTaskPollInterval([
        makeTask({
          status: 'running',
          gateway_task_id: 'gw_old',
          created_at: nowSec - 90,
        }),
      ])
    ).toBe(3000)

    // Stale GET /tasks overwriting React Query cache with [] while task is in recentlyReconciled must keep polling at 1500ms!
    const staleQc = new QueryClient()
    useStudioOptimisticTasksStore.getState().reconcileSuccess(
      'opt_stale_check',
      makeTask({
        id: 'simg_recent_only',
        category: 'image',
        model_name: 'gpt-image-1',
        status: 'queued',
      }),
      staleQc
    )
    expect(
      getStudioTaskPollIntervalForView([], {
        category: 'image',
        scope: 'current',
        modelName: 'gpt-image-1',
      })
    ).toBe(1500)
    expect(
      getStudioTaskPollIntervalForView([], {
        category: 'video',
        scope: 'current',
        modelName: 'seedance-2.0',
      })
    ).toBe(false)
    resetStudioOptimisticTasksStore()

    // 2. Image Studio: 0ms optimistic card, instant draft clear, DOM identity preserved across ack, concurrent 2nd submit
    vi.spyOn(studiosApi, 'listStudioTasks').mockResolvedValue({
      items: [],
      total: 0,
    })
    let resolveFirstImage!: (task: StudioTaskItem) => void
    let resolveSecondImage!: (task: StudioTaskItem) => void
    const imgPayloads: ImageGeneratePayload[] = []
    const imgSpy = vi
      .spyOn(studiosApi, 'generateStudioImage')
      .mockImplementation((payload) => {
        imgPayloads.push(payload)
        return new Promise<StudioTaskItem>((resolve) => {
          if (imgPayloads.length === 1) resolveFirstImage = resolve
          else resolveSecondImage = resolve
        })
      })

    render(
      <ImageStudioStage
        activeModel={makeModel('gpt-image-1', 'image')}
        models={[makeModel('gpt-image-1', 'image')]}
        prefs={MOCK_PREFS}
        sessionEpoch={1}
        onOpenGuide={vi.fn()}
        onToggleEnterToSend={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )

    const imgTextarea = screen.getByTestId(
      'image-prompt-textarea'
    ) as HTMLTextAreaElement
    fireEvent.change(imgTextarea, { target: { value: 'Neon dragon skyline' } })
    fireEvent.click(screen.getByTestId('image-generate-submit-btn'))

    // At 0ms (while HTTP is still pending!): draft cleared + optimistic card immediately rendered!
    expect(imgTextarea.value).toBe('')
    expect(imgSpy).toHaveBeenCalledTimes(1)
    const firstClientTaskId = imgPayloads[0]?.client_task_id
    expect(firstClientTaskId).toBeTruthy()
    const optCardBefore = screen.getByTestId(
      `studio-task-card-opt_${firstClientTaskId}`
    )
    expect(optCardBefore.textContent).toContain('Neon dragon skyline')

    // User can immediately compose & submit a 2nd task while 1st HTTP ack is still pending!
    fireEvent.change(imgTextarea, { target: { value: 'Cyber forest dawn' } })
    const submitBtn = screen.getByTestId(
      'image-generate-submit-btn'
    ) as HTMLButtonElement
    expect(submitBtn.disabled).toBe(false)
    fireEvent.click(submitBtn)
    expect(imgSpy).toHaveBeenCalledTimes(2)
    expect(imgTextarea.value).toBe('')

    // Resolve 1st ack -> reconciles in-place keeping the EXACT SAME DOM article node!
    resolveFirstImage(
      makeTask({
        id: 'simg_real_1',
        prompt: 'Neon dragon skyline',
        status: 'queued',
        progress: 5,
      })
    )
    await waitFor(() => {
      expect(screen.getByTestId('studio-task-card-simg_real_1')).toBeTruthy()
    })
    const realCardAfter = screen.getByTestId('studio-task-card-simg_real_1')
    expect(realCardAfter).toBe(optCardBefore)

    resolveSecondImage(
      makeTask({
        id: 'simg_real_2',
        prompt: 'Cyber forest dawn',
        status: 'queued',
      })
    )
    await waitFor(() => {
      expect(screen.getByTestId('studio-task-card-simg_real_2')).toBeTruthy()
    })

    // 3. Failure -> Retry reuses EXACT SAME client_task_id; Restore brings prompt back into textarea!
    const retryPayloads: ImageGeneratePayload[] = []
    imgSpy.mockImplementation((payload) => {
      retryPayloads.push(payload)
      return Promise.reject(new Error('Quota exceeded'))
    })
    fireEvent.change(imgTextarea, { target: { value: 'Retryable masterpiece' } })
    fireEvent.click(screen.getByTestId('image-generate-submit-btn'))
    const retryCid = retryPayloads[0]?.client_task_id
    expect(retryCid).toBeTruthy()
    await waitFor(() => {
      expect(
        screen.getByTestId(`task-optimistic-retry-opt_${retryCid}`)
      ).toBeTruthy()
    })
    fireEvent.click(screen.getByTestId(`task-optimistic-retry-opt_${retryCid}`))
    await waitFor(() => {
      expect(retryPayloads).toHaveLength(2)
    })
    expect(retryPayloads[1]?.client_task_id).toBe(retryCid)

    await waitFor(() => {
      expect(
        screen.getByTestId(`task-optimistic-restore-opt_${retryCid}`)
      ).toBeTruthy()
    })
    fireEvent.click(
      screen.getByTestId(`task-optimistic-restore-opt_${retryCid}`)
    )
    expect(imgTextarea.value).toBe('Retryable masterpiece')
    expect(
      screen.queryByTestId(`studio-task-card-opt_${retryCid}`)
    ).toBeNull()
    cleanup()
    resetStudioOptimisticTasksStore()

    // 4. Video Studio: 0ms optimistic card + instant clear + in-place reconcile
    vi.spyOn(studiosApi, 'listStudioTasks').mockResolvedValue({
      items: [],
      total: 0,
    })
    let resolveVid!: (task: StudioTaskItem) => void
    const vidPayloads: VideoGeneratePayload[] = []
    vi.spyOn(studiosApi, 'generateStudioVideo').mockImplementation((p) => {
      vidPayloads.push(p)
      return new Promise<StudioTaskItem>((resolve) => {
        resolveVid = resolve
      })
    })
    render(
      <VideoStudioStage
        activeModel={makeModel('seedance-2.0', 'video')}
        models={[makeModel('seedance-2.0', 'video')]}
        prefs={MOCK_PREFS}
        sessionEpoch={1}
        onOpenGuide={vi.fn()}
        onToggleEnterToSend={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )
    const vidTextarea = screen.getByTestId(
      'video-prompt-textarea'
    ) as HTMLTextAreaElement
    fireEvent.change(vidTextarea, { target: { value: 'Ocean cliff flyover' } })
    fireEvent.click(screen.getByTestId('video-generate-submit-btn'))
    expect(vidTextarea.value).toBe('')
    const vidCid = vidPayloads[0]?.client_task_id
    expect(vidCid).toBeTruthy()
    const vidOptNode = screen.getByTestId(`studio-task-card-opt_${vidCid}`)
    expect(vidOptNode.textContent).toContain('Ocean cliff flyover')
    resolveVid(
      makeTask({
        id: 'svid_real_1',
        category: 'video',
        model_name: 'seedance-2.0',
        protocol: 'task_plugin',
        prompt: 'Ocean cliff flyover',
      })
    )
    await waitFor(() => {
      expect(screen.getByTestId('studio-task-card-svid_real_1')).toBe(
        vidOptNode
      )
    })
    cleanup()
    resetStudioOptimisticTasksStore()

    // 5. Audio Studio (Music + TTS): 0ms optimistic cards + instant clears + in-place reconciles
    vi.spyOn(studiosApi, 'listStudioTasks').mockResolvedValue({
      items: [],
      total: 0,
    })
    vi.spyOn(studiosApi, 'listStudioVoices').mockResolvedValue({
      preset_voices: [...FALLBACK_PRESET_VOICES],
      cloned_voices: [],
      fees: {
        creation_usd: 0,
        activation_usd: 0.5,
        creation_quota: 0,
        activation_quota: 250000,
        expiry_days: 7,
      },
    })
    let resolveTTS!: (task: StudioTaskItem) => void
    const ttsPayloads: AudioTTSGeneratePayload[] = []
    vi.spyOn(studiosApi, 'generateStudioTTS').mockImplementation((p) => {
      ttsPayloads.push(p)
      return new Promise<StudioTaskItem>((resolve) => {
        resolveTTS = resolve
      })
    })
    let resolveMusic!: (task: StudioTaskItem) => void
    const musicPayloads: AudioMusicGeneratePayload[] = []
    vi.spyOn(studiosApi, 'generateStudioMusic').mockImplementation((p) => {
      musicPayloads.push(p)
      return new Promise<StudioTaskItem>((resolve) => {
        resolveMusic = resolve
      })
    })

    const { unmount: unmountTts } = render(
      <AudioStudioStage
        activeModel={makeModel('tts-1-hd', 'audio')}
        models={[makeModel('tts-1-hd', 'audio')]}
        prefs={MOCK_PREFS}
        sessionEpoch={1}
        onOpenGuide={vi.fn()}
        onToggleEnterToSend={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )
    const ttsTextarea = screen.getByTestId(
      'audio-tts-textarea'
    ) as HTMLTextAreaElement
    fireEvent.change(ttsTextarea, { target: { value: 'Hello instant speech' } })
    fireEvent.click(screen.getByTestId('audio-tts-submit-btn'))
    expect(ttsTextarea.value).toBe('')
    const ttsCid = ttsPayloads[0]?.client_task_id
    expect(ttsCid).toBeTruthy()
    const ttsOptNode = screen.getByTestId(`studio-task-card-opt_${ttsCid}`)
    expect(ttsOptNode.textContent).toContain('Hello instant speech')
    resolveTTS(
      makeTask({
        id: 'saud_tts_1',
        category: 'audio',
        model_name: 'tts-1-hd',
        protocol: 'tts',
        prompt: 'Hello instant speech',
      })
    )
    await waitFor(() => {
      expect(screen.getByTestId('studio-task-card-saud_tts_1')).toBe(ttsOptNode)
    })
    unmountTts()

    // Switch to a Music model and verify 0ms optimistic music submit
    render(
      <AudioStudioStage
        activeModel={makeModel('suno-v4.5', 'audio')}
        models={[makeModel('suno-v4.5', 'audio')]}
        prefs={MOCK_PREFS}
        sessionEpoch={1}
        onOpenGuide={vi.fn()}
        onToggleEnterToSend={vi.fn()}
      />,
      { wrapper: createWrapper() }
    )
    const styleTextarea = screen.getByTestId(
      'audio-style-textarea'
    ) as HTMLTextAreaElement
    fireEvent.change(styleTextarea, { target: { value: 'Dreamy lo-fi beats' } })
    fireEvent.click(screen.getByTestId('audio-music-submit-btn'))
    expect(styleTextarea.value).toBe('')
    const musicCid = musicPayloads[0]?.client_task_id
    expect(musicCid).toBeTruthy()
    const musicOptNode = screen.getByTestId(`studio-task-card-opt_${musicCid}`)
    expect(musicOptNode.textContent).toContain('Dreamy lo-fi beats')
    resolveMusic(
      makeTask({
        id: 'saud_music_1',
        category: 'audio',
        model_name: 'suno-v4.5',
        protocol: 'suno',
        prompt: 'Dreamy lo-fi beats',
      })
    )
    await waitFor(() => {
      expect(screen.getByTestId('studio-task-card-saud_music_1')).toBe(
        musicOptNode
      )
    })
  })
})
