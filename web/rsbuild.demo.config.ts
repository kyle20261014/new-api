import path from 'node:path'

import { defineConfig } from '@rsbuild/core'
import { pluginReact } from '@rsbuild/plugin-react'
import { pluginTailwindcss } from '@rsbuild/plugin-tailwindcss'

// Preview (4173) serves this directory while an existing tab can still use
// previous hashed assets. Neither development nor later builds may clean it.
export default defineConfig({
  plugins: [pluginReact(), pluginTailwindcss()],
  source: {
    entry: {
      index: './src/demo-main.tsx',
    },
  },
  html: {
    template: './demo.html',
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  output: {
    distPath: {
      root: 'dist-demo',
    },
    cleanDistPath: false,
    assetPrefix: '/',
  },
  dev: {
    writeToDisk: false,
  },
  server: {
    port: 4173,
    host: '127.0.0.1',
    publicDir: [{ name: 'public' }, { name: 'demo-public' }],
  },
})
