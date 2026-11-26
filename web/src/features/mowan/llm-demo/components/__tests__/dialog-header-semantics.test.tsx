import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { translate, type MessageKey } from '../../i18n/messages'
import { useDemoStore } from '../../store'
import { AdvancedSettingsDialog } from '../AdvancedSettingsDialog'
import { ChatView } from '../ChatView'
import { MemoryDialog } from '../MemoryDialog'
import { ModelGuideDialog } from '../ModelGuideDialog'
import { SkillsDialog } from '../SkillsDialog'

describe('shared dialog heading and source model label', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
    useDemoStore.setState({
      language: 'zhCN',
      activeModelId: 'chat-001',
      category: 'chat',
    })
  })
  afterEach(cleanup)

  for (const [Component, title] of [
    [AdvancedSettingsDialog, 'settings.title'],
    [MemoryDialog, 'memory.title'],
    [SkillsDialog, 'skills.title'],
  ] as const) {
    it(`keeps ${title} separate from descriptions and header actions`, () => {
      render(<Component open onOpenChange={() => undefined} />)
      const dialog = screen.getByRole('dialog', {
        name: translate(title as MessageKey, 'zhCN'),
      })
      const heading = dialog.querySelector('[data-slot="dialog-title"]')
      expect(heading?.id).toBe(dialog.getAttribute('aria-labelledby'))
      expect(heading?.querySelector('h3, p, button')).toBeNull()
      expect(heading?.textContent).toBe(translate(title as MessageKey, 'zhCN'))
    })
  }

  it('shows the captured Kimi guide with its sections and source confirmation action', () => {
    render(<ModelGuideDialog open onOpenChange={() => undefined} />)
    expect(screen.getByRole('heading', { name: '核心能力' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: '附件功能' })).toBeTruthy()
    expect(screen.getByText('代码编写')).toBeTruthy()
    expect(screen.getByRole('button', { name: '好的，去试试' })).toBeTruthy()
  })

  it('renders the source model label without an unauthorized picker action', () => {
    const { container } = render(
      <ChatView
        onOpenPanel={() => undefined}
        onOpenProcessing={() => undefined}
      />
    )
    const label = container.querySelector('.model-chip, .model-pill')
    expect(label?.tagName).toBe('DIV')
    expect(label?.querySelector('.lucide-chevron-down')).toBeNull()
  })

  it('keeps the Source welcome and chip adjacent while conversation mode has no welcome sibling', () => {
    const { container } = render(
      <ChatView
        onOpenPanel={() => undefined}
        onOpenProcessing={() => undefined}
      />
    )
    const chip = container.querySelector('.moxing-biaoqian')
    expect(
      chip?.previousElementSibling?.classList.contains('top-model-info')
    ).toBe(true)
    expect(chip?.hasAttribute('data-v-45502dfd')).toBe(true)
    expect(chip?.parentElement?.classList.contains('main-content')).toBe(true)
    const introduction = container.querySelector(
      '.top-model-info > .tubiao-container[data-v-aef30e7d]'
    )
    expect(introduction).toBeTruthy()
    expect(
      introduction?.querySelector('.detail-box > .detail-text.is-clamped')
        ?.textContent
    ).toBeTruthy()
    expect(
      container.querySelector(
        '.top-model-info .guide-card, .top-model-info .welcome-logo'
      )
    ).toBeNull()
    act(() => {
      useDemoStore.getState().createThread('chat-001', {
        id: 'conversation-message',
        role: 'user',
        content: 'A real conversation',
        createdAt: 1,
        status: 'done',
      })
    })
    expect(container.querySelector('.top-model-info')).toBeNull()
    expect(container.querySelector('.moxing-biaoqian')).not.toBeNull()
  })
})
