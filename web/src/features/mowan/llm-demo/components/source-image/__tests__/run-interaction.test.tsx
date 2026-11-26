import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SOURCE_IMAGE_AGENTS } from '../../../data/source-image-registry'
import { SOURCE_IMAGE_MESSAGES } from '../../../i18n/source-image-messages'
import * as assetStore from '../../../lib/asset-store'
import { useDemoStore } from '../../../store'
import { SourceImageWorkspace } from '../SourceImageWorkspace'

const text = (key: keyof typeof SOURCE_IMAGE_MESSAGES) =>
  SOURCE_IMAGE_MESSAGES[key][0]
const initialState = useDemoStore.getState()

describe('Source image Run interaction', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.setState({
      language: 'en',
      activeAgentId: 'wannengs2',
      activeAgentRunId: null,
      agentRuns: [],
      assets: [],
    })
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    useDemoStore.setState(initialState, true)
    localStorage.clear()
  })

  it('renders each independent starter with its Source scope on the actual form descendants', () => {
    for (const agent of SOURCE_IMAGE_AGENTS) {
      useDemoStore.setState({ activeAgentId: agent.id, activeAgentRunId: null })
      const view = render(
        <SourceImageWorkspace
          agentId={agent.id}
          onOpenAssets={() => undefined}
        />
      )
      expect(
        view.container.querySelector(`.sts2-hero[${agent.scope}]`)
      ).toBeInTheDocument()
      expect(
        view.container.querySelector(`.sts2-rukou-biao-wen[${agent.scope}]`)
      ).toBeInTheDocument()
      expect(
        view.container.querySelectorAll(`.sts2-rukou-chip[${agent.scope}]`)
          .length
      ).toBeGreaterThan(0)
      expect(
        view.container.querySelector('.content-wrapper[data-v-73e01336]')
      ).toBeInTheDocument()
      expect(
        view.container.querySelector('.source-image-toolbar')
      ).not.toBeInTheDocument()
      expect(
        view.container.querySelector(
          '.hero-section[data-v-73e01336] > .sts2-hero'
        )
      ).toBeInTheDocument()
      expect(
        view.container.querySelectorAll(`.sts2-hero-nengli-ge[${agent.scope}]`)
      ).toHaveLength(agent.capabilities.length - 1)
      expect(
        view.container.querySelector(
          '.bottom-input-wrapper[data-v-bd07c7ad] > .bottom-container > .top-section > .right-section .shurukuang-textarea[data-v-a6179c67]'
        )
      ).toBeInTheDocument()
      expect(
        view.container.querySelector(
          `.qsy-moban-rongqi[${agent.scope}] .sts2-rukou-biao .sts2-rukou-icon`
        )
      ).toBeInTheDocument()
      view.unmount()
    }
  })

  it('submits the actual request unchanged, selects the Run, confirms locally and restores it', () => {
    const view = render(
      <SourceImageWorkspace
        agentId='wannengs2'
        onOpenAssets={() => undefined}
      />
    )
    const request = 'A blue chair beside a window. Preserve this exact request.'
    fireEvent.change(
      screen.getByRole('textbox', { name: text('sourceImage.description') }),
      { target: { value: request } }
    )
    fireEvent.click(
      screen.getByRole('button', { name: text('sourceImage.start') })
    )
    const run = useDemoStore.getState().agentRuns[0]
    if (!run) throw new Error('Expected the submitted Run')
    expect(run.input).toBe(request)
    expect(useDemoStore.getState().activeAgentRunId).toBe(run.id)
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' })
    expect(
      screen.getByRole('tab', { name: text('agent.shengTuS2.huaBu.tabFenXi') })
    ).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(
      screen.getByRole('button', { name: text('sourceImage.plan') })
    )
    expect(useDemoStore.getState().agentRuns[0]?.stage).toBe(1)
    const confirm = screen.getAllByRole('button', {
      name: text('sourceImage.confirm'),
    })[0]
    if (!confirm) throw new Error('Expected local confirmation')
    fireEvent.click(confirm)
    expect(useDemoStore.getState().agentRuns[0]).toMatchObject({
      status: 'complete',
      input: request,
      pages: 0,
    })
    expect(useDemoStore.getState().agentRuns[0]?.fixtureIds?.[0]).toMatch(
      /^image-/
    )
    view.unmount()
    render(
      <SourceImageWorkspace
        agentId='wannengs2'
        onOpenAssets={() => undefined}
      />
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      text('sourceImage.complete')
    )
    expect(
      screen.getByRole('button', {
        name: new RegExp(text('sourceImage.preview')),
      })
    ).toBeInTheDocument()
    fireEvent.change(
      screen.getByRole('textbox', { name: text('sourceImage.chat') }),
      { target: { value: 'A second request' } }
    )
    fireEvent.click(
      screen.getByRole('button', { name: text('sourceImage.send') })
    )
    expect(useDemoStore.getState().agentRuns[0]?.input).toBe(
      `${request}${String.fromCharCode(10)}A second request`
    )
    expect(useDemoStore.getState().agentRuns[0]).toMatchObject({
      stage: 0,
      status: 'pending',
      fixtureIds: [],
    })
  })

  it('routes the asset-library callback and resets an already blank draft on New task', () => {
    const onOpenAssets = vi.fn()
    render(
      <SourceImageWorkspace agentId='wannengs2' onOpenAssets={onOpenAssets} />
    )
    fireEvent.click(
      screen.getByRole('button', { name: text('sourceImage.openAssets') })
    )
    expect(onOpenAssets).toHaveBeenCalledOnce()
    fireEvent.change(
      screen.getByRole('textbox', { name: text('sourceImage.description') }),
      { target: { value: 'discard this draft' } }
    )
    fireEvent.click(
      screen.getByRole('button', { name: text('sourceImage.new') })
    )
    expect(
      screen.getByRole('textbox', { name: text('sourceImage.description') })
    ).toHaveValue('')
    expect(useDemoStore.getState().agentRuns).toEqual([])
  })

  it('keeps multiple Source commerce custom platforms across Run restoration', () => {
    useDemoStore.setState({ activeAgentId: 'dianshangs2' })
    const view = render(
      <SourceImageWorkspace
        agentId='dianshangs2'
        onOpenAssets={() => undefined}
      />
    )
    for (const platform of ['My shop', 'Second shop']) {
      fireEvent.click(
        screen.getByRole('button', { name: text('sourceImage.custom') })
      )
      const input = screen.getByRole('textbox', {
        name: text('sourceImage.customPlatform'),
      })
      fireEvent.change(input, { target: { value: platform } })
      fireEvent.blur(input)
    }
    expect(
      view.container.querySelectorAll('.ptxz-chip.ptxz-xuanzhong')
    ).toHaveLength(2)
    fireEvent.change(
      screen.getByRole('textbox', { name: text('sourceImage.description') }),
      { target: { value: 'Product images' } }
    )
    fireEvent.click(
      screen.getByRole('button', { name: text('sourceImage.start') })
    )
    expect(
      useDemoStore.getState().agentRuns[0]?.settings?.form?.['销售平台']
    ).toEqual(['自定义:My shop', '自定义:Second shop'])
    view.unmount()
    render(
      <SourceImageWorkspace
        agentId='dianshangs2'
        onOpenAssets={() => undefined}
      />
    )
    expect(
      useDemoStore.getState().agentRuns[0]?.settings?.form?.['销售平台']
    ).toHaveLength(2)
  })

  it.each([
    [
      'xiaohongshus2',
      'agent.shengTuS2.huaBu.tabBiJiYuLan',
      '.xhs-phone-ping[data-v-96798053]',
    ],
    [
      'huibens2',
      'agent.shengTuS2.huaBu.tabHuiBenYuLan',
      '.hb-yl-shu[data-v-38882180]',
    ],
    [
      'gongzhonghaos2',
      'agent.shengTuS2.huaBu.tabWenZhangYuLan',
      '.gzh-phone-ping[data-v-7aa7ba88]',
    ],
  ] as const)(
    'renders the Source %s preview and operates its local controls',
    (agentId, tabKey, selector) => {
      useDemoStore.setState({
        activeAgentId: agentId,
        activeAgentRunId: 'preview-run',
        agentRuns: [
          {
            id: 'preview-run',
            agentId,
            input: 'A local illustrated story',
            status: 'complete',
            stage: 2,
            automatic: false,
            createdAt: 1,
            pages: 0,
            fixtureIds: [
              'image-landscape',
              'image-portrait',
              'image-transparent',
            ],
          },
        ],
      })
      const view = render(
        <SourceImageWorkspace
          agentId={agentId}
          onOpenAssets={() => undefined}
        />
      )
      fireEvent.click(screen.getByRole('tab', { name: text(tabKey) }))
      expect(view.container.querySelector(selector)).toBeInTheDocument()
      expect(
        view.container.querySelector('.source-image-public-preview')
      ).not.toBeInTheDocument()
      expect(
        screen.getByRole('button', {
          name: text('agent.shengTuS2.huaBu.xiaZai'),
        })
      ).toHaveAttribute('href', '/llm-demo/fixtures/result-landscape.png')
      if (agentId === 'huibens2') {
        fireEvent.click(
          screen.getByRole('button', {
            name: text('agent.shengTuS2.huiben.yuLan.xiaYiYe'),
          })
        )
        expect(view.container.querySelector('.hb-yl-yema')).toHaveTextContent(
          '2/3'
        )
        expect(
          screen.getByRole('button', {
            name: text('agent.shengTuS2.huaBu.xiaZai'),
          })
        ).toHaveAttribute('href', '/llm-demo/fixtures/result-portrait.jpg')
      } else if (agentId === 'xiaohongshus2') {
        fireEvent.click(
          screen.getByRole('button', {
            name: `${text('sourceImage.preview')} 2`,
          })
        )
        expect(
          view.container.querySelector('.xhs-lunbo-jishu')
        ).toHaveTextContent('2/3')
      } else {
        const themes = within(
          screen.getByRole('group', {
            name: text('agent.shengTuS2.gongzhonghao.paiBanZhuTi.biaoTi'),
          })
        ).getAllByRole('button')
        expect(themes).toHaveLength(6)
        const theme = themes[1]
        if (!theme) throw new Error('Expected Source article theme')
        fireEvent.click(theme)
        expect(theme).toHaveAttribute('aria-pressed', 'true')
        expect(themes[0]).toHaveAttribute('aria-pressed', 'false')
        expect(view.container.querySelector('.gzh-zhengwen')).toHaveStyle({
          background: '#fffaf5',
        })
      }
    }
  )

  it('runs in automatic mode and adds a real image fixture to assets', () => {
    render(
      <SourceImageWorkspace
        agentId='wannengs2'
        onOpenAssets={() => undefined}
      />
    )
    fireEvent.change(
      screen.getByRole('textbox', { name: text('sourceImage.description') }),
      { target: { value: 'Automatic local image' } }
    )
    const settings = screen.getAllByRole('button', {
      name: text('agent.shengTuS2.qiShiYe.sheZhi'),
    })[0]
    if (!settings) throw new Error('Expected Source settings action')
    fireEvent.click(settings)
    fireEvent.click(
      screen.getByRole('switch', { name: text('sourceImage.auto') })
    )
    fireEvent.click(
      screen.getByText(text('agent.shengTuS2.gongGong.guanBi'), {
        selector: 'button',
      })
    )
    fireEvent.click(
      screen.getByRole('button', { name: text('sourceImage.start') })
    )
    expect(useDemoStore.getState().agentRuns[0]).toMatchObject({
      automatic: true,
      status: 'complete',
      pages: 0,
    })
    fireEvent.click(
      screen.getByRole('button', { name: text('sourceImage.save') })
    )
    expect(useDemoStore.getState().assets[0]).toMatchObject({
      kind: 'image',
      source: 'generated',
    })
    expect(useDemoStore.getState().assets[0]?.mime).toMatch(/^image\//)
    expect(useDemoStore.getState().assets[0]?.url).toMatch(
      /^\/llm-demo\/fixtures\/result-/
    )
  })

  it.each([0, 1])(
    'blocks every progression control while a stage %i Run is uploading, then resumes after attachment',
    async (stage) => {
      let release: (() => void) | undefined
      vi.spyOn(assetStore, 'saveAssetBlob').mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            release = resolve
          })
      )
      const OriginalUrl = URL
      class TestUrl extends OriginalUrl {
        static createObjectURL() {
          return 'blob:pending-image'
        }
      }
      vi.stubGlobal('URL', TestUrl)
      useDemoStore.setState({
        activeAgentRunId: 'pending-upload',
        agentRuns: [
          {
            id: 'pending-upload',
            agentId: 'wannengs2',
            input: 'Keep the reference in this Run',
            stage,
            status: 'pending',
            automatic: false,
            createdAt: 1,
            pages: 0,
          },
        ],
      })
      render(
        <SourceImageWorkspace
          agentId='wannengs2'
          onOpenAssets={() => undefined}
        />
      )
      fireEvent.click(
        screen.getByRole('tab', {
          name: text('agent.shengTuS2.huaBu.tabShangChuan'),
        })
      )
      fireEvent.change(screen.getByLabelText(text('sourceImage.upload')), {
        target: {
          files: [new File(['image'], 'pending.png', { type: 'image/png' })],
        },
      })
      await waitFor(() => expect(release).toBeTypeOf('function'))
      fireEvent.click(
        screen.getByRole('tab', {
          name: text('agent.shengTuS2.huaBu.tabFangAn'),
        })
      )
      const action = text(
        stage === 0 ? 'sourceImage.plan' : 'sourceImage.confirm'
      )
      const controls = screen.getAllByRole('button', { name: action })
      expect(controls).toHaveLength(2)
      for (const control of controls) {
        expect(control).toBeDisabled()
        fireEvent.click(control)
      }
      expect(useDemoStore.getState().agentRuns[0]).toMatchObject({
        stage,
        status: 'pending',
      })
      expect(useDemoStore.getState().agentRuns[0]?.fixtureIds ?? []).toEqual([])
      await act(async () => {
        release?.()
        await Promise.resolve()
      })
      await waitFor(() =>
        expect(useDemoStore.getState().agentRuns[0]?.materialIds).toHaveLength(
          1
        )
      )
      expect(useDemoStore.getState().agentRuns[0]).toMatchObject({
        stage: 0,
        status: 'pending',
      })
      const plan = screen.getAllByRole('button', {
        name: text('sourceImage.plan'),
      })[0]
      if (!plan) throw new Error('Expected enabled plan after upload')
      expect(plan).toBeEnabled()
      fireEvent.click(plan)
      const confirm = screen.getAllByRole('button', {
        name: text('sourceImage.confirm'),
      })[0]
      if (!confirm) {
        throw new Error('Expected enabled confirmation after upload')
      }
      expect(confirm).toBeEnabled()
      fireEvent.click(confirm)
      expect(useDemoStore.getState().agentRuns[0]).toMatchObject({
        stage: 2,
        status: 'complete',
      })
      expect(useDemoStore.getState().agentRuns[0]?.materialIds).toHaveLength(1)
      expect(
        useDemoStore.getState().agentRuns[0]?.fixtureIds?.length
      ).toBeGreaterThan(0)
    }
  )

  it('never attaches a late upload to a new draft after the user resets the task', async () => {
    let release: (() => void) | undefined
    vi.spyOn(assetStore, 'saveAssetBlob').mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        })
    )
    const OriginalUrl = URL
    class TestUrl extends OriginalUrl {
      static createObjectURL() {
        return 'blob:late-image'
      }
    }
    vi.stubGlobal('URL', TestUrl)
    render(
      <SourceImageWorkspace
        agentId='wannengs2'
        onOpenAssets={() => undefined}
      />
    )
    fireEvent.change(screen.getByLabelText(text('sourceImage.upload')), {
      target: {
        files: [new File(['image'], 'late.png', { type: 'image/png' })],
      },
    })
    await waitFor(() => expect(release).toBeTypeOf('function'))
    fireEvent.click(
      screen.getByRole('button', { name: text('sourceImage.new') })
    )
    await act(async () => {
      release?.()
      await Promise.resolve()
    })
    await waitFor(() => expect(useDemoStore.getState().assets).toHaveLength(1))
    expect(screen.queryByAltText('late.png')).not.toBeInTheDocument()
    expect(
      screen.getByRole('textbox', { name: text('sourceImage.description') })
    ).toHaveValue('')
  })
})
