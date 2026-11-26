import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DemoApp } from '../../DemoApp'
import { translate } from '../../i18n/messages'
import * as assetUse from '../../lib/asset-use'
import { useDemoStore } from '../../store'
import type { AttachmentRef } from '../../types'

describe('top-level agent and inspiration workspaces', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
    useDemoStore.setState({ language: 'zhCN' })
  })
  afterEach(() => vi.restoreAllMocks())

  it('retains local image and video favorites and history while excluding audio from the portfolio', () => {
    useDemoStore.setState({
      workspaceView: 'inspiration',
      inspirationHistory: ['local-image', 'local-video-task'],
      tasks: (['image', 'video', 'audio'] as const).map((category) => ({
        id: category === 'video' ? 'local-video-task' : `local-${category}`,
        category,
        modelId: `${category}-001`,
        modelName: category,
        prompt: `Local-${category}`,
        status: 'succeeded',
        progress: 100,
        createdAt: 0,
        params: {},
        materials: [],
        artifact: {
          id: category,
          title: category,
          kind: category,
          createdAt: 0,
          url:
            category === 'video'
              ? '/llm-demo/fixtures/video-portrait.mp4'
              : `/${category}.sample`,
        },
        attempts: [],
        activeAttempt: 0,
        charged: false,
      })),
    })
    render(<DemoApp />)
    fireEvent.click(screen.getByRole('button', { name: '我的作品集' }))
    expect(
      screen.queryByRole('button', { name: '查看作品：Local-audio' })
    ).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '收藏：Local-image' }))
    fireEvent.click(screen.getByRole('button', { name: '收藏：Local-video' }))
    fireEvent.click(screen.getByRole('button', { name: '我的收藏' }))
    expect(
      screen.getByRole('button', { name: '查看作品：Local-image' })
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { name: '查看作品：Local-video' })
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '使用记录' }))
    expect(
      screen.getByRole('button', { name: '查看作品：Local-image' })
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { name: '查看作品：Local-video' })
    ).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: '查看作品：Local-video' })
    )
    expect(document.querySelector('video')?.getAttribute('src')).toBe(
      '/llm-demo/fixtures/video-portrait.mp4'
    )
  })

  it('sorts a local portfolio by each displayed metric and records real local views and uses', () => {
    useDemoStore.setState({
      workspaceView: 'inspiration',
      inspirationMetrics: {
        a: { uses: 9, views: 1, revenue: 0 },
        b: { uses: 1, views: 8, revenue: 10 },
      },
      tasks: ['a', 'b'].map((id, index) => ({
        id,
        category: 'image',
        modelId: 'image-001',
        modelName: 'Image',
        prompt: id,
        status: 'succeeded',
        progress: 100,
        createdAt: index,
        params: {},
        materials: [],
        artifact: {
          id,
          title: id,
          kind: 'image',
          createdAt: 0,
          url: '/sample.png',
        },
        attempts: [],
        activeAttempt: 0,
        charged: false,
      })),
    })
    render(<DemoApp />)
    fireEvent.click(screen.getByRole('button', { name: '我的作品集' }))
    const first = () =>
      screen
        .getAllByRole('button', { name: /^查看作品：/ })[0]
        .getAttribute('aria-label')
    expect(first()).toBe('查看作品：b')
    fireEvent.change(screen.getByRole('combobox', { name: '作品集排序' }), {
      target: { value: 'most' },
    })
    expect(first()).toBe('查看作品：a')
    fireEvent.change(screen.getByRole('combobox', { name: '作品集排序' }), {
      target: { value: 'views' },
    })
    expect(first()).toBe('查看作品：b')
    fireEvent.change(screen.getByRole('combobox', { name: '作品集排序' }), {
      target: { value: 'revenue' },
    })
    expect(first()).toBe('查看作品：b')
    fireEvent.click(screen.getByRole('button', { name: '查看作品：b' }))
    expect(useDemoStore.getState().inspirationMetrics.b.views).toBe(9)
    fireEvent.click(screen.getByRole('button', { name: '使用作品' }))
    expect(useDemoStore.getState().inspirationMetrics.b.uses).toBe(2)
  })

  it('shows the selected Source PPT capability when navigating its cards with the keyboard', () => {
    useDemoStore.setState({ workspaceView: 'agents', activeAgentId: 'ppt' })
    render(<DemoApp />)
    const card = screen.getByRole('button', { name: /逐页生成/ })
    fireEvent.focus(card)
    expect(card.getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelector('.showcase-card')?.textContent).toContain(
      '逐页生成'
    )
    const estimate = document.querySelector('.qishi-feiyong')
    expect(estimate?.classList.contains('is-jiang')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '调整页数 / 清晰度' }))
    expect(screen.getByRole('dialog', { name: 'PPT 生成设置' })).toBeTruthy()
    fireEvent.change(screen.getByRole('spinbutton', { name: '规划页数' }), {
      target: { value: '4' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: '分辨率' }), {
      target: { value: '2K' },
    })
    expect(estimate?.textContent).toContain('4.8')
    expect(estimate?.classList.contains('is-jiang')).toBe(false)
    fireEvent.change(screen.getByRole('spinbutton', { name: '规划页数' }), {
      target: { value: '20' },
    })
    expect(estimate?.classList.contains('is-buzu')).toBe(true)
  })

  it('discards an upload that completes after starting a new agent task', async () => {
    let completeUpload: ((value: AttachmentRef) => void) | undefined
    vi.spyOn(assetUse, 'makeAttachment').mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          completeUpload = resolve
        })
    )
    useDemoStore.setState({ workspaceView: 'agents' })
    const { container } = render(<DemoApp />)
    const upload = container.querySelector(
      '.agents-workspace input[type="file"]'
    )
    if (!upload) throw new Error('Expected agent upload input')
    fireEvent.change(upload, {
      target: { files: [new File(['old'], 'old.txt', { type: 'text/plain' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: '新任务' }))
    await act(async () => {
      completeUpload?.({
        id: 'old',
        assetId: 'old-asset',
        name: 'old.txt',
        mime: 'text/plain',
        size: 3,
        kind: 'text',
        url: '',
      })
    })
    fireEvent.change(screen.getByRole('textbox', { name: '智能体任务资料' }), {
      target: { value: '新的独立任务' },
    })
    fireEvent.click(screen.getByRole('button', { name: '运行本地任务' }))
    expect(useDemoStore.getState().agentRuns[0].materialIds).toEqual([])
  })

  it('restores and edits research planning by run without overwriting another history item', () => {
    useDemoStore.setState({
      workspaceView: 'agents',
      activeAgentId: 'baogaoyandu',
      activeAgentRunId: 'report-b',
      agentRuns: ['report-a', 'report-b'].map((id) => ({
        id,
        agentId: 'baogaoyandu',
        input: id,
        stage: 1,
        status: 'pending',
        automatic: false,
        createdAt: 0,
        pages: 10,
        settings: {
          modelId: 'chat-002',
          outputLanguage: '中文',
          layout: '',
          questions: `${id} question`,
          metrics: `${id} metric`,
        },
      })),
    })
    render(<DemoApp />)
    expect(screen.getByRole('textbox', { name: '研究问题 1' })).toHaveProperty(
      'value',
      'report-b question'
    )
    fireEvent.change(screen.getByRole('textbox', { name: '研究问题 1' }), {
      target: { value: 'edited B' },
    })
    fireEvent.click(screen.getByText('report-a'))
    expect(screen.getByRole('textbox', { name: '研究问题 1' })).toHaveProperty(
      'value',
      'report-a question'
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: translate('agent.baoGaoYanDu.guiHua.queRen', 'zhCN'),
      })
    )
    expect(
      useDemoStore.getState().agentRuns.find((run) => run.id === 'report-a')
        ?.settings?.questions
    ).toBe('report-a question')
    expect(
      useDemoStore.getState().agentRuns.find((run) => run.id === 'report-b')
        ?.settings?.questions
    ).toBe('edited B')
  })

  it('keeps a sufficient four-page PPT task at the selected 4K resolution', async () => {
    useDemoStore.setState({ workspaceView: 'agents', activeAgentId: 'ppt' })
    render(<DemoApp />)
    fireEvent.click(screen.getByRole('button', { name: '调整页数 / 清晰度' }))
    fireEvent.change(screen.getByRole('spinbutton', { name: '规划页数' }), {
      target: { value: '4' },
    })
    fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    fireEvent.change(
      await screen.findByRole('textbox', { name: '智能体任务资料' }),
      { target: { value: '四页产品简报' } }
    )
    fireEvent.click(screen.getByRole('button', { name: '运行本地任务' }))
    expect(useDemoStore.getState().agentRuns[0].pages).toBe(4)
    expect(useDemoStore.getState().agentRuns[0].settings?.resolution).toBe('4K')
  })

  it('opens the agent workspace and completes a local staged PPT task', async () => {
    render(<DemoApp />)
    fireEvent.click(screen.getByRole('button', { name: '智能体' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: '一键生 PPT' })).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: '智能体任务资料' }), {
      target: { value: '为魔丸AI制作季度产品介绍，面向研发团队' },
    })
    fireEvent.click(screen.getByRole('button', { name: '运行本地任务' }))
    expect(useDemoStore.getState().agentRuns[0].settings?.resolution).toBe('2K')
    for (let stage = 0; stage < 4; stage++) {
      fireEvent.click(await screen.findByRole('button', { name: '确认并继续' }))
    }
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: '下载 PPTX 样例（3页）' })
      ).toBeTruthy()
    )
    expect(
      screen.getAllByText(/为魔丸AI制作季度产品介绍/).length
    ).toBeGreaterThan(0)
    expect(useDemoStore.getState().agentRuns).toHaveLength(1)
    expect(useDemoStore.getState().agentRuns[0].settings?.modelId).toBe(
      'chat-002'
    )
    const script =
      screen
        .getByRole('link', { name: '下载本次任务讲稿' })
        .getAttribute('href') ?? ''
    expect(decodeURIComponent(script)).toContain(String.fromCharCode(10))
    expect(decodeURIComponent(script)).not.toContain(
      String.fromCharCode(92, 110)
    )
  })

  it('uses a gallery sample in the corresponding model and retains its favorite locally', async () => {
    render(<DemoApp />)
    fireEvent.click(screen.getByRole('button', { name: '灵感广场' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '收藏：对坐' }))
    expect(useDemoStore.getState().favoriteInspirationIds).toContain(
      'source-seated'
    )
    fireEvent.click(screen.getByRole('button', { name: '查看作品：对坐' }))
    fireEvent.click(screen.getByRole('button', { name: '使用作品' }))
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: '提示词' })).toHaveProperty(
        'value',
        '对坐'
      )
    )
    expect(useDemoStore.getState().workspaceView).toBe('models')
    expect(useDemoStore.getState().activeModelId).toBe('image-001')
    expect(useDemoStore.getState().inspirationHistory[0]).toBe('source-seated')
  })

  it('keeps an explicitly reused gallery model and prompt despite stale vendor and query filters', async () => {
    useDemoStore.setState({ category: 'image', activeModelId: 'image-001' })
    render(<DemoApp />)
    fireEvent.click(screen.getByRole('button', { name: '全部厂商' }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /MiniMax/ }))
    fireEvent.change(
      screen.getByRole('textbox', { name: '搜索模型或功能...' }),
      { target: { value: 'MiniMax' } }
    )
    expect(useDemoStore.getState().activeModelId).toBe('image-006')
    fireEvent.click(screen.getByRole('button', { name: '灵感广场' }))
    fireEvent.click(screen.getByRole('button', { name: '查看作品：对坐' }))
    fireEvent.click(screen.getByRole('button', { name: '使用作品' }))
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: '提示词' })).toHaveProperty(
        'value',
        '对坐'
      )
    )
    expect(useDemoStore.getState().activeModelId).toBe('image-001')
    expect(
      screen.getByRole('textbox', { name: '搜索模型或功能...' })
    ).toHaveProperty('value', '')
  })
})
