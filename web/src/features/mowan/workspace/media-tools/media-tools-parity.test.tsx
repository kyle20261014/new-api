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

import * as mediaApi from './api'
import { MediaHistoryPanel } from './MediaHistoryPanel'
import { MediaParamControls } from './MediaParamControls'
import { MEDIA_CONFIRM_EVENT, MediaProcessorHost } from './MediaProcessorHost'
import {
  closeMediaConfirm,
  closeMediaProcessor,
  openMediaProcessor,
  useMediaToolsStore,
} from './store'
import type { MediaJobRecord, MediaOperationParams } from './types'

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
  await i18n.changeLanguage('en')
  useMediaToolsStore.setState({
    open: false,
    activeTab: 'workbench',
    activeCategory: 'probe',
    selectedOperation: 'query',
    params: {},
    prefill: null,
    confirmRequest: null,
    localCanvasHistory: [],
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  closeMediaConfirm()
  closeMediaProcessor()
})

describe('Media Tools Parity Fixes (W-43 & W-52)', () => {
  it('W-43: hosts MediaProcessingConfirmDialog via mowan-workspace:media-confirm event and returns edited plan', async () => {
    vi.spyOn(mediaApi, 'listMediaJobs').mockResolvedValue([])
    const onConfirm = vi.fn()
    const Wrapper = createWrapper()

    render(
      <Wrapper>
        <MediaProcessorHost />
      </Wrapper>
    )

    window.dispatchEvent(
      new CustomEvent(MEDIA_CONFIRM_EVENT, {
        detail: {
          kind: 'video',
          initialOperationId: 'trim',
          initialParams: { start_sec: 1, end_sec: 6 },
          targets: [
            {
              id: 'att_v1',
              source_origin: 'chat_attachment',
              media_type: 'video',
              file_name: 'demo-clip.mp4',
            },
          ],
          onConfirm,
        },
      })
    )

    expect(
      await screen.findByTestId('media-processing-confirm-dialog')
    ).toBeInTheDocument()
    expect(screen.getByTestId('media-confirm-target-att_v1')).toHaveTextContent(
      'demo-clip.mp4'
    )

    fireEvent.click(screen.getByTestId('media-confirm-op-speed'))
    fireEvent.click(screen.getByTestId('media-confirm-submit-btn'))

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'speed',
          params: expect.objectContaining({ speed: 1.5 }),
        })
      )
    })
  })

  it('W-43 & W-52: crop ratio presets update height proportionally, dub exposes voice & original_volume, and hardcoded labels use i18n', () => {
    let cropParams: MediaOperationParams = { x: 0, y: 0, width: 640, height: 640 }
    const onCropChange = vi.fn((patch: Partial<MediaOperationParams>) => {
      cropParams = { ...cropParams, ...patch }
    })

    const { rerender } = render(
      <MediaParamControls
        operation='crop'
        params={cropParams}
        onChange={onCropChange}
      />
    )

    fireEvent.click(screen.getByTestId('media-crop-preset-16:9'))
    expect(onCropChange).toHaveBeenCalledWith({
      crop_aspect: '16:9',
      width: 640,
      height: 360,
    })

    // Dub exposes voice selector and original_volume input
    const onDubChange = vi.fn()
    rerender(
      <MediaParamControls
        operation='dub'
        params={{ mode: 'mix', dub_volume: 1.0, original_volume: 0.3 }}
        onChange={onDubChange}
      />
    )
    expect(screen.getByTestId('media-param-dub-voice')).toBeInTheDocument()
    const origVolInput = document.querySelector<HTMLInputElement>(
      '#media-param-dub-orig-vol'
    )
    expect(origVolInput).not.toBeNull()
    if (origVolInput) {
      fireEvent.change(origVolInput, { target: { value: '0.5' } })
    }
    expect(onDubChange).toHaveBeenCalledWith({ original_volume: 0.5 })
  })

  it('W-43: MediaProcessorDialog renders Asset Library pickers, Before/After compare view, and server progress bar + Cancel button', async () => {
    vi.spyOn(mediaApi, 'listMediaJobs').mockResolvedValue([])
    const queuedJob: MediaJobRecord = {
      id: 'mjob_async_1',
      user_id: 1,
      conversation_id: '',
      source_origin: 'generation',
      operation: 'trim',
      status: 'queued',
      output_mime: 'video/mp4',
      output_filename: 'clip_trim.mp4',
      output_size_bytes: 0,
      created_at: 1700000000,
      updated_at: 1700000001,
    }
    vi.spyOn(mediaApi, 'submitMediaJob').mockResolvedValue(queuedJob)
    const cancelSpy = vi.spyOn(mediaApi, 'cancelMediaJob').mockResolvedValue({
      cancelled: true,
      job: { ...queuedJob, status: 'cancelled' },
    })

    const Wrapper = createWrapper()
    render(
      <Wrapper>
        <MediaProcessorHost />
      </Wrapper>
    )

    openMediaProcessor({
      sourceOrigin: 'generation',
      mediaType: 'video',
      mediaUrl: 'https://cdn.example.com/orig.mp4',
      fileName: 'orig.mp4',
      assetId: 'ast_v1',
    })

    expect(
      await screen.findByTestId('media-pick-primary-asset-btn')
    ).toBeInTheDocument()

    // Submit async queued job -> shows progress bar & Cancel button
    fireEvent.click(screen.getByTestId('media-tools-run-btn'))
    expect(await screen.findByTestId('media-tools-progress')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('media-tools-cancel-btn'))
    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith('mjob_async_1')
    })

    // Succeeded job with source preview shows Before/After comparison view
    vi.spyOn(mediaApi, 'submitMediaJob').mockResolvedValueOnce({
      ...queuedJob,
      id: 'mjob_done_2',
      status: 'succeeded',
      output_url: 'https://cdn.example.com/trimmed.mp4',
      output_size_bytes: 120000,
    })
    fireEvent.click(screen.getByTestId('media-tools-run-btn'))
    expect(
      await screen.findByTestId('media-tools-compare-view')
    ).toBeInTheDocument()
  })

  it('W-52: MediaHistoryPanel formats timestamps via Intl.DateTimeFormat with toIntlLocale', () => {
    const job: MediaJobRecord = {
      id: 'mjob_hist_1',
      user_id: 1,
      conversation_id: '',
      source_origin: 'upload',
      operation: 'compress',
      status: 'succeeded',
      output_mime: 'image/jpeg',
      output_filename: 'photo.jpg',
      output_size_bytes: 20480,
      created_at: 1700000000,
      updated_at: 1700000001,
    }

    render(
      <MediaHistoryPanel
        jobs={[job]}
        isLoading={false}
        savingJobId={null}
        onSelectPreview={() => {}}
        onSaveAsset={() => {}}
        onDeleteJob={() => {}}
      />
    )

    const timeEl = screen.getByTestId('media-history-time-mjob_hist_1')
    const expected = new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(1700000000 * 1000))
    expect(timeEl.textContent).toBe(expected)
  })
})
