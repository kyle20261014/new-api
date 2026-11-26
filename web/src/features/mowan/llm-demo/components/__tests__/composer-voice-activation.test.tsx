import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useDemoStore } from '../../store'
import { MediaComposer } from '../Composer'

const customVoice = {
  id: 'voice-select-only',
  name: '只选不合成',
  category: '我的音色',
  gender: 'female' as const,
  languages: '中文',
  style: '自然',
  url: '/llm-demo/fixtures/voice.mp3',
  custom: true,
  createdAt: 1,
  expiresAt: Date.now() + 86_400_000,
}

describe('custom voice activation boundary', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
    useDemoStore.setState({ customVoices: [{ ...customVoice }] })
  })

  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('does not activate a custom voice merely by selecting it', () => {
    const markVoiceUsed = vi.spyOn(useDemoStore.getState(), 'markVoiceUsed')
    useDemoStore.setState({
      category: 'audio',
      activeModelId: 'audio-002',
      language: 'zhCN',
    })
    render(
      <MediaComposer
        onGenerate={() => undefined}
        onOpenProcessing={() => undefined}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /默认音色/ }))
    const name = screen.getByText('只选不合成')
    const card = name.closest('.voice-card')
    const choose = card?.querySelector('button.check-circle')
    if (!choose) throw new Error('Expected custom voice select button')
    fireEvent.click(choose)

    expect(markVoiceUsed).not.toHaveBeenCalled()
    expect(useDemoStore.getState().customVoices[0]?.expiresAt).toBe(
      customVoice.expiresAt
    )
    expect(
      screen.getByRole('button', { name: /只选不合成/ })
    ).toBeInTheDocument()
  })
})
