import { describe, expect, it } from 'vitest'

import demoConfig from '../../../../../rsbuild.demo.config'

type ResolvedDemoConfig = {
  output?: { distPath?: { root?: string }; cleanDistPath?: boolean }
  dev?: { writeToDisk?: boolean }
}

const config = demoConfig as ResolvedDemoConfig

describe('demo preview build output', () => {
  it('keeps the shared dist-demo untouched while the dev server runs from memory', () => {
    expect(config.output?.distPath?.root).toBe('dist-demo')
    expect(config.output?.cleanDistPath).toBe(false)
    expect(config.dev?.writeToDisk).toBe(false)
  })

  it('retains hashed assets used by an already-open preview during build and preview', () => {
    expect(config.output?.distPath?.root).toBe('dist-demo')
    expect(config.output?.cleanDistPath).toBe(false)
  })
})
