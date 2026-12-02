import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Browser components run in jsdom; server/*.js keeps the node environment.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{js,jsx}'],
    setupFiles: ['test/setup.js'],
    testTimeout: 30000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{js,jsx}', 'server/**/*.js'],
      exclude: ['src/main.jsx', 'vite.config.js', 'vitest.config.js'],
      reporter: ['json-summary', 'json', 'text-summary'],
      reportsDirectory: 'coverage',
    },
  },
})
