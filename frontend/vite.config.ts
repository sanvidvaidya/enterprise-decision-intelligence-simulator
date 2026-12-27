import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const manifest = JSON.parse(readFileSync(new URL('./public/engine/manifest.json', import.meta.url), 'utf-8'))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Ties each build to its own engine, so a cached older engine is never used with newer screens.
  define: { __ENGINE_VERSION__: JSON.stringify(manifest.source_bundle_sha256.slice(0, 16)) },
})

