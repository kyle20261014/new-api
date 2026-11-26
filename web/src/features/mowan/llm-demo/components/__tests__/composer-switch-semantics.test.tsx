import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { useDemoStore } from '../../store'
import { MediaComposer } from '../Composer'

function renderImage(modelId: string) {
  useDemoStore.setState({
    category: 'image',
    activeModelId: modelId,
    language: 'zhCN',
  })
  return render(
    <MediaComposer
      onGenerate={() => undefined}
      onOpenProcessing={() => undefined}
    />
  )
}

describe('composer switch semantics', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
  })

  it('maps the web search value to pressed instead of its option position', () => {
    renderImage('image-008')
    const toggle = screen.getByRole('button', { name: /联网搜索/ })
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(toggle).toHaveAttribute('data-active', 'true')

    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    expect(toggle).toHaveAttribute('data-active', 'false')
    expect(toggle.textContent).toContain('关闭搜索')
  })

  it('treats prompt optimization “开启” as pressed and “关闭” as not pressed', () => {
    renderImage('image-022')
    const toggle = screen.getByRole('button', { name: /提示词优化/ })
    expect(toggle).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    expect(toggle.textContent).toContain('关闭')
  })

  it('only marks explicit transparent background as pressed, not adaptive', () => {
    renderImage('image-001')
    const toggle = screen.getByRole('button', { name: /透明背景/ })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(toggle)
    expect(toggle.textContent).toContain('要透明背景')
    expect(toggle).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(toggle)
    expect(toggle.textContent).toContain('自适应')
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
  })
})
