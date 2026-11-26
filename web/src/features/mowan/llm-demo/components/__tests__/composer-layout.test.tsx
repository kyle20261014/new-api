import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useDemoStore } from '../../store'
import { ChatComposer, MediaComposer } from '../Composer'
import { ReferenceAssetPickerDialog } from '../ReferenceAssetPickerDialog'
import { Sidebar } from '../Sidebar'
import { TextAssetPickerDialog } from '../TextAssetPickerDialog'

describe('composer quote and asset controls', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
    useDemoStore.setState({ language: 'zhCN' })
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('keeps video reference material and prompt in the same input row', () => {
    useDemoStore.setState({ category: 'video', activeModelId: 'video-001' })
    const { container } = render(
      <MediaComposer
        onGenerate={() => undefined}
        onOpenProcessing={() => undefined}
      />
    )
    const flow = container.querySelector('.mobile-material-flow')
    const inputRow = container.querySelector('.composer-top')
    expect(flow && inputRow?.contains(flow)).toBe(true)
  })

  it('locally edits, cancels, helps write and clears a video prompt', () => {
    useDemoStore.setState({ category: 'video', activeModelId: 'video-001' })
    const { container } = render(
      <MediaComposer
        onGenerate={() => undefined}
        onOpenProcessing={() => undefined}
      />
    )
    const input = container.querySelector('textarea')
    if (!input) throw new Error('Expected media prompt')
    expect(input.placeholder).toContain('上传 0~9 张参考图')
    expect(container.textContent).toContain('7.2765/次')
    fireEvent.change(input, { target: { value: '原提示词' } })
    fireEvent.click(screen.getByRole('button', { name: '全屏编辑提示词' }))
    fireEvent.change(screen.getByRole('textbox', { name: '全屏编辑提示词' }), {
      target: { value: '取消的编辑' },
    })
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(input.value).toBe('原提示词')
    fireEvent.click(screen.getByRole('button', { name: 'AI 帮写提示词' }))
    expect(input.value).toContain('原提示词')
    expect(input.value.length).toBeGreaterThan(4)
    fireEvent.click(screen.getByRole('button', { name: '清空' }))
    expect(input.value).toBe('')
  })

  it('discards fullscreen edits on Escape while a footer button has focus', async () => {
    useDemoStore.setState({ category: 'video', activeModelId: 'video-001' })
    const { container } = render(
      <MediaComposer
        onGenerate={() => undefined}
        onOpenProcessing={() => undefined}
      />
    )
    const input = container.querySelector('textarea')
    if (!input) throw new Error('Expected media prompt')
    fireEvent.change(input, { target: { value: '保持原文' } })
    fireEvent.click(screen.getByRole('button', { name: '全屏编辑提示词' }))
    fireEvent.change(screen.getByRole('textbox', { name: '全屏编辑提示词' }), {
      target: { value: '不应保存的编辑' },
    })
    const save = screen.getByRole('button', { name: '保存' })
    save.focus()
    fireEvent.keyDown(save, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(input.value).toBe('保持原文')
  })

  it('keeps the asset entry in the input row below the quote bar', () => {
    const onClearQuote = vi.fn()
    const { container } = render(
      <ChatComposer
        streaming={false}
        onSend={() => true}
        onStop={() => undefined}
        onOpenPanel={() => undefined}
        quoted='quoted context'
        onClearQuote={onClearQuote}
      />
    )
    const asset = container.querySelector('.composer-asset-button')
    const inputRow = container.querySelector('.composer-top')
    const quote = container.querySelector('.quote-bar')
    if (!asset || !inputRow || !quote) throw new Error('Expected composer')

    expect(inputRow.contains(asset)).toBe(true)
    expect(quote.contains(asset)).toBe(false)

    const clear = quote.querySelector('button')
    if (!clear) throw new Error('Expected quote clear button')
    fireEvent.click(clear)
    expect(onClearQuote).toHaveBeenCalledTimes(1)
  })

  it('renders upload type and count errors in the warning hint', () => {
    const { container } = render(
      <ChatComposer
        streaming={false}
        onSend={() => true}
        onStop={() => undefined}
        onOpenPanel={() => undefined}
      />
    )
    const input = container.querySelector('input[type=file]')
    if (!input) throw new Error('Expected file input')

    fireEvent.change(input, {
      target: {
        files: [
          new File(['x'], 'payload.bin', { type: 'application/octet-stream' }),
        ],
      },
    })
    const typeHint = container.querySelector('.composer-hint')
    expect(typeHint?.getAttribute('data-warn')).toBe('true')
    expect(typeHint?.textContent).toContain('payload.bin')

    fireEvent.change(input, {
      target: {
        files: Array.from(
          { length: 11 },
          (_, index) =>
            new File(['x'], `note-${index}.txt`, { type: 'text/plain' })
        ),
      },
    })
    const limitHint = container.querySelector('.composer-hint')
    expect(limitHint?.getAttribute('data-warn')).toBe('true')
    expect(limitHint?.textContent).toContain('10')
    expect(limitHint?.textContent).toContain('100')
    expect(limitHint?.textContent).not.toContain('payload.bin')

    const oversized = Array.from({ length: 4 }, (_, index) => {
      const file = new File(['x'], `large-${index}.txt`, { type: 'text/plain' })
      Object.defineProperty(file, 'size', { value: 80 * 1024 * 1024 })
      return file
    })
    fireEvent.change(input, { target: { files: oversized } })
    const totalHint = container.querySelector('.composer-hint')
    expect(totalHint?.getAttribute('data-warn')).toBe('true')
    expect(totalHint?.textContent).toContain('300')
  })

  it('opens the source cost information control as a local-only explanation', () => {
    useDemoStore.getState().setActiveModel('video-001')
    render(
      <MediaComposer
        onGenerate={() => undefined}
        onOpenProcessing={() => undefined}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: '预估消耗说明' }))
    expect(
      screen.getByRole('dialog', { name: '预估消耗说明' }).textContent
    ).toContain('固定演示单价')
  })

  it('caps the mobile chat textarea at the source long-text height', async () => {
    document.documentElement.style.fontSize = '14.4px'
    const { container } = render(
      <ChatComposer
        streaming={false}
        onSend={() => true}
        onStop={() => undefined}
        onOpenPanel={() => undefined}
      />
    )
    const input = container.querySelector('textarea')
    if (!input) throw new Error('Expected composer textarea')
    Object.defineProperty(input, 'scrollHeight', {
      value: 1000,
      configurable: true,
    })

    fireEvent.change(input, { target: { value: '长文本'.repeat(80) } })
    await waitFor(() => expect(input.style.height).toBe('189.9px'))
    document.documentElement.style.fontSize = ''
  })

  it('uses the same root-scaled cap on desktop long text', async () => {
    document.documentElement.style.fontSize = '15.6px'
    const { container } = render(
      <ChatComposer
        streaming={false}
        onSend={() => true}
        onStop={() => undefined}
        onOpenPanel={() => undefined}
      />
    )
    const input = container.querySelector('textarea')
    if (!input) throw new Error('Expected composer textarea')
    Object.defineProperty(input, 'scrollHeight', {
      value: 1000,
      configurable: true,
    })

    fireEvent.change(input, { target: { value: '长文本'.repeat(80) } })
    await waitFor(() => expect(input.style.height).toBe('205.725px'))
    document.documentElement.style.fontSize = ''
  })

  it('derives MediaComposer category from activeModelId when sidebar tab is all', () => {
    useDemoStore.setState({ category: 'all', activeModelId: 'image-002' })
    const { container } = render(
      <MediaComposer
        onGenerate={() => undefined}
        onOpenProcessing={() => undefined}
        onOpenGuide={() => undefined}
      />
    )
    expect(container.querySelector('.mobile-ref-card')).not.toBeNull()
    expect(screen.getByRole('button', { name: '玩法指南' })).toBeTruthy()
    expect(useDemoStore.getState().category).toBe('all')
    useDemoStore.getState().setActiveModel('image-003')
    expect(useDemoStore.getState().category).toBe('all')
  })

  it('renders audio lyrics pill and channel selector for music models without stray left wand', () => {
    useDemoStore.setState({ category: 'audio', activeModelId: 'audio-001' })
    const { container } = render(
      <MediaComposer
        onGenerate={() => undefined}
        onOpenProcessing={() => undefined}
        onOpenGuide={() => undefined}
      />
    )
    expect(container.querySelector('.audio-lyrics-pill')).not.toBeNull()
    expect(container.querySelector('.channel-selector-wrapper')).not.toBeNull()
    expect(container.querySelector('.composer-rail')?.children.length).toBe(0)
    expect(screen.getByRole('button', { name: '玩法指南' })).toBeTruthy()
  })

  it('updates the skills toolbar pill across unselected, on-demand and resident skill states', () => {
    const { container } = render(
      <ChatComposer
        streaming={false}
        onSend={() => true}
        onStop={() => undefined}
        onOpenPanel={() => undefined}
      />
    )
    const pill = () =>
      container.querySelector<HTMLButtonElement>(
        ".tool-pill[data-tool='skills']"
      )

    expect(pill()?.classList.contains('is-active')).toBe(false)
    expect(pill()?.textContent).toContain('技能广场')
    expect(pill()?.querySelector('.jsby-btn-count')).toBeNull()

    act(() => {
      useDemoStore.getState().toggleSkill('source-skill-writing-master')
    })
    expect(pill()?.classList.contains('is-active')).toBe(true)
    expect(pill()?.querySelector('.jsby-btn-text')?.textContent).toBe(
      '技能广场'
    )
    expect(pill()?.querySelector('.jsby-btn-count')?.textContent).toBe('1')

    act(() => {
      useDemoStore.getState().toggleSkill('source-skill-story-novel')
    })
    expect(pill()?.querySelector('.jsby-btn-count')?.textContent).toBe('2')

    act(() => {
      useDemoStore.getState().setResidentSkill('source-skill-data-analyst')
    })
    expect(pill()?.querySelector('.jsby-btn-avatar img')).not.toBeNull()
    expect(pill()?.querySelector('.jsby-btn-text')?.textContent).toBe(
      '数据分析师'
    )
    expect(pill()?.querySelector('.jsby-btn-count')?.textContent).toBe('3')
  })

  it('renders single-chevron vendor dropdown with colored dots and active model indicator dot', () => {
    const { container } = render(
      <Sidebar
        compact={false}
        onToggleCompact={() => undefined}
        mobileOpen={false}
        onCloseMobile={() => undefined}
        onOpenPanel={() => undefined}
        onOpenModelPicker={() => undefined}
      />
    )
    const vendorBtn = screen.getByRole('button', { name: '全部厂商' })
    expect(vendorBtn.querySelectorAll('svg')).toHaveLength(1)
    fireEvent.click(vendorBtn)
    const menu = screen.getByRole('menu', { name: '全部厂商' })
    expect(menu.querySelectorAll('.vendor-dot').length).toBeGreaterThan(10)
    expect(menu.querySelectorAll('.vendor-menu-count').length).toBeGreaterThan(
      10
    )
    expect(container.querySelector('.boli-fuceng-active')).not.toBeNull()
    expect(container.querySelector('.model-indicator')).not.toBeNull()
  })

  it('unifies reference and text asset pickers onto the shared zcxzq modal system', () => {
    const onConfirm = vi.fn()
    const { rerender } = render(
      <>
        <ChatComposer
          streaming={false}
          onSend={() => true}
          onStop={() => undefined}
          onOpenPanel={() => undefined}
        />
        <ReferenceAssetPickerDialog
          open
          onOpenChange={() => undefined}
          onConfirm={onConfirm}
        />
      </>
    )

    const refModal = document.querySelector('.zcxzq-modal')
    expect(refModal).not.toBeNull()
    expect(refModal?.querySelector('.zcxzq-search')).not.toBeNull()
    expect(refModal?.querySelector('.model-search')).toBeNull()
    expect(refModal?.querySelector('.zcxzq-create-btn')?.textContent).toBe(
      '+ 上传图片'
    )
    expect(refModal?.querySelector('.zcxzq-retention-hint')).not.toBeNull()
    expect(refModal?.querySelector('.zcxzq-footer')).not.toBeNull()

    // Switching to 文档 tab switches the upload action label to + 上传文档
    fireEvent.click(screen.getByRole('button', { name: '文档' }))
    expect(refModal?.querySelector('.zcxzq-create-btn')?.textContent).toBe(
      '+ 上传文档'
    )

    // Opening upload sub-modal renders inline .zcxzq-sub-modal inside .zcxzq-modal
    fireEvent.click(screen.getByRole('button', { name: '+ 上传文档' }))
    expect(refModal?.querySelector('.zcxzq-sub-modal')).not.toBeNull()

    // Now test Trigger B (text picker) using the same unified .zcxzq-modal
    const onCloseText = vi.fn()
    rerender(
      <>
        <ChatComposer
          streaming={false}
          onSend={() => true}
          onStop={() => undefined}
          onOpenPanel={() => undefined}
        />
        <TextAssetPickerDialog open onOpenChange={onCloseText} />
      </>
    )

    const textModal = document.querySelector('.zcxzq-modal')
    expect(textModal).not.toBeNull()
    expect(textModal?.querySelector('.zcxzq-footer')).toBeNull()
    expect(textModal?.querySelector('.zcxzq-create-btn')?.textContent).toBe(
      '+ 新建文本'
    )
    // Text tab is active by default and retention hint is hidden
    const textTab = screen.getByRole('button', { name: '文本' })
    expect(textTab.classList.contains('active')).toBe(true)
    expect(textModal?.querySelector('.zcxzq-retention-hint')).toBeNull()

    // Switching to 全部 reveals retention hint
    fireEvent.click(screen.getByRole('button', { name: '全部' }))
    expect(textModal?.querySelector('.zcxzq-retention-hint')).not.toBeNull()

    // Switching back to 文本 and clicking a text asset imports text into composer
    fireEvent.click(textTab)
    const firstCard = textModal?.querySelector<HTMLElement>('.zcxzq-card')
    if (!firstCard) throw new Error('Expected seeded text asset card')
    fireEvent.click(firstCard)
    expect(onCloseText).toHaveBeenCalledWith(false)
    const textarea =
      document.querySelector<HTMLTextAreaElement>('.composer-input')
    expect(textarea?.value.length).toBeGreaterThan(5)
  })
})
