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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n, { resources } from '@/i18n/config'

import type { UserPrefs, WorkspaceModelItem } from '../types'
import * as studioApi from './api'
import { AudioStudioStage } from './AudioStudioStage'
import { CAMERA_PRESETS } from './camera-presets'
import { CameraDialog } from './CameraDialog'
import { CloneVoiceDialog } from './CloneVoiceDialog'
import { ImageStudioStage } from './ImageStudioStage'
import * as mediaProbe from './media-probe'
import { MediaTaskFeed } from './MediaTaskFeed'
import { PromptExpertStudioDialog } from './PromptExpertStudioDialog'
import { formatCatalogQuote } from './studio-quote'
import {
  resolveImageCapabilities,
  resolveVideoCapabilities,
  resolveVideoFlowSlots,
} from './studio-schemas'
import {
  clearPendingStudioTaskAction,
  consumePendingStudioTaskAction,
  enqueueStudioTaskAction,
} from './task-feed-utils'
import { TaskPanel } from './TaskPanel'
import type { StudioTaskItem } from './types'
import { VideoStudioStage } from './VideoStudioStage'
import { VoicePickerDialog } from './VoicePickerDialog'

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

const DEFAULT_PREFS: UserPrefs = {
  user_id: 1,
  theme_preset: 'dark',
  custom_bg_color: '',
  custom_bg_url: '',
  locale: 'en',
  sidebar_collapsed: false,
  privacy_mode: false,
  low_balance_alert: false,
  pinned_models: [],
  mine_models: [],
  enter_to_send: true,
  routing_strategy: 'balanced',
  manual_channels: {},
  channel_exclusions: {},
  updated_at: 1700000000,
}

function makeModel(
  overrides: Partial<WorkspaceModelItem> & {
    model_name: string
    category: WorkspaceModelItem['category']
  }
): WorkspaceModelItem {
  return {
    display_name: overrides.model_name,
    vendor: 'TestVendor',
    icon_url: '',
    summary: 'test',
    guide_markdown: '',
    is_new: false,
    sort_order: 1,
    success_rate: 99,
    samples_24h: 100,
    latency_ms: 500,
    response_samples_1h: 10,
    selectable_channel_count: 1,
    quote: {
      comparison: 'available',
      estimated_total: 0.08,
      currency: 'USD',
      prices: [],
    },
    attachment_limits: {
      max_count: 10,
      max_image_count: 10,
      max_doc_count: 5,
      max_single_mb: 20,
      max_total_mb: 100,
      supported_types: ['image/*', 'video/*', 'audio/*'],
    },
    ...overrides,
  }
}

function makeTask(
  overrides: Partial<StudioTaskItem> & {
    id: string
    category: StudioTaskItem['category']
    model_name: string
  }
): StudioTaskItem {
  return {
    user_id: 1,
    gateway_task_id: '',
    protocol: 'test',
    status: 'succeeded',
    prompt: 'test prompt',
    params: {},
    outputs: [],
    reference_assets: [],
    channel_id: 1,
    channel_name: 'default',
    pre_deducted_quota: 0,
    settled_quota: 0,
    refunded_quota: 0,
    refund_status: 'none',
    smart_duration: false,
    smart_duration_max_sec: 0,
    actual_duration_sec: 0,
    upstream_error: '',
    progress: 100,
    created_at: 1700000000,
    updated_at: 1700000000,
    finished_at: 1700000005,
    ...overrides,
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
  await i18n.changeLanguage('en')
  clearPendingStudioTaskAction()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  clearPendingStudioTaskAction()
})

