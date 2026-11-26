import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  translate,
  type DemoLanguage,
  type MessageKey,
} from '../../i18n/messages'
import { useDemoStore } from '../../store'
import type { MediaTask } from '../../types'
import { TaskPanel } from '../TaskPanel'

// Earlier unknown-candidate work assumed image/video material kinds were
// separate reference methods. Source later showed only 全能参考 and
// 延长视频, so those kinds stay task metadata and never become menu options.
const baseTask = (id: string, prompt: string): MediaTask => ({
  id,
  category: 'video',
  modelId: 'video-009',
  modelName: 'SD 2.5 满血版',
  prompt,
  status: 'succeeded',
  progress: 100,
  createdAt: 1_700_000_000_000,
  params: {
    mode: '全能参考',
    duration: '5秒',
    aspect: '自适应',
    resolution: '720p',
    count: '1条',
  },
  materials: [],
  attempts: [],
  activeAttempt: 0,
  charged: true,
})

const imageTask = {
  ...baseTask('task-image', '图像参考任务'),
  referenceMethod: 'reference' as const,
  materials: [
    {
      id: 'image-ref',
      name: 'image.png',
      mime: 'image/png',
      size: 10,
      kind: 'image' as const,
      url: '',
    },
  ],
}

const videoTask = {
  ...baseTask('task-video', '视频参考任务'),
  referenceMethod: 'reference' as const,
  materials: [
    {
      id: 'video-ref',
      name: 'video.mp4',
      mime: 'video/mp4',
      size: 10,
      kind: 'video' as const,
      url: '',
    },
  ],
}

const extendTask = {
  ...baseTask('task-extend', '延长视频任务'),
  referenceMethod: 'extend' as const,
  params: { ...baseTask('task-extend-base', '').params, mode: '视频续写' },
  materials: videoTask.materials,
}

const legacyUnknownTask = {
  ...baseTask('task-unknown-method', '旧任务未知方法'),
  params: { duration: '5秒', count: '1条' },
  referenceMethod: undefined,
  materials: [],
}

const textTask = {
  ...baseTask('task-text', '纯文生任务'),
  referenceMethod: 'none' as const,
  params: { ...baseTask('task-text-base', '').params, mode: '自动' },
  materials: [],
}

const searchTasks = [
  { ...baseTask('task-on', '联网开启任务'), webSearch: true },
  { ...baseTask('task-off', '联网关闭任务'), webSearch: false },
  { ...baseTask('task-unknown', '历史未知任务') },
]

const t = (key: MessageKey, language: DemoLanguage = 'zhCN') =>
  translate(key, language)

function renderPanel(tasks: MediaTask[], language: DemoLanguage = 'zhCN') {
  useDemoStore.setState({
    activeModelId: 'video-009',
    language,
    tasks,
  })
  return render(
    <TaskPanel open onOpenChange={() => undefined} activeModelId='video-009' />
  )
}

async function chooseOption(
  user: ReturnType<typeof userEvent.setup>,
  triggerName: string,
  optionName: string
) {
  await user.click(screen.getByRole('combobox', { name: triggerName }))
  await user.click(await screen.findByRole('option', { name: optionName }))
}

