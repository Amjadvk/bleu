import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // The Worker (reminders API) runs under `npm run dev:api` on 8787.
  server: {
    proxy: { '/api': 'http://localhost:8787' },
    watch: { ignored: ['**/.wrangler/**'] },
  },
})
