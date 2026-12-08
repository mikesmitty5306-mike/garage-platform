import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 100000,
    hookTimeout: 100000,
    maxWorkers: 1,
  },
})
