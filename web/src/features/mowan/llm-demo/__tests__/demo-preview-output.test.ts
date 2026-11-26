import { existsSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import demoConfig from '../../../../../rsbuild.demo.config'

type ResolvedDemoConfig = {
  output?: { distPath?: { root?: string }; cleanDistPath?: boolean }
  dev?: { writeToDisk?: boolean }
  server?: {
    publicDir?: false | { name?: string } | Array<{ name?: string }>
  }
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

  it('serves demo assets from demo-public so the main production build excludes them', () => {
    const dirs = Array.isArray(config.server?.publicDir)
      ? config.server.publicDir.map((entry) => entry.name)
      : []
    expect(dirs).toContain('public')
    expect(dirs).toContain('demo-public')
    expect(existsSync(path.resolve(process.cwd(), 'public/llm-demo'))).toBe(
      false
    )
    expect(
      existsSync(
        path.resolve(
          process.cwd(),
          'demo-public/llm-demo/fixtures/fixture-manifest.json'
        )
      )
    ).toBe(true)
  })
})
