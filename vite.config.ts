import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(process.env.APP_VERSION ?? ''),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src/pwa',
      filename: 'sw.ts',
      manifest: false,
      injectRegister: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,woff,woff2,json,wasm}'],
        // worker1 dibawa paket sqlite-wasm, tetapi db-worker memakai API oo1 (D-084).
        globIgnores: ['**/node_modules/**', '**/sqlite3-worker1-bundler-friendly-*.js'],
        // Dari data/ hanya jadwal.json yang di-precache (T-079). Pola !() di globIgnores ikut membuang jadwal.json.
        manifestTransforms: [
          (entries) => ({
            manifest: entries.filter((entry) => !entry.url.startsWith('data/') || entry.url === 'data/jadwal.json'),
            warnings: [],
          }),
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  worker: { format: 'es' },
})