describe('Studios Parity Fixes (W-10, W-11, W-13, W-37 ~ W-43, W-53)', () => {
  it('W-38: moves follow & handheld into basic (3 basic, 3 special) and renders CameraDialog with .yjgc-* and focus animation', () => {
    const basicKeys = CAMERA_PRESETS.filter((p) => p.category === 'basic').map(
      (p) => p.key
    )
    const specialKeys = CAMERA_PRESETS.filter(
      (p) => p.category === 'special'
    ).map((p) => p.key)

    expect(basicKeys).toEqual(['fixed', 'follow', 'handheld'])
    expect(specialKeys).toHaveLength(3)
    expect(specialKeys).not.toContain('follow')
    expect(specialKeys).not.toContain('handheld')

    render(
      <CameraDialog
        open
        onOpenChange={() => {}}
        selectedCameras={[]}
        onConfirm={() => {}}
      />
    )

    expect(screen.getByTestId('camera-plaza-overlay')).toHaveClass(
      'yjgc-overlay'
    )
    const followCard = screen.getByTestId('camera-card-follow')
    const img = followCard.querySelector('img') as HTMLImageElement
    expect(img.getAttribute('src')).toBe(
      '/images/mowan/workspace/yunjing/follow.webp'
    )

    fireEvent.focus(followCard)
    expect(img.getAttribute('src')).toBe(
      '/images/mowan/workspace/yunjing/follow-anim.webp'
    )

    fireEvent.blur(followCard)
    expect(img.getAttribute('src')).toBe(
      '/images/mowan/workspace/yunjing/follow.webp'
    )
  })

  it('W-13: MediaTaskFeed renders <div class="progress-fill" data-queued="true"> for queued tasks', async () => {
    const Wrapper = createWrapper()
    const seedreamModel = makeModel({
      model_name: 'seedream-5.0',
      display_name: 'Seedream 5.0',
      category: 'image',
    })
    const queuedTask = makeTask({
      id: 'tsk_q1',
      category: 'image',
      model_name: 'seedream-5.0',
      prompt: 'neon skyline',
      status: 'queued',
      progress: 0,
    })

    vi.spyOn(studioApi, 'listStudioTasks').mockResolvedValue({
      items: [queuedTask],
      total: 1,
    })

    const { container } = render(
      <Wrapper>
        <MediaTaskFeed
          category='image'
          model={seedreamModel}
          models={[seedreamModel]}
          onReEdit={() => {}}
          onRegenerate={() => {}}
        />
      </Wrapper>
    )

    await waitFor(() => {
      const fill = container.querySelector('.progress-fill')
      expect(fill).not.toBeNull()
      expect(fill?.tagName).toBe('DIV')
      expect(fill?.getAttribute('data-queued')).toBe('true')
    })
  })

  it('W-39 & W-11 & W-53: ImageStudioStage gates GIF/quality, uses caps.defaultResolution for custom ratio, and renders Image Edit + QR upload', () => {
    vi.spyOn(studioApi, 'listStudioTasks').mockResolvedValue({
      items: [],
      total: 0,
    })

    const seedreamModel = makeModel({
      model_name: 'seedream-5.0',
      display_name: 'Seedream 5.0',
      category: 'image',
      param_schema: {
        resolutions: ['2K', '4K'],
        default_resolution: '2K',
        supports_gif: false,
        supports_quality: false,
        supports_complexity: false,
      },
    })

    const caps = resolveImageCapabilities(seedreamModel)
    expect(caps.defaultResolution).toBe('2K')
    expect(caps.supportsGif).toBe(false)
    expect(caps.supportsQuality).toBe(false)
    expect(caps.supportsComplexity).toBe(false)

    const Wrapper = createWrapper()
    const { container } = render(
      <Wrapper>
        <ImageStudioStage
          activeModel={seedreamModel}
          models={[seedreamModel]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={() => {}}
          onToggleEnterToSend={() => {}}
          onSelectModel={() => {}}
        />
      </Wrapper>
    )

    expect(screen.getByTestId('image-edit-rail-btn')).toBeInTheDocument()
    expect(screen.getByTestId('image-qr-upload-btn')).toBeInTheDocument()
    expect(container.querySelector('.mobile-material-flow')).not.toBeNull()
    expect(screen.queryByTestId('image-quality-select')).toBeNull()
    expect(screen.queryByTestId('image-complexity-select')).toBeNull()

    expect(
      formatCatalogQuote(seedreamModel.quote, {
        multiplier: 2,
        locale: 'en-US',
      })
    ).toBe('0.16 USD')
  })

  it('W-40: VideoStudioStage enforces schema caps, exposes reference_link, relaxes referenceDoc, and mounts Remix action', async () => {
    const succeededVideo = makeTask({
      id: 'svid_1',
      category: 'video',
      model_name: 'sora-2',
      prompt: 'ocean waves',
      status: 'succeeded',
      params: { flow: 'text', duration: 8 },
      outputs: [
        {
          kind: 'video',
          url: 'https://cdn.example.com/v1.mp4',
          mime_type: 'video/mp4',
        },
      ],
      actual_duration_sec: 8,
    })
    vi.spyOn(studioApi, 'listStudioTasks').mockResolvedValue({
      items: [succeededVideo],
      total: 1,
    })
    const remixSpy = vi.spyOn(studioApi, 'remixStudioVideo').mockResolvedValue({
      ...succeededVideo,
      id: 'svid_remix_2',
      status: 'queued',
    })

    const videoModel = makeModel({
      model_name: 'sora-2',
      display_name: 'Sora 2',
      category: 'video',
      param_schema: {
        durations: [4, 8, 12],
        ratios: ['16:9', '9:16'],
        resolutions: ['720p', '1080p'],
        max_count: 2,
        supports_camera: false,
        supports_reference_link: true,
        supports_reference_doc: true,
      },
    })

    const vCaps = resolveVideoCapabilities(videoModel)
    expect(vCaps.durations).toEqual([4, 8, 12])
    expect(vCaps.maxCount).toBe(2)
    expect(vCaps.supportsCamera).toBe(false)
    expect(
      resolveVideoFlowSlots('reference', vCaps).some(
        (s) => s.slot === 'referenceDoc'
      )
    ).toBe(true)

    const Wrapper = createWrapper()
    render(
      <Wrapper>
        <VideoStudioStage
          activeModel={videoModel}
          models={[videoModel]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={() => {}}
          onToggleEnterToSend={() => {}}
          onSelectModel={() => {}}
        />
      </Wrapper>
    )

    expect(screen.queryByTestId('video-open-camera-plaza-btn')).toBeNull()
    expect(screen.getByTestId('video-qr-upload-btn')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('video-ref-link-toggle'))
    expect(screen.getByTestId('video-reference-link-input')).toBeInTheDocument()

    const remixBtn = await screen.findByTestId('task-remix-svid_1')
    fireEvent.click(remixBtn)

    const remixPrompt = await screen.findByTestId('video-remix-prompt-input')
    fireEvent.change(remixPrompt, { target: { value: 'golden sunset mood' } })
    fireEvent.click(screen.getByTestId('video-remix-submit-btn'))

    await waitFor(() => {
      expect(remixSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          model_name: 'sora-2',
          origin_video_id: 'svid_1',
          prompt: 'golden sunset mood',
        })
      )
    })
  })

  it('W-10 & W-42: AudioStudioStage renders composer rail + clone-voice trigger, VoicePickerDialog shows gender cards & counts, and CloneVoiceDialog validates duration', async () => {
    const presetVoice = {
      id: 'voice-01',
      name: 'Vivi 2.0',
      category: '通用场景',
      gender: 'female' as const,
      languages: '中文',
      style: '亲切自然',
      sample_url: '/api/mowan/workspace/studios/voices/sample/voice-01',
      preview_available: false,
      is_official: true,
    }
    const fees = {
      creation_usd: 0,
      activation_usd: 0.5,
      creation_quota: 0,
      activation_quota: 250000,
      expiry_days: 7,
    }

    vi.spyOn(studioApi, 'listStudioTasks').mockResolvedValue({
      items: [],
      total: 0,
    })
    vi.spyOn(studioApi, 'listStudioVoices').mockResolvedValue({
      preset_voices: [presetVoice],
      cloned_voices: [],
      fees,
    })

    const ttsModel = makeModel({
      model_name: 'doubao-tts-2.0',
      display_name: 'Doubao TTS 2.0',
      category: 'audio',
    })

    const Wrapper = createWrapper()
    const { container } = render(
      <Wrapper>
        <AudioStudioStage
          activeModel={ttsModel}
          models={[ttsModel]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={() => {}}
          onToggleEnterToSend={() => {}}
          onSelectModel={() => {}}
        />
      </Wrapper>
    )

    expect(container.querySelector('.composer-rail')).not.toBeNull()
    expect(container.querySelector('[data-tool="clone-voice"]')).not.toBeNull()
    expect(container.querySelector('.audio-media-tools-btn')).not.toBeNull()

    render(
      <Wrapper>
        <VoicePickerDialog
          open
          onOpenChange={() => {}}
          presetVoices={[presetVoice]}
          clonedVoices={[]}
          selectedVoiceId='voice-01'
          selectedClonedVoiceId=''
          onSelectPreset={() => {}}
          onSelectCloned={() => {}}
          onOpenCloneDialog={() => {}}
        />
      </Wrapper>
    )
    const voiceCard = await screen.findByTestId('voice-item-voice-01')
    expect(voiceCard).toHaveAttribute('data-gender', 'female')
    expect(screen.getByTestId('voice-cat-all')).toHaveTextContent('(1)')

    vi.spyOn(mediaProbe, 'probeMediaDuration').mockResolvedValue(4.2)
    render(
      <Wrapper>
        <CloneVoiceDialog
          open
          onOpenChange={() => {}}
          fees={fees}
          onCreated={() => {}}
        />
      </Wrapper>
    )
    const fileInput = screen.getByTestId(
      'clone-source-file-input'
    ) as HTMLInputElement
    const badFile = new File([new Uint8Array(64)], 'short.mp3', {
      type: 'audio/mpeg',
    })
    fireEvent.change(fileInput, { target: { files: [badFile] } })

    expect(
      await screen.findByTestId('clone-source-duration-error')
    ).toBeInTheDocument()
  })

  it('W-41: PromptExpertStudioDialog renders routing strategy switcher, 4s duration, required_slots guard, and edits custom experts', async () => {
    vi.spyOn(studioApi, 'listPromptExpertHistory').mockResolvedValue([])
    vi.spyOn(studioApi, 'listPromptExperts').mockResolvedValue([
      {
        id: 'exp_slot_1',
        kind: 'video',
        scope: 'official',
        user_id: 0,
        name: 'Storyboard Master',
        description: 'Needs first frame',
        category: 'video',
        system_prompt: 'Write storyboard',
        requires_ref: true,
        min_ref_images: 1,
        required_slots: ['first_frame', 'last_frame'],
        supports_camera_rec: true,
        sort_order: 1,
        enabled: true,
        created_at: 1700000000,
        updated_at: 1700000000,
      },
      {
        id: 'exp_user_1',
        kind: 'video',
        scope: 'user',
        user_id: 1,
        name: 'My Director',
        description: 'Custom style',
        category: 'video',
        system_prompt: 'Direct carefully',
        requires_ref: false,
        min_ref_images: 0,
        required_slots: [],
        supports_camera_rec: true,
        sort_order: 2,
        enabled: true,
        created_at: 1700000000,
        updated_at: 1700000000,
      },
    ])
    const updateSpy = vi
      .spyOn(studioApi, 'updatePromptExpert')
      .mockResolvedValue({
        id: 'exp_user_1',
        kind: 'video',
        scope: 'user',
        user_id: 1,
        name: 'My Director v2',
        description: 'Custom style',
        category: 'video',
        system_prompt: 'Direct carefully',
        requires_ref: false,
        min_ref_images: 0,
        required_slots: [],
        supports_camera_rec: true,
        sort_order: 2,
        enabled: true,
        created_at: 1700000000,
        updated_at: 1700000005,
      })

    const chatModel = makeModel({
      model_name: 'gpt-4o',
      display_name: 'GPT-4o',
      category: 'chat',
    })

    const Wrapper = createWrapper()
    render(
      <Wrapper>
        <PromptExpertStudioDialog
          open
          onOpenChange={() => {}}
          kind='video'
          chatModels={[chatModel]}
          initialIdea=''
          initialRefs={[]}
          onApplyPrompt={() => {}}
        />
      </Wrapper>
    )

    const slotExpertCard = await screen.findByTestId('expert-card-exp_slot_1')
    expect(slotExpertCard).toHaveAttribute('data-blocked', 'true')
    expect(slotExpertCard.querySelector('.zjkp-select-btn')).toBeDisabled()

    fireEvent.click(screen.getByTestId('expert-routing-trigger'))
    expect(screen.getByTestId('expert-routing-balanced')).toBeInTheDocument()

    const durSelect = screen.getByTestId('expert-video-duration-select')
    expect(durSelect.innerHTML).toContain('value="4"')

    fireEvent.click(screen.getByTestId('expert-tab-user'))
    fireEvent.click(await screen.findByTestId('expert-edit-exp_user_1'))
    const nameInput = screen.getByTestId('expert-editor-name-input')
    fireEvent.change(nameInput, { target: { value: 'My Director v2' } })
    fireEvent.click(screen.getByTestId('expert-editor-save-btn'))

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        'exp_user_1',
        expect.objectContaining({ name: 'My Director v2' })
      )
    })
  })

  it('W-43: TaskPanel uses <input type="date">, compact floating rows, and deterministic pending re-edit queue', async () => {
    const task = makeTask({
      id: 'tsk_v9',
      category: 'video',
      model_name: 'veo-3',
      prompt: 'cinematic rain',
      status: 'succeeded',
      params: { flow: 'text', duration: 8, aspect_ratio: '16:9' },
      outputs: [
        {
          kind: 'video',
          url: 'https://cdn.example.com/v9.mp4',
          mime_type: 'video/mp4',
        },
      ],
      reference_assets: [{ asset_id: 'a1' }, { asset_id: 'a2' }],
      actual_duration_sec: 8,
    })

    vi.spyOn(studioApi, 'listStudioTasks').mockResolvedValue({
      items: [task],
      total: 1,
    })

    enqueueStudioTaskAction({
      category: 'video',
      action: 'reedit',
      task,
      targetModelName: 'veo-3',
    })
    const consumed = consumePendingStudioTaskAction('video', 'veo-3')
    expect(consumed?.task.id).toBe('tsk_v9')
    expect(consumePendingStudioTaskAction('video', 'veo-3')).toBeNull()

    const Wrapper = createWrapper()
    render(
      <Wrapper>
        <TaskPanel
          open
          onOpenChange={() => {}}
          category='video'
          activeModelName='veo-3'
          models={[
            makeModel({
              model_name: 'veo-3',
              display_name: 'Veo 3',
              category: 'video',
            }),
          ]}
        />
      </Wrapper>
    )

    const dateInput = await screen.findByTestId('task-filter-date')
    expect(dateInput).toHaveAttribute('type', 'date')
    expect(screen.getByTestId('task-filter-video-ratio')).toBeInTheDocument()
    expect(screen.getByTestId('task-filter-video-res')).toBeInTheDocument()
    expect(
      screen.getByTestId('task-filter-video-web-search')
    ).toBeInTheDocument()

    const compactRow = await screen.findByTestId('task-compact-row-tsk_v9')
    expect(compactRow).toHaveClass('task-table-row')
    expect(compactRow).toHaveTextContent('Veo 3')
  })

  it('A2/A3: PromptExpertStudioDialog supports grouped categories, pinning, example preview, localized slot guards, pure-ref generation, multi-version follow-up refinement, embedded history drawer, and nested form AI optimize + undo', async () => {
    window.localStorage.removeItem('mowan.workspace.pinnedPromptExperts.video')
    vi.spyOn(studioApi, 'listPromptExpertHistory').mockResolvedValue([
      {
        id: 'hist_1',
        user_id: 1,
        kind: 'video',
        expert_id: 'exp_gen',
        expert_name: 'Cinematic Director',
        model_name: 'gpt-4o',
        idea: '',
        ref_count: 1,
        target_duration_sec: 8,
        recommend_camera: true,
        generated_prompt: 'Restored dramatic aerial shot over misty peaks.',
        recommended_cameras: ['pan_right'],
        quota_cost: 30,
        created_at: 1700000100,
      },
    ])
    vi.spyOn(studioApi, 'listPromptExperts').mockResolvedValue([
      {
        id: 'exp_gen',
        kind: 'video',
        scope: 'official',
        user_id: 0,
        name: 'Cinematic Director',
        description: 'Film grade storytelling',
        category: '通用',
        cover_url: '/images/mowan/workspace/experts/demo-cover.jpg',
        avatar_url: '/images/mowan/workspace/experts/demo-avatar.jpg',
        tags: ['电影感', '分镜'],
        ref_note: '可上传任意参考图以保持画风一致',
        system_prompt: 'Write film prompts',
        requires_ref: false,
        min_ref_images: 0,
        max_ref_images: 6,
        required_slots: [],
        supports_camera_rec: true,
        sort_order: 1,
        enabled: true,
        created_at: 1700000000,
        updated_at: 1700000000,
      },
      {
        id: 'exp_gen_2',
        kind: 'video',
        scope: 'official',
        user_id: 0,
        name: 'Wild Director',
        description: 'Surreal storytelling',
        category: '通用',
        cover_url: '/images/mowan/workspace/experts/demo-cover-2.jpg',
        avatar_url: '/images/mowan/workspace/experts/demo-avatar-2.jpg',
        tags: ['脑洞', '反转'],
        ref_note: '',
        system_prompt: 'Write wild prompts',
        requires_ref: false,
        min_ref_images: 0,
        max_ref_images: 6,
        required_slots: [],
        supports_camera_rec: true,
        sort_order: 2,
        enabled: true,
        created_at: 1700000000,
        updated_at: 1700000000,
      },
      {
        id: 'exp_task',
        kind: 'video',
        scope: 'official',
        user_id: 0,
        name: 'First-Last Transition',
        description: 'Requires first and last frames',
        category: '任务型',
        cover_url: '',
        avatar_url: '🎬',
        tags: ['首尾帧'],
        ref_note: '需上传首帧与尾帧各一张',
        system_prompt: 'Bridge frames',
        requires_ref: true,
        min_ref_images: 2,
        max_ref_images: 4,
        required_slots: ['firstFrame', 'lastFrame'],
        supports_camera_rec: true,
        sort_order: 2,
        enabled: true,
        created_at: 1700000000,
        updated_at: 1700000000,
      },
    ])
    const generateSpy = vi
      .spyOn(studioApi, 'generateExpertPrompt')
      .mockResolvedValueOnce({
        id: 'gen_1',
        prompt: 'Pure-ref cinematic prompt output',
        recommended_cameras: ['push_in'],
        quota_cost: 40,
        model_name: 'gpt-4o',
        history_item: {
          id: 'gen_1',
          user_id: 1,
          kind: 'video',
          expert_id: 'exp_gen',
          expert_name: 'Cinematic Director',
          model_name: 'gpt-4o',
          idea: '',
          ref_count: 1,
          target_duration_sec: 8,
          recommend_camera: true,
          generated_prompt: 'Pure-ref cinematic prompt output',
          recommended_cameras: ['push_in'],
          quota_cost: 40,
          created_at: 1700000200,
        },
      })
      .mockResolvedValueOnce({
        id: 'gen_2',
        prompt: 'Golden dusk cinematic prompt with a ginger cat',
        recommended_cameras: ['push_in'],
        quota_cost: 45,
        model_name: 'gpt-4o',
        history_item: {
          id: 'gen_2',
          user_id: 1,
          kind: 'video',
          expert_id: 'exp_gen',
          expert_name: 'Cinematic Director',
          model_name: 'gpt-4o',
          idea: '→ change lighting to golden dusk',
          ref_count: 1,
          target_duration_sec: 8,
          recommend_camera: true,
          generated_prompt: 'Golden dusk cinematic prompt with a ginger cat',
          recommended_cameras: ['push_in'],
          quota_cost: 45,
          created_at: 1700000300,
        },
      })
    const optimizeSpy = vi
      .spyOn(studioApi, 'optimizeExpertPrompt')
      .mockResolvedValue({
        original_prompt: 'Rough system prompt',
        optimized_prompt: 'Structured optimized system prompt',
        model_name: 'gpt-4o',
        quota_cost: 15,
      })

    const chatModel = makeModel({
      model_name: 'gpt-4o',
      display_name: 'GPT-4o',
      category: 'chat',
      attachment_limits: {
        max_count: 10,
        max_image_count: 8,
        max_doc_count: 5,
        max_single_mb: 10,
        max_total_mb: 20,
        supported_types: ['image/png'],
      },
    })

    const Wrapper = createWrapper()
    render(
      <Wrapper>
        <PromptExpertStudioDialog
          open
          onOpenChange={() => {}}
          kind='video'
          chatModels={[chatModel]}
          initialIdea=''
          initialRefs={[
            {
              asset_id: 'ref_1',
              url: 'https://cdn.example.com/a.png',
              kind: 'image',
              slot: 'referenceImage',
            },
          ]}
          availableDurations={[4, 6, 8, 12]}
          onApplyPrompt={() => {}}
        />
      </Wrapper>
    )

    // 1. Grouped visual cards with localized missing slot guard (never raw 'firstFrame'!)
    await screen.findByTestId('expert-card-exp_gen')
    expect(screen.getByTestId('expert-group-通用')).toBeInTheDocument()
    expect(screen.getByTestId('expert-group-任务型')).toBeInTheDocument()
    const missingGuard = screen.getByTestId('expert-missing-ref-guard-exp_task')
    expect(missingGuard.textContent).not.toContain('firstFrame')
    expect(missingGuard.textContent).not.toContain('lastFrame')
    expect(
      screen.getByTestId('expert-model-multimodal-badge')
    ).toBeInTheDocument()

    // 2. Pinning floats expert to the front of its own category group (no separate pinned section)
    //    and renders the clean circular pinned badge while preserving DOM stability & avatar/cover fallbacks
    const generalGroup = screen.getByTestId('expert-group-通用')
    const initialCards = generalGroup.querySelectorAll(
      '[data-testid^="expert-card-"]'
    )
    expect(initialCards[0].getAttribute('data-testid')).toBe(
      'expert-card-exp_gen'
    )
    expect(initialCards[1].getAttribute('data-testid')).toBe(
      'expert-card-exp_gen_2'
    )
    const expGen2CardBefore = screen.getByTestId('expert-card-exp_gen_2')

    fireEvent.click(screen.getByTestId('expert-pin-btn-exp_gen_2'))
    expect(screen.queryByTestId('expert-group-pinned')).not.toBeInTheDocument()
    expect(
      screen.getByTestId('expert-pinned-badge-exp_gen_2')
    ).toBeInTheDocument()
    const reorderedCards = generalGroup.querySelectorAll(
      '[data-testid^="expert-card-"]'
    )
    expect(reorderedCards[0].getAttribute('data-testid')).toBe(
      'expert-card-exp_gen_2'
    )
    expect(reorderedCards[0]).toBe(expGen2CardBefore)

    // Verify both cover and avatar gracefully fall back on image error without broken <img>
    const genCard = screen.getByTestId('expert-card-exp_gen')
    const genImgs = genCard.querySelectorAll('img')
    expect(genImgs.length).toBe(2)
    fireEvent.error(genImgs[0])
    fireEvent.error(genImgs[1])
    expect(genCard.querySelectorAll('img').length).toBe(0)
    expect(genCard.querySelector('.zjkp-avatar')?.textContent).toBe('C')

    fireEvent.change(screen.getByTestId('expert-search-input'), {
      target: { value: 'First-Last' },
    })
    expect(screen.queryByTestId('expert-card-exp_gen')).not.toBeInTheDocument()
    expect(screen.getByTestId('expert-card-exp_task')).toBeInTheDocument()
    fireEvent.change(screen.getByTestId('expert-search-input'), {
      target: { value: '' },
    })
    expect(screen.getByTestId('expert-card-exp_gen')).toBeInTheDocument()

    // 3. Example preview popover shows input/output and can populate idea
    fireEvent.click(screen.getByTestId('expert-example-btn-exp_gen'))
    expect(
      await screen.findByTestId('expert-example-popover-exp_gen')
    ).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('expert-example-try-exp_gen'))
    expect(
      (screen.getByTestId('expert-idea-input') as HTMLTextAreaElement).value
    ).not.toBe('')
    // Clear idea again to verify pure-ref generation works cleanly
    fireEvent.change(screen.getByTestId('expert-idea-input'), {
      target: { value: '' },
    })

    // 4. Cycle ref slot & pick model-provided 8s duration pill & pure-ref Ctrl+Enter generation
    const slotBtn = screen.getByTestId('expert-ref-slot-0')
    fireEvent.click(slotBtn)
    fireEvent.click(screen.getByTestId('expert-duration-pill-8'))
    const genBtn = screen.getByTestId('expert-generate-btn')
    expect(genBtn).not.toBeDisabled()
    const followUpInput = screen.getByTestId('expert-followup-input')
    expect(followUpInput).toBeDisabled()

    fireEvent.keyDown(screen.getByTestId('expert-idea-input'), {
      key: 'Enter',
      ctrlKey: true,
    })
    await waitFor(() => {
      expect(generateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          expert_id: 'exp_gen',
          idea: '',
          target_duration_sec: 8,
        })
      )
    })
    expect(
      await screen.findByTestId('expert-version-card-1')
    ).toBeInTheDocument()
    expect(screen.getByTestId('expert-generated-output')).toHaveValue(
      'Pure-ref cinematic prompt output'
    )

    // 5. Follow-up refinement bar sends previous_prompt + follow_up_instruction and stacks v2 on top
    expect(followUpInput).not.toBeDisabled()
    fireEvent.change(followUpInput, {
      target: { value: 'change lighting to golden dusk' },
    })
    fireEvent.click(screen.getByTestId('expert-followup-send-btn'))
    await waitFor(() => {
      expect(generateSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          expert_id: 'exp_gen',
          previous_prompt: 'Pure-ref cinematic prompt output',
          follow_up_instruction: 'change lighting to golden dusk',
        })
      )
    })
    expect(
      await screen.findByTestId('expert-version-card-2')
    ).toBeInTheDocument()
    expect(screen.getByTestId('expert-generated-output')).toHaveValue(
      'Golden dusk cinematic prompt with a ginger cat'
    )

    // 6. Open embedded history drawer and restore history prompt as v3
    fireEvent.click(screen.getByTestId('expert-history-drawer-btn'))
    await screen.findByTestId('expert-history-sheet')
    fireEvent.click(screen.getByTestId('expert-history-item-0'))
    expect(screen.getByTestId('expert-generated-output')).toHaveValue(
      'Restored dramatic aerial shot over misty peaks.'
    )

    // 7. Open nested form dialog -> 20,000 char counter + AI optimize + 1-click Undo
    fireEvent.click(screen.getByTestId('expert-new-custom-btn'))
    await screen.findByTestId('expert-custom-editor-form')
    expect(screen.getByTestId('expert-editor-char-count')).toHaveTextContent(
      '20,000'
    )
    const promptInput = screen.getByTestId('expert-editor-prompt-input')
    fireEvent.change(promptInput, { target: { value: 'Rough system prompt' } })
    fireEvent.click(screen.getByTestId('expert-optimize-btn'))
    await waitFor(() => {
      expect(optimizeSpy).toHaveBeenCalledTimes(1)
      expect(promptInput).toHaveValue('Structured optimized system prompt')
    })
    fireEvent.click(screen.getByTestId('expert-optimize-undo-btn'))
    expect(promptInput).toHaveValue('Rough system prompt')
  })
})
