import { render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const STORAGE_KEY = 'mowan-llm-demo-v1'

describe('storage startup recovery notice', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('shows the default-fallback notice for malformed persisted JSON and preserves it', async () => {
    const raw = '{invalid-json'
    localStorage.setItem(STORAGE_KEY, raw)
    vi.resetModules()

    const { DemoApp } = await import('../DemoApp')
    render(
      <StrictMode>
        <DemoApp />
      </StrictMode>
    )

    expect(
      await screen.findByText('本地数据无法读取，已恢复默认设置')
    ).toBeInTheDocument()
    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw)
  })

  it('does not show a recovery notice for a clean start', async () => {
    localStorage.clear()
    vi.resetModules()

    const { DemoApp } = await import('../DemoApp')
    render(<DemoApp />)

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /新建对话/ })
      ).toBeInTheDocument()
    )
    expect(
      screen.queryByText('本地数据无法读取，已恢复默认设置')
    ).not.toBeInTheDocument()
  })
})
