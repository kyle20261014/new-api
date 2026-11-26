import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useDemoStore } from '../../store'
import { MediaProcessingConfirmDialog } from '../MediaProcessingConfirmDialog'

describe('chat media parameter confirmation', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
    useDemoStore.setState({ language: 'zhCN' })
  })

  it('returns the edited local fixture plan only after confirm', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(
      <MediaProcessingConfirmDialog
        open
        kind='video'
        initialOperationId='trim'
        initialParams={{ start: 0, end: 2 }}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    )

    expect(screen.getByText('确认媒体处理参数')).toBeTruthy()
    expect(screen.queryByText(/输出已更新/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '确认并处理' }))

    expect(onCancel).not.toHaveBeenCalled()
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onConfirm.mock.calls[0]?.[0]).toMatchObject({
      operationId: 'trim',
      url: '/llm-demo/fixtures/trimmed.mp4',
      mime: 'video/mp4',
      params: expect.objectContaining({ start: 0, end: 2 }),
    })
    expect(onConfirm.mock.calls[0]?.[0].title).toBe('截取')
  })

  it('cancels without producing a plan', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(
      <MediaProcessingConfirmDialog
        open
        kind='video'
        initialOperationId='trim'
        initialParams={{ start: 0, end: 2 }}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: '取消' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })
})
