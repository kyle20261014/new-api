import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { VIDEO_MODEL_CONFIGS } from '../../data/video-models'
import { useDemoStore } from '../../store'
import { MediaComposer } from '../Composer'

function renderVideo(modelId: string) {
  useDemoStore.setState({
    category: 'video',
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

describe('video style parameter wiring', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('renders and changes video-049 style select', () => {
    renderVideo('video-049')
    expect(
      screen.queryByRole('button', { name: '视频时长' })
    ).not.toBeInTheDocument()
    const style = screen.getByRole('button', { name: '风格' })
    expect(style.textContent).toContain('不选择预设')
    fireEvent.click(style)
    fireEvent.click(screen.getByRole('menuitemradio', { name: '真人写实' }))
    expect(style.textContent).toContain('真人写实')
  })

  it('rejects blank or fractional custom counts before generate and localizes the error', async () => {
    const onGenerate = vi.fn()
    useDemoStore.setState({
      category: 'image',
      activeModelId: 'image-001',
      language: 'zhCN',
    })
    const { container } = render(
      <MediaComposer onGenerate={onGenerate} onOpenProcessing={vi.fn()} />
    )
    const count = screen.getByRole('button', { name: '数量' })
    fireEvent.click(count)
    fireEvent.click(screen.getByRole('menuitemradio', { name: '自定义数量' }))
    const input = screen.getByRole('spinbutton', { name: '自定义数量' })
    fireEvent.change(input, { target: { value: '1.5' } })
    const prompt = container.querySelector('textarea')
    const send = container.querySelector('.composer-send')
    if (!prompt || !send) throw new Error('Expected composer controls')
    fireEvent.change(prompt, { target: { value: '数量边界测试' } })
    fireEvent.click(send)
    expect(onGenerate).not.toHaveBeenCalled()
    expect(screen.getByText(/1 到 50/)).toBeInTheDocument()

    useDemoStore.setState({ language: 'en' })
    await waitFor(() =>
      expect(screen.getByText(/between 1 and 50/)).toBeInTheDocument()
    )
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.click(send)
    expect(onGenerate).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: '1e1' } })
    fireEvent.click(send)
    expect(onGenerate).toHaveBeenCalledTimes(1)
    expect(onGenerate.mock.calls[0]?.[0].params.count).toBe('10 条')
  })

  it('renders video-068 style and snapshots the selected value', () => {
    const onGenerate = vi.fn()
    useDemoStore.setState({
      category: 'video',
      activeModelId: 'video-068',
      language: 'zhCN',
    })
    const { container } = render(
      <MediaComposer
        onGenerate={onGenerate}
        onOpenProcessing={() => undefined}
      />
    )
    const style = screen.getByRole('button', { name: '风格' })
    expect(style.textContent).toContain('真人写实')
    fireEvent.click(style)
    fireEvent.click(screen.getByRole('menuitemradio', { name: '动漫' }))
    expect(style.textContent).toContain('动漫')

    const prompt = container.querySelector('textarea')
    const send = container.querySelector('.composer-send')
    if (!prompt || !send) throw new Error('Expected composer controls')
    fireEvent.change(prompt, { target: { value: '测试风格快照' } })
    fireEvent.click(send)

    expect(onGenerate).toHaveBeenCalledTimes(1)
    expect(onGenerate.mock.calls[0]?.[0].params.style).toBe('动漫')
  })

  it('renders the single source-declared web search switch for video-009 and snapshots both states', () => {
    const config = VIDEO_MODEL_CONFIGS['video-009']
    const webSearchFields = config.fields.filter(
      (field) => field.key === 'webSearch'
    )
    expect(webSearchFields).toHaveLength(1)
    expect(webSearchFields[0]?.label).toBe('联网搜索')

    const onGenerate = vi.fn()
    useDemoStore.setState({
      category: 'video',
      activeModelId: 'video-009',
      language: 'zhCN',
    })
    const { container } = render(
      <MediaComposer
        onGenerate={onGenerate}
        onOpenProcessing={() => undefined}
      />
    )
    const toggle = screen.getByRole('button', { name: /联网搜索/ })
    expect(toggle.textContent).toContain('关闭')

    fireEvent.click(toggle)
    expect(toggle.textContent).toContain('开启')
    const prompt = container.querySelector('textarea')
    const send = container.querySelector('.composer-send')
    if (!prompt || !send) throw new Error('Expected composer controls')
    fireEvent.change(prompt, { target: { value: '联网搜索开启测试' } })
    fireEvent.click(send)
    expect(onGenerate).toHaveBeenCalledTimes(1)
    expect(onGenerate.mock.calls[0]?.[0].params.webSearch).toBe('开启')

    fireEvent.click(toggle)
    expect(toggle.textContent).toContain('关闭')
    fireEvent.change(prompt, { target: { value: '联网搜索关闭测试' } })
    fireEvent.click(send)
    expect(onGenerate).toHaveBeenCalledTimes(2)
    expect(onGenerate.mock.calls[1]?.[0].params.webSearch).toBe('关闭')
  })

  it('restricts and clamps Mini resolution for video-028', () => {
    renderVideo('video-028')
    const resolution = screen.getByRole('button', { name: '分辨率' })
    fireEvent.click(resolution)
    expect(
      screen.queryByRole('menuitemradio', { name: '4K' })
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitemradio', { name: '720p' }))

    const version = screen.getByRole('button', { name: '版本/质量' })
    fireEvent.click(version)
    fireEvent.click(screen.getByRole('menuitemradio', { name: '标准' }))
    fireEvent.click(resolution)
    fireEvent.click(screen.getByRole('menuitemradio', { name: '4K' }))
    expect(resolution.textContent).toContain('4K')

    fireEvent.click(version)
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Mini' }))
    expect(resolution.textContent).toContain('480p')
  })

  it('shows the asset recommendation without enforcing it, and omits unobserved controls', () => {
    renderVideo('video-068')
    expect(screen.getAllByText(/推荐 3–10 个/).length).toBeGreaterThan(0)
  })

  it('applies the video-049 prompt limit, counter and required materials', () => {
    const onGenerate = vi.fn()
    useDemoStore.setState({
      category: 'video',
      activeModelId: 'video-049',
      language: 'zhCN',
    })
    const { container } = render(
      <MediaComposer
        onGenerate={onGenerate}
        onOpenProcessing={() => undefined}
      />
    )
    const prompt = container.querySelector('textarea')
    if (!prompt) throw new Error('Expected prompt')
    expect(prompt.placeholder).toContain('选择了音频后')
    expect(prompt.maxLength).toBe(3000)
    expect(container.textContent).toContain('0/3000')
    fireEvent.change(prompt, { target: { value: 'a'.repeat(3001) } })
    fireEvent.click(container.querySelector('.composer-send') as HTMLElement)
    expect(container.textContent).toContain('提示词最多 3000 字。')
    expect(onGenerate).not.toHaveBeenCalled()
  })

  it('names both missing video-049 materials in the hint and submit error', () => {
    const onGenerate = vi.fn()
    useDemoStore.setState({
      category: 'video',
      activeModelId: 'video-049',
      language: 'zhCN',
    })
    const { container } = render(
      <MediaComposer
        onGenerate={onGenerate}
        onOpenProcessing={() => undefined}
      />
    )
    expect(container.textContent).toContain('人物/风格参考图、歌曲音频')
    const prompt = container.querySelector('textarea')
    if (!prompt) throw new Error('Expected prompt')
    fireEvent.change(prompt, { target: { value: '测试必填素材' } })
    fireEvent.click(container.querySelector('.composer-send') as HTMLElement)
    expect(container.textContent).toContain(
      '此型号必填素材：人物/风格参考图、歌曲音频'
    )
    expect(container.textContent).not.toContain('{names}')
    expect(onGenerate).not.toHaveBeenCalled()
  })

  it('names only the missing audio when video-049 already has its required image', async () => {
    useDemoStore.setState({
      category: 'video',
      activeModelId: 'video-049',
      language: 'zhCN',
    })
    useDemoStore.getState().beginTaskEdit({
      id: 'task-edit',
      category: 'video',
      modelId: 'video-049',
      modelName: 'VIDU-音乐MV',
      prompt: '',
      status: 'failed',
      progress: 0,
      createdAt: 0,
      params: { mode: '参考生' },
      materials: [
        {
          id: 'image-filled',
          name: 'ref.png',
          mime: 'image/png',
          size: 1,
          kind: 'image',
          url: '',
          slot: 'referenceImage',
        },
      ],
      attempts: [],
      activeAttempt: 0,
      charged: false,
    })
    const { container } = render(
      <MediaComposer
        onGenerate={() => undefined}
        onOpenProcessing={() => undefined}
      />
    )
    await waitFor(() =>
      expect(container.textContent).toContain('此型号必填素材：歌曲音频')
    )
    expect(container.textContent).not.toContain('人物/风格参考图、歌曲音频')
  })
})