describe('TaskPanel reference and web-search filters', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
  })

  afterEach(() => {
    cleanup()
    localStorage.clear()
  })

  it('keeps universal reference and extension mutually exclusive', async () => {
    renderPanel([imageTask, videoTask, extendTask, legacyUnknownTask])
    const user = userEvent.setup()

    await chooseOption(user, t('task.allReference'), t('task.methodReference'))
    expect(screen.getByText('图像参考任务')).toBeInTheDocument()
    expect(screen.getByText('视频参考任务')).toBeInTheDocument()
    expect(screen.queryByText('延长视频任务')).not.toBeInTheDocument()
    expect(screen.queryByText('旧任务未知方法')).not.toBeInTheDocument()

    await chooseOption(user, t('task.allReference'), t('task.methodExtend'))
    expect(screen.getByText('延长视频任务')).toBeInTheDocument()
    expect(screen.queryByText('图像参考任务')).not.toBeInTheDocument()
    expect(screen.queryByText('视频参考任务')).not.toBeInTheDocument()
    expect(screen.queryByText('旧任务未知方法')).not.toBeInTheDocument()
  })

  it('keeps text tasks out of reference methods and shows them under all', async () => {
    renderPanel([textTask, legacyUnknownTask])
    const user = userEvent.setup()

    expect(screen.getByText('纯文生任务')).toBeInTheDocument()
    expect(screen.getByText('旧任务未知方法')).toBeInTheDocument()

    await chooseOption(user, t('task.allReference'), t('task.methodReference'))
    expect(screen.queryByText('纯文生任务')).not.toBeInTheDocument()
    expect(screen.queryByText('旧任务未知方法')).not.toBeInTheDocument()
  })

  it('keeps on, off and unknown web-search states distinct', async () => {
    renderPanel(searchTasks)
    const user = userEvent.setup()

    await chooseOption(user, t('task.allWebSearch'), t('task.searchOn'))
    expect(screen.getByText('联网开启任务')).toBeInTheDocument()
    expect(screen.queryByText('联网关闭任务')).not.toBeInTheDocument()
    expect(screen.queryByText('历史未知任务')).not.toBeInTheDocument()

    await chooseOption(user, t('task.allWebSearch'), t('task.searchOff'))
    expect(screen.getByText('联网关闭任务')).toBeInTheDocument()
    expect(screen.queryByText('联网开启任务')).not.toBeInTheDocument()
    expect(screen.queryByText('历史未知任务')).not.toBeInTheDocument()
  })

  it('opens a real menu and returns focus to its trigger on Escape', async () => {
    renderPanel([imageTask])
    const user = userEvent.setup()
    const trigger = screen.getByRole('combobox', {
      name: t('task.allReference'),
    })

    await user.click(trigger)
    expect(
      await screen.findByRole('option', { name: t('task.methodReference') })
    ).toBeVisible()

    await user.keyboard('{Escape}')
    expect(
      screen.queryByRole('option', { name: t('task.methodReference') })
    ).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('keeps only one filter menu open at a time', async () => {
    renderPanel([imageTask])
    const user = userEvent.setup()

    await user.click(
      screen.getByRole('combobox', { name: t('task.allReference') })
    )
    await user.click(
      screen.getByRole('combobox', { name: t('task.allWebSearch') })
    )

    expect(screen.getAllByRole('listbox')).toHaveLength(1)
    expect(
      screen.getByRole('option', { name: t('task.searchOn') })
    ).toBeVisible()
  })

  it('combines filters and resets a zero-result view', async () => {
    renderPanel([imageTask, videoTask, extendTask])
    const user = userEvent.setup()
    await chooseOption(user, t('task.allReference'), t('task.methodReference'))
    const date = document.querySelector<HTMLInputElement>('input[type="date"]')
    expect(date).not.toBeNull()
    fireEvent.change(date as HTMLInputElement, {
      target: { value: '2099-01-01' },
    })
    expect(screen.getByText(t('task.noMatch'))).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: t('task.resetFilters') })
    )
    expect(screen.getByText('图像参考任务')).toBeInTheDocument()
    expect(screen.getByText('视频参考任务')).toBeInTheDocument()
    expect(screen.getByText('延长视频任务')).toBeInTheDocument()
  })

  it('uses localized option and count labels in every demo language', async () => {
    const languages: DemoLanguage[] = [
      'en',
      'zhCN',
      'zhTW',
      'fr',
      'ru',
      'ja',
      'vi',
    ]
    const user = userEvent.setup()
    for (const language of languages) {
      cleanup()
      renderPanel([imageTask], language)
      await user.click(
        screen.getByRole('combobox', {
          name: t('task.allReference', language),
        })
      )
      const listbox = await screen.findByRole('listbox')
      const options = within(listbox).getAllByRole('option')
      expect(options.map((option) => option.textContent)).toEqual([
        t('task.allReference', language),
        t('task.methodReference', language),
        t('task.methodExtend', language),
      ])
      await user.keyboard('{Escape}')
      expect(document.querySelector('.task-row-meta')?.textContent).toContain(
        t('task.countOne', language)
      )
      if (language !== 'zhCN' && language !== 'zhTW') {
        expect(screen.queryByText('1条')).not.toBeInTheDocument()
      }
    }
  })
})
