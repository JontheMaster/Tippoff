import { defineConfig } from 'vitest/config'

// Tests für App (web/src) und Edge Functions (supabase/functions), ausgeführt aus web/ mit `npm test`.
export default defineConfig({
  root: '..',
  test: {
    globals: true,
    include: ['web/src/**/*.test.ts', 'supabase/functions/**/*.test.ts'],
  },
})
