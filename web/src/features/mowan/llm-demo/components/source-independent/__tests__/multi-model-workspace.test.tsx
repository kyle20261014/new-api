import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MODELS } from '../../../data/catalog'
import { SKILLS } from '../../../data/skills'
import {
  independentInitial,
  isSourceIndependentSnapshot,
  type SourceIndependentSnapshot,
} from '../../../data/source-independent-state'
import { translate } from '../../../i18n/messages'
import { useDemoStore } from '../../../store'
import {
  multiModelContext,
  multiModelSkillIds,
  multiModelStatus,
} from '../multi-model-helpers'
import { MultiModelWorkspace } from '../multi-model-workspace'

const models = MODELS.filter((model) => model.category === 'chat')
const config = 'chat.multiModel.moXingXuanZe.moXingXuanZe.'
const hero = 'chat.multiModel.xinDuiHua.xinDuiHua.'
const generate = vi.fn()
const history = vi.fn()
const label = (key: Parameters<typeof translate>[0]) =>
  translate(key, useDemoStore.getState().language)
function live(): SourceIndependentSnapshot {
  const state = useDemoStore.getState()
  const snapshot = state.agentRuns.find(
    (run) => run.id === state.activeAgentRunId
  )?.independent
  if (!isSourceIndependentSnapshot(snapshot)) {
    throw new Error('Expected real persisted family snapshot')
  }
  return snapshot
}
function Harness() {
  const run = useDemoStore((store) =>
    store.agentRuns.find((item) => item.id === store.activeAgentRunId)
  )
  if (!run || !isSourceIndependentSnapshot(run.independent)) {
    throw new Error('Missing family run')
  }
  return (
    <MultiModelWorkspace
      id='duomoxing'
      state={run.independent}
      runStatus={run.status}
      materials={run.independent.materials}
      patch={(patch) =>
        useDemoStore
          .getState()
          .updateAgentRun(run.id, { independent: { ...live(), ...patch } })
      }
      field={(key, value) =>
        useDemoStore.getState().updateAgentRun(run.id, {
          independent: { ...live(), form: { ...live().form, [key]: value } },
        })
      }
      onRequestGenerate={generate}
      onOpenHistory={history}
    />
  )
}
function configuration() {
  const trigger = screen.getAllByRole('button', {
    name: label(`${config}configureMultiModelAnswers`),
  })[0]
  if (!trigger) throw new Error('Expected real model configuration trigger')
  fireEvent.click(trigger)
  return screen.getByRole('dialog', {
    name: label(`${config}configureMultiModelAnswers`),
  })
}
const original = useDemoStore.getState()
beforeEach(() => {
  cleanup()
  localStorage.clear()
  generate.mockReset()
  history.mockReset()
  useDemoStore.setState({
    language: 'en',
    agentRuns: [],
    activeAgentRunId: null,
    installedSkillIds: SKILLS.slice(0, 3).map((skill) => skill.id),
    customSkills: [],
    selectedSkillIds: [],
    residentSkillId: null,
    channelId: null,
    channelStrategy: 'auto',
  })
  useDemoStore.getState().addAgentRun({
    id: 'multi-run',
    agentId: 'duomoxing',
    input: '',
    stage: 0,
    status: 'complete',
    automatic: false,
    createdAt: 1,
    pages: 0,
    independent: independentInitial('duomoxing'),
  })
  useDemoStore.setState({ activeAgentRunId: 'multi-run' })
})
afterEach(() => {
  cleanup()
  useDemoStore.setState(original)
  localStorage.clear()
})

