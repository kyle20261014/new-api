import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useDemoStore } from '../../store'
import { ChatComposer } from '../Composer'

function renderComposer() {
  return render(
    <ChatComposer
      streaming={false}
      onSend={() => true}
      onStop={() => undefined}
      onOpenPanel={() => undefined}
    />
  )
}

describe('composer visible voice hold', () => {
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

  it('starts on a long press and transcribes on release', () => {
    const { container } = renderComposer()
    const textarea = screen.getByRole('textbox')
    const shell = container.querySelector('.composer-input-shell')
    if (!shell) throw new Error('Expected visible input shell')
    expect(textarea.getAttribute('placeholder')).toBeTruthy()
    expect(textarea.getAttribute('aria-describedby')).toBe(
      'composer-voice-hint'
    )

    fireEvent.pointerDown(textarea, { button: 0, pointerType: 'mouse' })
    act(() => vi.advanceTimersByTime(500))
    expect(shell.getAttribute('data-recording')).toBe('true')
    expect(container.querySelector('.composer-placeholder-main')).toBeNull()
    expect(
      container.querySelector('.composer-voice-hint')?.textContent?.length
    ).toBeGreaterThan(0)

    fireEvent.pointerUp(textarea)
    act(() => vi.advanceTimersByTime(1))
    expect(shell.getAttribute('data-recording')).toBe('false')
    expect((textarea as HTMLTextAreaElement).value).toContain(
      '本地语音识别示例'
    )
  })

  it('leaves a short press as normal typing focus', () => {
    const { container } = renderComposer()
    const textarea = screen.getByRole('textbox')
    const shell = container.querySelector('.composer-input-shell')
    if (!shell) throw new Error('Expected visible input shell')

    fireEvent.pointerDown(textarea, { button: 0, pointerType: 'mouse' })
    act(() => vi.advanceTimersByTime(100))
    fireEvent.pointerUp(textarea)
    act(() => vi.advanceTimersByTime(600))

    expect(shell.getAttribute('data-recording')).toBe('false')
    expect((textarea as HTMLTextAreaElement).value).toBe('')
  })
})
