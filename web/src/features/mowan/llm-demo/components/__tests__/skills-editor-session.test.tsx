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

import * as skillImport from '../../lib/skill-import'
import { useDemoStore } from '../../store'
import { SkillsDialog } from '../SkillsDialog'

const NativeReader = globalThis.FileReader
const readers: DeferredReader[] = []
class DeferredReader extends NativeReader {
  override readAsDataURL(_blob: Blob) {
    readers.push(this)
  }
  finish(result: string) {
    Object.defineProperty(this, 'result', { value: result, configurable: true })
    this.dispatchEvent(new ProgressEvent('load'))
  }
}
function editor() {
  const element = document.querySelector<HTMLElement>(
    '.skill-editor-fullscreen'
  )
  if (!element) throw new Error('Expected the skill editor')
  return element
}
function field(label: string) {
  const element = editor().querySelector<
    HTMLInputElement | HTMLTextAreaElement
  >(`[aria-label="${label}"]`)
  if (!element) throw new Error(`Expected field ${label}`)
  return element
}
function enter(name: string) {
  fireEvent.change(field('技能名称'), { target: { value: name } })
  fireEvent.change(field('技能内容'), { target: { value: `${name}正文` } })
}
function pickAvatar() {
  const input = editor().querySelector<HTMLInputElement>(
    'input[accept="image/*"]'
  )
  if (!input) throw new Error('Expected the avatar input')
  fireEvent.change(input, {
    target: {
      files: [new File(['image'], 'avatar.png', { type: 'image/png' })],
    },
  })
}
function create() {
  fireEvent.click(screen.getByRole('button', { name: '创建技能' }))
}

beforeEach(() => {
  localStorage.clear()
  useDemoStore.getState().resetDemo()
  useDemoStore.setState({ language: 'zhCN' })
  readers.length = 0
  vi.stubGlobal('FileReader', DeferredReader)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('skill editor session boundaries', () => {
  it('removes the shared centered-dialog translation from the full-screen editor', () => {
    render(<SkillsDialog open onOpenChange={() => undefined} />)
    create()
    expect(editor().classList.contains('-translate-x-1/2')).toBe(false)
    expect(editor().classList.contains('-translate-y-1/2')).toBe(false)
    expect(editor().classList.contains('translate-x-0')).toBe(true)
    expect(editor().classList.contains('translate-y-0')).toBe(true)
  })

  it('keeps current edits during avatar reads and rejects a previous editor session avatar', async () => {
    render(<SkillsDialog open onOpenChange={() => undefined} />)
    create()
    enter('旧技能')
    pickAvatar()
    fireEvent.click(
      within(editor()).getByRole('button', { name: '取消', hidden: true })
    )
    create()
    enter('新技能')
    act(() => readers[0].finish('data:image/png;base64,OLD'))
    expect(field('技能名称').value).toBe('新技能')
    expect(editor().querySelector('.skill-avatar-preview')).toBeNull()
    pickAvatar()
    enter('继续编辑')
    act(() => readers[1].finish('data:image/png;base64,NEW'))
    expect(field('技能名称').value).toBe('继续编辑')
    expect(field('技能内容').value).toBe('继续编辑正文')
    expect(
      editor().querySelector('img.skill-avatar-preview')?.getAttribute('src')
    ).toBe('data:image/png;base64,NEW')
  })

  it('ignores an old import rejection and resets loading when opening another editor', async () => {
    let rejectRead: (error: Error) => void = () => undefined
    vi.spyOn(skillImport, 'readSkillFile').mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectRead = reject
        })
    )
    render(<SkillsDialog open onOpenChange={() => undefined} />)
    create()
    enter('旧导入')
    const input = editor().querySelector<HTMLInputElement>(
      '#skill-import-input'
    )
    if (!input) throw new Error('Expected import input')
    fireEvent.change(input, {
      target: {
        files: [new File(['body'], 'skill.md', { type: 'text/markdown' })],
      },
    })
    fireEvent.click(
      within(editor()).getByRole('button', { name: '取消', hidden: true })
    )
    create()
    enter('新会话')
    expect(editor().textContent).not.toContain('加载中')
    await act(async () => rejectRead(new Error('old-reader-error')))
    expect(editor().textContent).not.toContain('old-reader-error')
    expect(field('技能名称').value).toBe('新会话')
  })

  it('allows focus in the native nested editor and discards Escape from its header', async () => {
    render(<SkillsDialog open onOpenChange={() => undefined} />)
    create()
    enter('不应保存')
    const headerAction = editor().querySelector<HTMLButtonElement>(
      '.skill-editor-head button'
    )
    if (!headerAction) throw new Error('Expected editor header action')
    headerAction.focus()
    await waitFor(() => expect(document.activeElement).toBe(headerAction))
    fireEvent.keyDown(headerAction, { key: 'Escape' })
    await waitFor(() =>
      expect(document.querySelector('.skill-editor-fullscreen')).toBeNull()
    )
    expect(useDemoStore.getState().customSkills).toHaveLength(0)
    expect(screen.getByRole('dialog', { name: '技能广场' })).toBeTruthy()
  })

  it('shows the nine captured skill icons and distinct observed usage counts', () => {
    render(<SkillsDialog open onOpenChange={() => undefined} />)
    expect(screen.getByRole('button', { name: '全能写作大师' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '故事小说创作' })).toBeTruthy()
    const icons = document.querySelectorAll('.jngc-card-avatar img')
    expect(icons.length).toBeGreaterThanOrEqual(9)
    expect(
      new Set([...icons].slice(0, 9).map((icon) => icon.getAttribute('src')))
        .size
    ).toBe(9)
    expect(screen.getByText('已使用 15323 次')).toBeTruthy()
    expect(screen.getByText('已使用 48059 次')).toBeTruthy()
    expect(document.querySelector('.jngc-explain-divider')).toBeTruthy()
  })
})
