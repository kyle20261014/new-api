import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { SKILLS } from '../../data/skills'
import { useDemoStore } from '../../store'
import type { SkillDefinition } from '../../types'
import { SkillsDialog } from '../SkillsDialog'

const SOURCE_LABELS = [
  {
    source: 'official' as const,
    labels: {
      zhCN: '官方',
      en: 'Official',
      zhTW: '官方',
      fr: 'Officiel',
      ru: 'Официальные',
      ja: '公式',
      vi: 'Chính thức',
    },
  },
  {
    source: 'community' as const,
    labels: {
      zhCN: '社区',
      en: 'Community',
      zhTW: '社群',
      fr: 'Communauté',
      ru: 'Сообщество',
      ja: 'コミュニティ',
      vi: 'Cộng đồng',
    },
  },
  {
    source: 'mine' as const,
    labels: {
      zhCN: '我的',
      en: 'Mine',
      zhTW: '我的',
      fr: 'Mes',
      ru: 'Мои',
      ja: 'マイ',
      vi: 'Của tôi',
    },
  },
]

function findSkill(source: SkillDefinition['source']): SkillDefinition {
  if (source === 'mine') {
    useDemoStore.getState().createSkill({
      name: '本地来源测试技能',
      trigger: '来源测试',
      content: '仅用于渲染来源标签',
      category: '写作创作',
      tools: [],
      mode: 'ondemand',
    })
    const skill = useDemoStore
      .getState()
      .customSkills.find((item) => item.name === '本地来源测试技能')
    if (!skill) throw new Error('Failed to create mine skill')
    return skill
  }
  const skill = SKILLS.find((item) => item.source === source)
  if (!skill) throw new Error(`Expected a ${source} skill`)
  return skill
}

describe('skill detail source labels', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
  })

  afterEach(() => {
    localStorage.clear()
  })

  for (const { source, labels } of SOURCE_LABELS) {
    it.each(Object.entries(labels))(
      `renders ${source} in %s`,
      (language, label) => {
        useDemoStore.setState({
          language: language as keyof typeof labels,
        })
        const skill = findSkill(source)
        render(<SkillsDialog open onOpenChange={() => undefined} />)

        fireEvent.click(screen.getByRole('tab', { name: label }))
        fireEvent.click(screen.getByRole('button', { name: skill.name }))

        expect(
          document.querySelector('.skill-detail-head .skill-tag')?.textContent
        ).toBe(label)
        expect(screen.queryByText(source)).toBeNull()
      }
    )
  }
})
