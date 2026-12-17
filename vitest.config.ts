import { defineConfig } from 'vitest/config'

// Unit tests run in Node, so only test code that has no gi:// or resource:// imports (for example src/edges.ts).
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    passWithNoTests: true,
  },
})
