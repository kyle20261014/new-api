import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DEMO_LANGUAGES, translate } from '../../i18n/messages'
import { useDemoStore } from '../../store'
import { MediaProcessing } from '../MediaProcessing'

describe('media processing ready status', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    useDemoStore.getState().resetDemo()
    useDemoStore.setState({ language: 'zhCN' })
  })

  afterEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  it('shows no output status before a run and names the completed operation after', () => {
    const video = useDemoStore
      .getState()
      .assets.find((asset) => asset.kind === 'video')
    if (!video) throw new Error('Expected a video seed asset')

    render(<MediaProcessing initialAssetId={video.id} />)

    expect(screen.queryByText(/输出已更新/)).toBeNull()
    expect(document.body.textContent).not.toContain('{op}')

    fireEvent.click(screen.getByRole('button', { name: '本地处理' }))
    act(() => vi.advanceTimersByTime(2_000))

    expect(screen.getByText('输出已更新：截取')).toBeTruthy()
    expect(document.body.textContent).not.toContain('{op}')
  })

  it('interpolates the ready operation in all seven languages', () => {
    for (const language of DEMO_LANGUAGES) {
      const text = translate('processing.ready', language.code, {
        op: 'Trim clip',
      })
      expect(text).toContain('Trim clip')
      expect(text).not.toContain('{op}')
    }
  })
})
