import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { readSkillFile } from '../lib/skill-import'

const fixtureRoot = path.resolve(process.cwd(), 'demo-public/llm-demo/fixtures')

describe('real skill file import', () => {
  it('parses the delivered ZIP and reads its SKILL.md content', async () => {
    const bytes = readFileSync(path.join(fixtureRoot, 'skill-sample.zip'))
    const file = new File([bytes], 'skill-sample.zip', {
      type: 'application/zip',
    })
    const parsed = await readSkillFile(file)
    expect(parsed.name.length).toBeGreaterThan(0)
    expect(parsed.content.length).toBeGreaterThan(20)
  })

  it('parses a plain Markdown file with frontmatter', async () => {
    const text = readFileSync(path.join(fixtureRoot, 'skill-sample.md'), 'utf8')
    const file = new File([text], 'skill-sample.md', { type: 'text/markdown' })
    const parsed = await readSkillFile(file)
    expect(parsed.content).toContain('#')
    expect(parsed.name.length).toBeGreaterThan(0)
  })

  it('rejects a corrupt ZIP instead of silently creating an empty skill', async () => {
    const file = new File([new Uint8Array([1, 2, 3, 4, 5])], 'broken.zip', {
      type: 'application/zip',
    })
    await expect(readSkillFile(file)).rejects.toThrow()
  })
})
