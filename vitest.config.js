import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Its own cache, so a running `npm run dev` (which uses node_modules/.vite) cannot upset the tests.
  cacheDir: 'node_modules/.vitest-cache',
  resolve: { alias: { '@shared': resolve('src/shared') } },
  test: {
    environment: 'node',
    // Threads: the default forked workers fail to start on this machine when all ~65 files run
    // at once ("Vitest failed to find the runner").
    pool: 'threads',
    include: ['src/**/*.test.js', 'scripts/**/*.test.js'],
    passWithNoTests: true,
  },
})
