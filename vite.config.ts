import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    // The manifest is public/manifest.webmanifest (from the brand kit), so the plugin only adds the service worker.
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      includeAssets: ['fonts/*.woff2', 'favicon.svg', 'apple-touch-icon.png'],
      workbox: {
        importScripts: ['push-sw.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest,json}'],
        // Open-Meteo answers are cached so the last sky opens offline.
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/api\.open-meteo\.com\//,
            handler: 'NetworkFirst',
            options: { cacheName: 'open-meteo', networkTimeoutSeconds: 5, expiration: { maxEntries: 20, maxAgeSeconds: 86400 } },
          },
        ],
      },
    }),
  ],
})
