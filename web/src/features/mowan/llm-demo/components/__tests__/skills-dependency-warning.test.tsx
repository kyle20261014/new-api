import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { SKILLS } from '../../data/skills'
import { useDemoStore } from '../../store'
import { SkillsDialog } from '../SkillsDialog'

const dependent = SKILLS.find((skill) => skill.tools.includes('联网搜索'))

function renderDialog(language: 'en' | 'fr' | 'zhTW') {
  useDemoStore.setState({ language })
  useDemoStore.setState((state) => ({
    settings: { ...state.settings, webSearch: false },
  }))
  render(<SkillsDialog open onOpenChange={() => undefined} />)
  return dependent
}

describe('skills dependency warning localization', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it.each([
    ['en', 'Web search'],
    ['fr', 'Recherche web'],
    ['zhTW', '聯網搜尋'],
  ] as const)(
    'renders a localized tool name without an interpolation token in %s',
    (language, toolLabel) => {
      const skill = renderDialog(language)
      if (!skill) {
        throw new Error('Expected a skill with a web-search dependency')
      }
      fireEvent.click(screen.getByRole('button', { name: skill.name }))
      const warning = screen.getByRole('status')
      expect(warning.textContent).toContain(toolLabel)
      expect(warning.textContent).not.toContain('{{tool}}')
    }
  )
})
