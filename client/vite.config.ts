import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { z } from 'zod'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'API_TARGET')
  const target = z
    .url({ protocol: /^https?$/ })
    .default('http://127.0.0.1:4000')
    .parse(env.API_TARGET)

  return {
    plugins: [react(), tailwindcss()],
    server: { proxy: { '/api': target } },
  }
})
