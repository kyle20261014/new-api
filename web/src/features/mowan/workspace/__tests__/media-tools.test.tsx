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

import { MessageArtifactRenderer } from '../artifacts/ArtifactRenderer'
import {
  hasMediaToolsHandler,
  openMediaTools,
  registerMediaToolsHandler,
} from '../chat/extensions'
import {
  ChatMediaResultCard,
  closeMediaProcessor,
  getOperationsByCategory,
  MEDIA_OPERATIONS,
  MediaProcessorHost,
  openMediaProcessor,
  resolveBidirectionalChatMediaTargets,
  useMediaToolsStore,
  type ChatMediaExecutionResult,
  type ChatMediaTarget,
} from '../media-tools'
import * as mediaApi from '../media-tools/api'

const ALL_7_LOCALES = ['en', 'zh', 'zh-TW', 'fr', 'ja', 'ru', 'vi'] as const

function createQueryWrapper() {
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
  await i18n.changeLanguage('en')
  useMediaToolsStore.setState({
    open: false,
    activeTab: 'workbench',
    activeCategory: 'probe',
    selectedOperation: 'query',
    params: {},
    prefill: null,
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  closeMediaProcessor()
})

describe('Media Tools 18-Operation Catalog, Multi-Entry Prefill, Bidirectional Chat Binding & 7-Locale i18n (A10, A11)', () => {
  it('exposes all 18 operations grouped as Probe(1) + Image(6) + Video(10) + Audio(1) with complete 7-locale i18n parity', () => {
    expect(MEDIA_OPERATIONS).toHaveLength(18)
    expect(getOperationsByCategory('probe')).toHaveLength(1)
    expect(getOperationsByCategory('image')).toHaveLength(6)
    expect(getOperationsByCategory('video')).toHaveLength(10)
    expect(getOperationsByCategory('audio')).toHaveLength(1)

    const ids = MEDIA_OPERATIONS.map((o) => o.id)
    expect(ids).toEqual([
      'query',
      'convert',
      'compress',
      'resize',
      'crop',
      'rotate',
      'flip',
      'trim',
      'gif',
      'extract',
      'mute',
      'dub',
      'bgm',
      'speed',
      'join',
      'screenshot',
      'reverse',
      'volume',
    ])

    // Every operation label, helpTitle, and helpDesc MUST exist across all 7 locales!
    const requiredKeys: string[] = [
      'workspace.mediaTools.title',
      'workspace.mediaTools.toolbarBtn',
      'workspace.mediaTools.origin.chat_attachment',
      'workspace.mediaTools.origin.chat_generated',
      'workspace.mediaTools.origin.generation',
      'workspace.mediaTools.origin.asset',
      'workspace.mediaTools.actions.saveAsset',
      'workspace.docproc.engineSidecar',
      'workspace.docproc.engineGoFallback',
    ]
    for (const op of MEDIA_OPERATIONS) {
      requiredKeys.push(op.labelKey, op.helpTitleKey, op.helpDescKey)
    }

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

    for (const loc of ALL_7_LOCALES) {
      const dict = localeMap[loc]
      for (const key of requiredKeys) {
        expect(
          dict[key],
          `Missing key "${key}" in locale "${loc}"`
        ).toBeTruthy()
      }
    }
  })

  it('supports multi-entry prefill from generation result cards and asset library cards with automatic category switching and HelpPopover', async () => {
    vi.spyOn(mediaApi, 'listMediaJobs').mockResolvedValue([])
    const submitSpy = vi.spyOn(mediaApi, 'submitMediaJob').mockResolvedValue({
      id: 'mjob_vid_1',
      user_id: 10,
      conversation_id: '',
      source_origin: 'generation',
      operation: 'trim',
      status: 'succeeded',
      output_mime: 'video/mp4',
      output_filename: 'mjob_vid_1_trim.mp4',
      output_size_bytes: 204800,
      output_url: '/api/mowan/workspace/media/jobs/mjob_vid_1/output',
      download_url:
        '/api/mowan/workspace/media/jobs/mjob_vid_1/output?download=1',
      created_at: 1700000000,
      updated_at: 1700000001,
    })
    const saveSpy = vi
      .spyOn(mediaApi, 'saveMediaJobToAssets')
      .mockResolvedValue({
        job_id: 'mjob_vid_1',
        asset_id: 'asset_saved_1',
        asset_url: '/api/mowan/workspace/media/jobs/mjob_vid_1/output',
      })

    const Wrapper = createQueryWrapper()
    render(
      <Wrapper>
        <MediaProcessorHost />
      </Wrapper>
    )

    // Entry 2a: Generation Result Card opens processor pre-filled with a generated video
    openMediaProcessor({
      sourceOrigin: 'generation',
      mediaType: 'video',
      mediaUrl: '/api/tasks/t1/video',
      fileName: 'generated_scene.mp4',
      assetId: 'gen_video_01',
    })

    const prefillBanner = await screen.findByTestId(
      'media-tools-prefill-banner'
    )
    expect(prefillBanner).toHaveTextContent('generated_scene.mp4')
    expect(screen.getByTestId('media-op-trim')).toHaveAttribute(
      'aria-pressed',
      'true'
    )

    // Open Wave-1 HelpPopover on `reverse` op inside Video tab
    const reverseHelpBtn = screen.getByRole('button', {
      name: 'Reverse Video',
    })
    fireEvent.click(reverseHelpBtn)
    expect(await screen.findByText(/120 seconds/i)).toBeInTheDocument()

    // Execute job and save output to Asset Library
    fireEvent.click(screen.getByTestId('media-tools-run-btn'))
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'trim',
          sourceOrigin: 'generation',
          inputRefs: [
            expect.objectContaining({ kind: 'asset', id: 'gen_video_01' }),
          ],
        })
      )
    })

    const outputBox = await screen.findByTestId('media-tools-server-output')
    expect(outputBox).toHaveTextContent('mjob_vid_1_trim.mp4')

    fireEvent.click(
      screen.getByRole('button', { name: 'Save to Asset Library' })
    )
    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledWith('mjob_vid_1')
    })

    // Entry 2b: Asset Library Card opens processor pre-filled with an image -> auto switches to image category
    openMediaProcessor({
      sourceOrigin: 'asset',
      mediaType: 'image',
      fileName: 'hero_banner.png',
      assetId: 'asset_img_99',
    })
    await waitFor(() => {
      expect(screen.getByTestId('media-op-compress')).toHaveAttribute(
        'aria-pressed',
        'true'
      )
    })
  })

  it('resolves bidirectional chat targets across BOTH chat_attachment and chat_generated and renders interactive ChatMediaResultCard', async () => {
    const conversationTargets: ChatMediaTarget[] = [
      {
        id: 'att_img_1',
        source_origin: 'chat_attachment',
        media_type: 'image',
        file_name: 'user_upload.png',
        created_at: 100,
      },
      {
        id: 'gen_vid_1',
        source_origin: 'chat_generated',
        media_type: 'video',
        file_name: 'ai_movie.mp4',
        created_at: 200,
      },
      {
        id: 'att_aud_1',
        source_origin: 'chat_attachment',
        media_type: 'audio',
        file_name: 'voiceover.mp3',
        created_at: 150,
      },
    ]

    // 1. User-uploaded attachment target binding
    const attBound = resolveBidirectionalChatMediaTargets(
      'resize',
      conversationTargets,
      { preferred_origin: 'chat_attachment' }
    )
    expect(attBound.error).toBeUndefined()
    expect(attBound.targets).toHaveLength(1)
    expect(attBound.targets[0].id).toBe('att_img_1')
    expect(attBound.targets[0].source_origin).toBe('chat_attachment')

    // 2. AI-generated video target binding
    const genBound = resolveBidirectionalChatMediaTargets(
      'gif',
      conversationTargets,
      { preferred_origin: 'chat_generated' }
    )
    expect(genBound.error).toBeUndefined()
    expect(genBound.targets).toHaveLength(1)
    expect(genBound.targets[0].id).toBe('gen_vid_1')
    expect(genBound.targets[0].source_origin).toBe('chat_generated')

    // 3. Cross-origin dual-input binding: AI-generated video + user-uploaded audio for `bgm`!
    const bgmBound = resolveBidirectionalChatMediaTargets(
      'bgm',
      conversationTargets
    )
    expect(bgmBound.error).toBeUndefined()
    expect(bgmBound.targets.map((t) => t.id)).toEqual([
      'gen_vid_1',
      'att_aud_1',
    ])

    // 4. Inline ChatMediaResultCard rendering, Save to Assets, and Continue Editing handoff
    const saveSpy = vi
      .spyOn(mediaApi, 'saveMediaJobToAssets')
      .mockResolvedValue({
        job_id: 'mjob_chat_2',
        asset_id: 'asset_chat_2',
        asset_url: '/api/mowan/workspace/media/jobs/mjob_chat_2/output',
      })
    vi.spyOn(mediaApi, 'listMediaJobs').mockResolvedValue([])

    const chatResult: ChatMediaExecutionResult = {
      conversation_id: 'conv_99',
      source_origin: 'chat_generated',
      bound_targets: [conversationTargets[1]],
      output_url: '/api/mowan/workspace/media/jobs/mjob_chat_2/output',
      download_url:
        '/api/mowan/workspace/media/jobs/mjob_chat_2/output?download=1',
      output_mime: 'video/mp4',
      job: {
        id: 'mjob_chat_2',
        user_id: 10,
        conversation_id: 'conv_99',
        source_origin: 'chat_generated',
        operation: 'speed',
        status: 'succeeded',
        output_mime: 'video/mp4',
        output_filename: 'ai_movie_speed.mp4',
        output_size_bytes: 512000,
        created_at: 1700000100,
        updated_at: 1700000102,
      },
    }

    const Wrapper = createQueryWrapper()
    const onSaved = vi.fn()
    render(
      <Wrapper>
        <ChatMediaResultCard result={chatResult} onSavedToAssets={onSaved} />
        <MediaProcessorHost />
      </Wrapper>
    )

    const card = screen.getByTestId('chat-media-result-card')
    expect(card).toHaveAttribute('data-source-origin', 'chat_generated')
    expect(screen.getByTestId('chat-media-source-badge')).toHaveTextContent(
      'AI Generated in Chat'
    )

    fireEvent.click(
      screen.getByRole('button', { name: 'Save to Asset Library' })
    )
    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledWith('mjob_chat_2')
      expect(onSaved).toHaveBeenCalledWith(
        'asset_chat_2',
        '/api/mowan/workspace/media/jobs/mjob_chat_2/output'
      )
    })

    // Clicking "Continue Editing" opens MediaProcessorDialog pre-filled with the processed job!
    fireEvent.click(screen.getByRole('button', { name: 'Continue Editing' }))
    expect(
      await screen.findByTestId('media-tools-prefill-banner')
    ).toHaveTextContent('ai_movie_speed.mp4')
  })

  it('wires registerMediaToolsHandler in MediaProcessorHost so openMediaTools opens useMediaToolsStore cleanly across chat attachments, AI-generated media, and assets', async () => {
    vi.spyOn(mediaApi, 'listMediaJobs').mockResolvedValue([])
    // Reset handler first to verify MediaProcessorHost mounts & re-registers cleanly.
    registerMediaToolsHandler(null)
    expect(hasMediaToolsHandler()).toBe(false)

    const Wrapper = createQueryWrapper()
    render(
      <Wrapper>
        <MediaProcessorHost />
      </Wrapper>
    )

    expect(hasMediaToolsHandler()).toBe(true)

    // 1. Chat attachment image -> opens compress in image category with chat_attachment origin
    const handledChatAtt = openMediaTools({
      assetId: 'ast_chat_img_1',
      kind: 'image',
      url: '/api/mowan/workspace/assets/ast_chat_img_1/content',
      name: 'chat-photo.png',
      conversationId: 'conv_01',
      messageId: 'msg_user_1',
      sourceOrigin: 'chat_attachment',
    })
    expect(handledChatAtt).toBe(true)
    await waitFor(() => {
      const st = useMediaToolsStore.getState()
      expect(st.open).toBe(true)
      expect(st.activeCategory).toBe('image')
      expect(st.prefill?.sourceOrigin).toBe('chat_attachment')
      expect(st.prefill?.assetId).toBe('ast_chat_img_1')
      expect(st.prefill?.fileName).toBe('chat-photo.png')
    })

    // 2. AI-generated chat video -> opens trim in video category with chat_generated origin
    const handledChatGen = openMediaTools({
      assetId: 'ast_chat_vid_2',
      kind: 'video',
      url: '/api/mowan/workspace/assets/ast_chat_vid_2/content',
      name: 'ai-clip.mp4',
      conversationId: 'conv_01',
      messageId: 'msg_asst_2',
      sourceOrigin: 'chat_generated',
    })
    expect(handledChatGen).toBe(true)
    await waitFor(() => {
      const st = useMediaToolsStore.getState()
      expect(st.open).toBe(true)
      expect(st.activeCategory).toBe('video')
      expect(st.selectedOperation).toBe('trim')
      expect(st.prefill?.sourceOrigin).toBe('chat_generated')
      expect(st.prefill?.assetId).toBe('ast_chat_vid_2')
    })

    // 3. Asset Library audio item -> defaults to asset origin & volume operation
    const handledAsset = openMediaTools({
      assetId: 'ast_lib_aud_3',
      kind: 'audio',
      url: '/api/mowan/workspace/assets/ast_lib_aud_3/content',
      name: 'podcast.mp3',
    })
    expect(handledAsset).toBe(true)
    await waitFor(() => {
      const st = useMediaToolsStore.getState()
      expect(st.open).toBe(true)
      expect(st.activeCategory).toBe('audio')
      expect(st.selectedOperation).toBe('volume')
      expect(st.prefill?.sourceOrigin).toBe('asset')
      expect(st.prefill?.assetId).toBe('ast_lib_aud_3')
    })
  })

  it('Seam 2 (A11 <-> A12/A16): resolves studio_task:<id>:<idx> prefill without assetId from TaskPanel & ArtifactRenderer without selectFileFirst error', async () => {
    vi.spyOn(mediaApi, 'listMediaJobs').mockResolvedValue([])
    const submitSpy = vi.spyOn(mediaApi, 'submitMediaJob').mockResolvedValue({
      id: 'mjob_studio_vid_1',
      user_id: 10,
      conversation_id: 'conv_chat_vid',
      source_origin: 'generation',
      operation: 'trim',
      status: 'succeeded',
      output_mime: 'video/mp4',
      output_filename: 'trimmed.mp4',
      output_size_bytes: 102400,
      output_url: '/api/mowan/workspace/media/jobs/mjob_studio_vid_1/output',
      download_url:
        '/api/mowan/workspace/media/jobs/mjob_studio_vid_1/output?download=1',
      created_at: 1700000000,
      updated_at: 1700000001,
    })

    const Wrapper = createQueryWrapper()
    render(
      <Wrapper>
        <MediaProcessorHost />
        <MessageArtifactRenderer
          isStreaming={false}
          message={{
            id: 'msg_vid_1',
            conversation_id: 'conv_chat_vid',
            user_id: 10,
            turn_index: 1,
            role: 'assistant',
            status: 'complete',
            origin_message_id: '',
            content: '',
            reasoning_content: '',
            attachments: [],
            prompt_tokens: 10,
            completion_tokens: 20,
            reasoning_tokens: 0,
            total_tokens: 30,
            quota_cost: 0,
            channel_id: 1,
            channel_name: 'test',
            model_name: 'gpt-4o',
            latency_ms: 100,
            created_at: 1700000000,
            updated_at: 1700000000,
            meta: {
              artifacts: [
                {
                  id: 'art_vid_1',
                  kind: 'generated_media',
                  title: 'sora-2 (video)',
                  media: {
                    kind: 'video',
                    model_name: 'sora-2',
                    studio_task_id: 'svid_chat_seam2',
                    status: 'succeeded',
                    items: [
                      {
                        url: 'https://cdn.example.com/sora-clip.mp4',
                        filename: 'sora-clip.mp4',
                        mime_type: 'video/mp4',
                      },
                    ],
                  },
                },
              ],
            },
          }}
        />
      </Wrapper>
    )

    // 1. Clicking Media Tools on in-chat generated video with NO asset_id passes studioTaskId + outputIndex
    fireEvent.click(screen.getByTestId('artifact-media-process-0'))

    const banner = await screen.findByTestId('media-tools-prefill-banner')
    expect(banner).toHaveTextContent('sora-clip.mp4')
    expect(useMediaToolsStore.getState().prefill?.studioTaskId).toBe(
      'svid_chat_seam2'
    )
    expect(useMediaToolsStore.getState().prefill?.outputIndex).toBe(0)

    // 2. Submitting sends studio_task:svid_chat_seam2:0 ref cleanly without selectFileFirst!
    fireEvent.click(screen.getByTestId('media-tools-run-btn'))
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'trim',
          sourceOrigin: 'chat_generated',
          inputRefs: [
            expect.objectContaining({
              kind: 'studio_task',
              id: 'studio_task:svid_chat_seam2:0',
              file_name: 'sora-clip.mp4',
            }),
          ],
        })
      )
    })

    // 3. Studio TaskPanel prefill with studioTaskId & outputIndex=1 (no assetId) also submits studio_task ref!
    submitSpy.mockClear()
    openMediaProcessor({
      sourceOrigin: 'generation',
      mediaType: 'video',
      mediaUrl: 'https://cdn.example.com/studio-out-2.mp4',
      studioTaskId: 'svid_panel_99',
      outputIndex: 1,
      fileName: 'studio-out-2.mp4',
    })
    fireEvent.click(await screen.findByTestId('media-tools-run-btn'))
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceOrigin: 'generation',
          inputRefs: [
            expect.objectContaining({
              kind: 'studio_task',
              id: 'studio_task:svid_panel_99:1',
            }),
          ],
        })
      )
    })
  })
})
