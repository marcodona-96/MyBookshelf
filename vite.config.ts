import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Tra le righe — La tua libreria',
        short_name: 'Tra le righe',
        description: 'Il tuo piccolo mondo di storie, sempre con te.',
        lang: 'it',
        theme_color: '#244b3e',
        background_color: '#f8f7f3',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        runtimeCaching: [{
          urlPattern: /^https:\/\/(?:covers\.openlibrary\.org|books\.google\.com|books\.googleusercontent\.com)\/.*/i,
          handler: 'CacheFirst',
          options: {
            cacheName: 'book-covers',
            expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 30 },
            cacheableResponse: { statuses: [0, 200] },
          },
        }],
      },
    }),
  ],
  test: { environment: 'jsdom', clearMocks: true },
})