describe('Source multi-model family', () => {
  it('bounds answer models at two to five and commits the optional summary only on confirm', () => {
    render(<Harness />)
    const dialog = configuration()
    const remove = within(dialog).getAllByRole('button', {
      name: /^Remove /,
    })[0]
    if (!remove) throw new Error('Expected selected Source model')
    fireEvent.click(remove)
    for (const button of within(dialog).getAllByRole('button', {
      name: /^Remove /,
    })) {
      expect(button).toBeDisabled()
    }
    expect(live().models).toHaveLength(3)
    for (let index = 0; index < 3; index++) {
      fireEvent.click(
        within(dialog).getByRole('button', {
          name: label(`${config}addAnswerModel`),
        })
      )
      const picker = screen.getByRole('dialog', {
        name: label(`${config}chooseAnswerModel`),
      })
      const pick = within(picker)
        .getAllByRole('button')
        .find((button) => button.classList.contains('model-option'))
      if (!pick) throw new Error('Expected unselected model')
      fireEvent.click(pick)
    }
    expect(
      within(dialog).getByRole('button', {
        name: label(`${config}addAnswerModel`),
      })
    ).toBeDisabled()
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: label(`${config}selectSummaryModelOptional`),
      })
    )
    const summaryPicker = screen.getByRole('dialog', {
      name: label(`${config}selectSummaryModel`),
    })
    const choice = within(summaryPicker)
      .getAllByRole('button')
      .find((button) => button.classList.contains('model-option'))
    if (!choice) throw new Error('Expected optional summary model')
    fireEvent.click(choice)
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: label(`${config}confirmConfig`),
      })
    )
    expect(live().models).toHaveLength(5)
    expect(new Set(live().models).size).toBe(5)
    expect(live().form.summary).toBe(true)
    expect(live().form.summaryModel).toBe(models[0]?.id)
    const restored = structuredClone(live())
    expect(isSourceIndependentSnapshot(restored)).toBe(true)
    expect(restored.models).toEqual(live().models)
  })

  it('cancels a model draft without touching the family or the ordinary-chat model', () => {
    render(<Harness />)
    const modelId = useDemoStore.getState().activeModelId
    const before = [...live().models]
    const dialog = configuration()
    const remove = within(dialog).getAllByRole('button', {
      name: /^Remove /,
    })[0]
    if (!remove) throw new Error('Expected removable model')
    fireEvent.click(remove)
    fireEvent.click(
      within(dialog).getByRole('button', { name: label('common.close') })
    )
    expect(live().models).toEqual(before)
    expect(useDemoStore.getState().activeModelId).toBe(modelId)
  })

  it('stores one global role, skills and strategy in the family without modifying ordinary-chat settings', () => {
    const skill = SKILLS[0]
    if (!skill) throw new Error('Expected real project skill catalog')
    render(<Harness />)
    const trigger = screen.getAllByRole('button', {
      name: label('chat.jiNengGuangChang.anNiu'),
    })[0]
    if (!trigger) throw new Error('Expected real Source global skill trigger')
    fireEvent.click(trigger)
    const dialog = screen.getByRole('dialog', {
      name: label('chat.jiNengGuangChang.anNiu'),
    })
    fireEvent.change(
      within(dialog).getByRole('combobox', { name: label('multi.role') }),
      { target: { value: skill.id } }
    )
    fireEvent.click(within(dialog).getByRole('button', { name: skill.name }))
    fireEvent.click(
      within(dialog).getByText(label('common.close'), { selector: 'button' })
    )
    fireEvent.change(
      screen.getByRole('combobox', { name: label('multi.channel') }),
      { target: { value: 'smart_speed' } }
    )
    expect(multiModelContext(live())).toEqual({
      roleId: skill.id,
      skillIds: [skill.id],
      channelId: 'smart_speed',
    })
    expect(useDemoStore.getState().selectedSkillIds).toEqual([])
    expect(useDemoStore.getState().residentSkillId).toBeNull()
    expect(useDemoStore.getState().channelStrategy).toBe('auto')
    act(() => useDemoStore.setState({ language: 'zhTW' }))
    expect(
      screen.getByRole('combobox', { name: label('multi.channel') })
    ).toHaveValue('smart_speed')
  })

  it('rejects an empty question and blocks duplicate sends while the shared run is pending', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: label('chat.send') }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      label('chat.chat.messageEmptyContent')
    )
    expect(generate).not.toHaveBeenCalled()
    fireEvent.change(
      screen.getByRole('textbox', { name: label('ind.question') }),
      { target: { value: 'Compare storage designs' } }
    )
    fireEvent.keyDown(
      screen.getByRole('textbox', { name: label('ind.question') }),
      { key: 'Enter' }
    )
    expect(generate).toHaveBeenCalledTimes(1)
    act(() =>
      useDemoStore.getState().updateAgentRun('multi-run', { status: 'pending' })
    )
    expect(
      screen.getByRole('button', { name: label('chat.send') })
    ).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: label('chat.send') }))
    fireEvent.keyDown(
      screen.getByRole('textbox', { name: label('ind.question') }),
      { key: 'Enter' }
    )
    expect(generate).toHaveBeenCalledTimes(1)
  })

  it('keeps saved answer model identity when future model choices change and restores all outputs', async () => {
    const outputs = live().models.map((id) => ({
      id: `answer-${id}`,
      kind: 'text' as const,
      modelId: id,
      text: `Local answer from ${id}\nTwo lines`,
    }))
    const first = models[0]
    if (!first) throw new Error('Expected project chat model')
    act(() =>
      useDemoStore.getState().updateAgentRun('multi-run', {
        independent: {
          ...live(),
          form: {
            ...live().form,
            prompt: 'Persist this question',
            summary: true,
            summaryModel: first.id,
          },
          outputs: [
            ...outputs,
            {
              id: 'summary',
              kind: 'text',
              modelId: first.id,
              text: 'Local synthesis',
            },
          ],
        },
      })
    )
    const view = render(<Harness />)
    expect(
      screen
        .getByRole('article', { name: first.name })
        .querySelector('.answer-content')?.textContent
    ).toBe(outputs[0]?.text)
    expect(
      screen.getByRole('region', {
        name: label('chat.multiModel.duiHuaQu.zongJieQu.comprehensiveSummary'),
      })
    ).toHaveTextContent('Local synthesis')
    expect(
      view.container.querySelector('.models-answer-row[data-v-0a63ca35]')
    ).toHaveStyle({ gridTemplateColumns: 'repeat(3, 1fr)' })
    act(() =>
      useDemoStore.getState().updateAgentRun('multi-run', {
        independent: {
          ...live(),
          models: models.slice(3, 5).map((model) => model.id),
        },
      })
    )
    expect(
      screen.getByRole('article', { name: first.name })
    ).toBeInTheDocument()
    const storageName = useDemoStore.persist.getOptions().name
    if (!storageName) {
      throw new Error('Expected the configured demo persistence key')
    }
    const persisted = localStorage.getItem(storageName)
    expect(persisted).toContain('multi-run')
    view.unmount()
    act(() => useDemoStore.setState({ agentRuns: [], activeAgentRunId: null }))
    if (!persisted) throw new Error('Expected real store persistence')
    localStorage.setItem(storageName, persisted)
    await act(async () => {
      await useDemoStore.persist.rehydrate()
    })
    render(<Harness />)
    expect(screen.getByRole('article', { name: first.name })).toHaveTextContent(
      'Two lines'
    )
  })

  it('shows the real Source welcome and uses quick examples to populate the shared question', () => {
    const state = independentInitial('duomoxing')
    const field = vi.fn()
    const view = render(
      <MultiModelWorkspace
        id='duomoxing'
        state={state}
        materials={[]}
        patch={vi.fn()}
        field={field}
        onRequestGenerate={generate}
      />
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      label(`${hero}multiModelCollaboration2`)
    )
    expect(
      view.container.querySelectorAll('.feature-item[data-v-cf3026ac]')
    ).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: /In-depth analysis/i }))
    expect(field).toHaveBeenCalledWith(
      'prompt',
      label(`${hero}analyzeTheImpactOfArtificialIntelligenceOnTheJob`)
    )
    expect(
      screen.getByRole('button', {
        name: label('chat.multiModel.chatDuo.accessories'),
      })
    ).toBeDisabled()
  })

  it('rejects malformed skill storage and bounds unique skill identifiers', () => {
    expect(multiModelSkillIds('{broken')).toEqual([])
    expect(multiModelSkillIds('{"x":1}')).toEqual([])
    expect(multiModelSkillIds('["a","a",1,null,"b"]')).toEqual(['a', 'b'])
    expect(
      multiModelSkillIds(
        JSON.stringify(
          Array.from({ length: 40 }, (_, index) => `skill-${index}`)
        )
      )
    ).toHaveLength(30)
    expect(multiModelStatus(undefined, 'complete')).toBe('error')
    expect(multiModelStatus(undefined, 'pending')).toBe('pending')
    expect(
      multiModelStatus({ id: 'x', kind: 'text', text: 'saved' }, 'error')
    ).toBe('completed')
  })

  it('disables an already-open model draft and global skill settings when the shared run becomes pending', () => {
    render(<Harness />)
    const dialog = configuration()
    act(() =>
      useDemoStore.getState().updateAgentRun('multi-run', { status: 'pending' })
    )
    expect(
      within(dialog).getByRole('button', {
        name: label(`${config}confirmConfig`),
      })
    ).toBeDisabled()
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: label(`${config}confirmConfig`),
      })
    )
    expect(live().models).toHaveLength(3)
    fireEvent.click(
      within(dialog).getByRole('button', { name: label('common.close') })
    )
    act(() =>
      useDemoStore
        .getState()
        .updateAgentRun('multi-run', { status: 'complete' })
    )
    const trigger = screen.getAllByRole('button', {
      name: label('chat.jiNengGuangChang.anNiu'),
    })[0]
    if (!trigger) throw new Error('Expected real skill trigger')
    fireEvent.click(trigger)
    const skillDialog = screen.getByRole('dialog', {
      name: label('chat.jiNengGuangChang.anNiu'),
    })
    act(() =>
      useDemoStore.getState().updateAgentRun('multi-run', { status: 'pending' })
    )
    expect(
      within(skillDialog).getByRole('combobox', { name: label('multi.role') })
    ).toBeDisabled()
    for (const skill of SKILLS.slice(0, 3)) {
      expect(
        within(skillDialog).getByRole('button', { name: skill.name })
      ).toBeDisabled()
    }
  })

  it('does not invent a waiting summary for a completed old answer after future configuration enables summary', () => {
    const model = models[0]
    if (!model) throw new Error('Expected real catalog model')
    act(() =>
      useDemoStore.getState().updateAgentRun('multi-run', {
        independent: {
          ...live(),
          form: { ...live().form, summary: true, summaryModel: model.id },
          outputs: [
            {
              id: 'answer',
              kind: 'text',
              modelId: model.id,
              text: 'Saved answer',
            },
          ],
        },
      })
    )
    render(<Harness />)
    expect(
      screen.queryByRole('region', {
        name: label('chat.multiModel.duiHuaQu.zongJieQu.comprehensiveSummary'),
      })
    ).not.toBeInTheDocument()
  })

  it('uses Source modal scopes, real filled send path and all three configuration footer states', () => {
    const invalid = { ...live(), models: [models[0]?.id ?? 'missing'] }
    act(() =>
      useDemoStore
        .getState()
        .updateAgentRun('multi-run', { independent: invalid })
    )
    const view = render(<Harness />)
    const send = screen
      .getByRole('button', { name: label('chat.send') })
      .querySelector('svg path')
    expect(send).toHaveAttribute('fill', '#ffffff')
    expect(send?.getAttribute('d')).toMatch(/^M12\.002 3c/)
    const dialog = configuration()
    expect(dialog).toHaveClass('modal-container')
    expect(dialog).toHaveAttribute('data-v-e1d7eebe')
    expect(
      document.querySelector('.modal-overlay[data-v-e1d7eebe]')
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('status')).toHaveClass('is-error')
    expect(dialog.querySelector('.footer-tip svg path')).toHaveAttribute(
      'd',
      'M12 8V12M12 16H12.01'
    )
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: label(`${config}addAnswerModel`),
      })
    )
    const picker = screen.getByRole('dialog', {
      name: label(`${config}chooseAnswerModel`),
    })
    const choice = picker.querySelector('button.model-option')
    if (!choice) throw new Error('Expected catalog answer option')
    fireEvent.click(choice)
    expect(within(dialog).getByRole('status')).toHaveClass('is-optional')
    expect(dialog.querySelector('.footer-tip svg path')).toHaveAttribute(
      'd',
      'M12 8V13M12 17H12.01'
    )
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: label(`${config}selectSummaryModelOptional`),
      })
    )
    const summaryPicker = screen.getByRole('dialog', {
      name: label(`${config}selectSummaryModel`),
    })
    const summaryChoice = summaryPicker.querySelector('button.model-option')
    if (!summaryChoice) throw new Error('Expected catalog summary option')
    fireEvent.click(summaryChoice)
    expect(within(dialog).getByRole('status')).not.toHaveClass('is-optional')
    expect(dialog.querySelector('.footer-tip svg path')).toHaveAttribute(
      'd',
      'M5 12L10 17L19 7'
    )
    expect(dialog.querySelector('.remove-btn svg')).toHaveAttribute(
      'width',
      '14'
    )
    expect(dialog.querySelector('.remove-btn svg path')).toHaveAttribute(
      'data-v-e1d7eebe'
    )
    expect(
      view.container.querySelector('.multi-compact-actions')
    ).not.toBeInTheDocument()
  })

  it('closes only the nested Source picker with Escape, returns focus and rolls back the outer draft', async () => {
    render(<Harness />)
    const before = [...live().models]
    const dialog = configuration()
    const add = within(dialog).getByRole('button', {
      name: label(`${config}addAnswerModel`),
    })
    add.focus()
    fireEvent.click(add)
    const picker = screen.getByRole('dialog', {
      name: label(`${config}chooseAnswerModel`),
    })
    expect(picker).toHaveClass('picker-container')
    expect(
      document.querySelector('.picker-overlay[data-v-e1d7eebe]')
    ).toBeInTheDocument()
    fireEvent.keyDown(picker, { key: 'Escape' })
    await act(async () => {
      await Promise.resolve()
    })
    expect(
      screen.queryByRole('dialog', {
        name: label(`${config}chooseAnswerModel`),
      })
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('dialog', {
        name: label(`${config}configureMultiModelAnswers`),
      })
    ).toBeInTheDocument()
    expect(add).toHaveFocus()
    const remove = within(dialog).getAllByRole('button', {
      name: /^Remove /,
    })[0]
    if (!remove) throw new Error('Expected removable answer')
    fireEvent.click(remove)
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(
      screen.queryByRole('dialog', {
        name: label(`${config}configureMultiModelAnswers`),
      })
    ).not.toBeInTheDocument()
    expect(live().models).toEqual(before)
  })

  it('connects all four Source mobile actions to history, saved message navigation and global settings', () => {
    const first = models[0]
    if (!first) throw new Error('Expected real model')
    act(() =>
      useDemoStore.getState().updateAgentRun('multi-run', {
        independent: {
          ...live(),
          outputs: [
            {
              id: 'one',
              kind: 'text',
              modelId: first.id,
              text: 'Readable saved response',
            },
          ],
        },
      })
    )
    render(<Harness />)
    const open = () => {
      fireEvent.click(
        screen.getByRole('button', { name: label('chat.chat.mobileActions') })
      )
      return screen.getByRole('dialog', {
        name: label('chat.chat.mobileActions'),
      })
    }
    let panel = open()
    expect(panel).toHaveAttribute('data-v-51391835')
    expect(
      panel.querySelectorAll('.mobile-action-item[data-v-51391835-s]')
    ).toHaveLength(4)
    expect(panel.closest('.source-agent-host')).toBeInTheDocument()
    expect(
      document.querySelectorAll('.mobile-action-fab svg rect')
    ).toHaveLength(4)
    expect(panel.querySelector('.mobile-action-item svg path')).toHaveAttribute(
      'd',
      'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'
    )
    fireEvent.click(
      within(panel).getByRole('button', {
        name: label('chat.liShiCeLan.mobileHistory'),
      })
    )
    expect(history).toHaveBeenCalledOnce()
    panel = open()
    fireEvent.click(
      within(panel).getByRole('button', {
        name: label('chat.liShiCeLan.mobileMessages'),
      })
    )
    const messages = screen.getByRole('dialog', {
      name: label('chat.liShiCeLan.mobileMessages'),
    })
    const answer = screen.getByRole('article', {
      name: first.name,
      hidden: true,
    })
    const scroll = vi.fn()
    Object.defineProperty(answer, 'scrollIntoView', {
      value: scroll,
      configurable: true,
    })
    fireEvent.click(
      within(messages).getByRole('button', { name: /Readable saved response/ })
    )
    expect(scroll).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'nearest',
    })
    expect(
      screen.queryByRole('dialog', {
        name: label('chat.liShiCeLan.mobileMessages'),
      })
    ).not.toBeInTheDocument()
    panel = open()
    fireEvent.click(
      within(panel).getByRole('button', {
        name: label('chat.jiNengGuangChang.anNiu'),
      })
    )
    const skills = screen.getByRole('dialog', {
      name: label('chat.jiNengGuangChang.anNiu'),
    })
    fireEvent.click(
      within(skills).getByText(label('common.close'), { selector: 'button' })
    )
    panel = open()
    fireEvent.click(
      within(panel).getByRole('button', {
        name: label(`${config}configureMultiModelAnswers`),
      })
    )
    fireEvent.click(
      within(
        screen.getByRole('dialog', {
          name: label(`${config}configureMultiModelAnswers`),
        })
      ).getByRole('button', { name: label('common.close') })
    )
    act(() =>
      useDemoStore.getState().updateAgentRun('multi-run', { status: 'pending' })
    )
    panel = open()
    expect(
      within(panel).getByRole('button', {
        name: label('chat.liShiCeLan.mobileHistory'),
      })
    ).toBeEnabled()
    expect(
      within(panel).getByRole('button', {
        name: label('chat.liShiCeLan.mobileMessages'),
      })
    ).toBeEnabled()
    expect(
      within(panel).getByRole('button', {
        name: label('chat.jiNengGuangChang.anNiu'),
      })
    ).toBeDisabled()
    expect(
      within(panel).getByRole('button', {
        name: label(`${config}configureMultiModelAnswers`),
      })
    ).toBeDisabled()
  })
})
