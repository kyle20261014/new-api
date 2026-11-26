import { act, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useDemoStore } from '../../store'
import { ChatComposer } from '../Composer'

const DRAFT_KEY = 'mowan-llm-demo-draft-chat-002'

describe('demo reset draft isolation', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
    useDemoStore.setState({ activeModelId: 'chat-002', language: 'zhCN' })
  })

  it('clears the mounted draft and does not resurrect it after model switch', async () => {
    localStorage.setItem(DRAFT_KEY, '旧型号草稿')
    render(
      <ChatComposer
        streaming={false}
        onSend={vi.fn()}
        onStop={vi.fn()}
        onOpenPanel={vi.fn()}
      />
    )
    const textarea = screen.getByRole('textbox')
    expect((textarea as HTMLTextAreaElement).value).toBe('旧型号草稿')

    act(() => useDemoStore.getState().resetDemo())
    await waitFor(() =>
      expect((textarea as HTMLTextAreaElement).value).toBe('')
    )
    await waitFor(() => expect(localStorage.getItem(DRAFT_KEY)).toBeNull())

    act(() => useDemoStore.setState({ activeModelId: 'chat-004' }))
    act(() => useDemoStore.setState({ activeModelId: 'chat-002' }))
    await waitFor(() =>
      expect((textarea as HTMLTextAreaElement).value).toBe('')
    )
  })
})
