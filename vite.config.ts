import { execSync } from 'node:child_process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function commit(): string {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
  } catch {
    return 'sin-git'
  }
}

export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5174 },
  define: {
    __COMMIT__: JSON.stringify(commit()),
    // Con la hora de compilación, el diagnóstico distingue un panel que se
    // quedó cacheado de uno recién instalado.
    __BUILD__: JSON.stringify(`${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`),
  },
})
