import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DemoApp } from '../../DemoApp'
import { useDemoStore } from '../../store'
import { Sidebar } from '../Sidebar'
import { TopActionMenu, type TopMenuModalKind } from '../top-menu/TopActionMenu'
import { TopMenuModals } from '../top-menu/TopMenuModals'

describe('top-right action menu and 9 specified features', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
    useDemoStore.setState({ language: 'zhCN' })
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('renders only the 9 authorized menu items across Account and Support sections', () => {
    const onOpenModal = vi.fn()
    render(<TopActionMenu onOpenModal={onOpenModal} />)

    fireEvent.click(screen.getByRole('button', { name: '更多操作' }))

    const expected = [
      '个人中心',
      '登录设备管理',
      '开启隐私模式',
      '外观主题',
      '联系客服',
      '用户手册',
      '站内消息',
      '客服投诉',
      '意见反馈',
    ]
    for (const label of expected) {
      expect(document.body.textContent).toContain(label)
    }

    const excluded = [
      '隐藏桌宠',
      '每日签到',
      '价格查询',
      'API 文档',
      '下载客户端',
      '商务合作',
    ]
    for (const label of excluded) {
      expect(document.body.textContent).not.toContain(label)
    }
  })

  it('toggles privacy mode and masks sidebar user info', () => {
    render(
      <>
        <Sidebar
          compact={false}
          onToggleCompact={() => undefined}
          mobileOpen={false}
          onCloseMobile={() => undefined}
          onOpenPanel={() => undefined}
          onOpenModelPicker={() => undefined}
        />
        <TopActionMenu onOpenModal={() => undefined} />
      </>
    )

    expect(document.body.textContent).toContain('本地演示用户')
    expect(document.body.textContent).toContain('⚡ 10.24')

    fireEvent.click(screen.getByRole('button', { name: '更多操作' }))
    fireEvent.click(screen.getByRole('button', { name: /开启隐私模式/ }))

    expect(useDemoStore.getState().privacyMode).toBe(true)
    expect(document.body.textContent).toContain('🔒••••')
    expect(document.body.textContent).toContain('⚡ 🔒••••')
  })

  it('switches appearance theme presets and custom background colors', () => {
    render(<TopActionMenu onOpenModal={() => undefined} />)

    fireEvent.click(screen.getByRole('button', { name: '更多操作' }))
    fireEvent.click(screen.getByRole('button', { name: /外观主题/ }))

    fireEvent.click(screen.getByRole('option', { name: '淡绿' }))
    expect(useDemoStore.getState().appearanceTheme).toBe('mint')

    fireEvent.click(screen.getByRole('button', { name: '#f7f1e1' }))
    expect(useDemoStore.getState().customBgColor).toBe('#f7f1e1')
  })

  it('applies exact data-theme, data-tint, and --tint-page attributes across presets and custom colors', () => {
    render(<DemoApp />)
    const root = document.documentElement

    expect(root.getAttribute('data-theme')).toBe('dark')
    expect(root.getAttribute('data-tint')).toBeNull()

    act(() => {
      useDemoStore.getState().setAppearanceTheme('mint')
    })
    expect(root.getAttribute('data-theme')).toBe('light')
    expect(root.getAttribute('data-tint')).toBe('green')

    act(() => {
      useDemoStore.getState().setAppearanceTheme('sky')
    })
    expect(root.getAttribute('data-theme')).toBe('light')
    expect(root.getAttribute('data-tint')).toBe('blue')

    act(() => {
      useDemoStore.getState().setCustomBgColor('#fbe9ee')
    })
    expect(root.getAttribute('data-theme')).toBe('light')
    expect(root.getAttribute('data-tint')).toBe('custom')
    expect(root.style.getPropertyValue('--tint-page')).toBe('#fbe9ee')

    act(() => {
      useDemoStore.getState().setCustomBgColor('#111827')
    })
    expect(root.getAttribute('data-theme')).toBe('dark')
    expect(root.getAttribute('data-tint')).toBeNull()
    expect(root.style.getPropertyValue('--mowan-custom-bg')).toBe('#111827')
  })

  it('validates complaint length, submits feedback into local history, and signs out non-current devices', () => {
    let active: TopMenuModalKind | null = 'complaint'
    const { rerender } = render(
      <TopMenuModals
        activeModal={active}
        onClose={() => {
          active = null
        }}
        onSwitchModal={(next) => {
          active = next
        }}
      />
    )

    // Complaint requires >= 10 chars
    fireEvent.click(screen.getByRole('button', { name: '提交投诉' }))
    expect(screen.getByRole('alert').textContent).toContain('10')

    fireEvent.change(screen.getByLabelText('投诉内容'), {
      target: {
        value: '这是一条超过十个字的本地演示投诉记录，用于测试提交流程。',
      },
    })
    fireEvent.click(screen.getByRole('button', { name: '提交投诉' }))
    expect(useDemoStore.getState().complaints).toHaveLength(1)

    // Feedback submission writes to local history
    rerender(
      <TopMenuModals
        activeModal='feedback'
        onClose={() => undefined}
        onSwitchModal={() => undefined}
      />
    )
    const beforeCount = useDemoStore.getState().feedbacks.length
    fireEvent.change(screen.getByLabelText(/标题/), {
      target: { value: '新增快捷指令建议' },
    })
    fireEvent.click(screen.getByRole('button', { name: '提交反馈' }))
    expect(useDemoStore.getState().feedbacks).toHaveLength(beforeCount + 1)

    // Devices kick removes non-current device locally
    rerender(
      <TopMenuModals
        activeModal='devices'
        onClose={() => undefined}
        onSwitchModal={() => undefined}
      />
    )
    const initialDevices = useDemoStore.getState().loginDevices.length
    const kickButtons = screen.getAllByRole('button', { name: '下线设备' })
    expect(kickButtons.length).toBeGreaterThan(0)
    act(() => {
      fireEvent.click(kickButtons[0])
    })
    expect(useDemoStore.getState().loginDevices).toHaveLength(
      initialDevices - 1
    )
  })
})
