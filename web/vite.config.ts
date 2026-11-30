import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'logo.svg'],
      manifest: {
        name: 'Wettbüro · Post SV Nürnberg',
        short_name: 'Wettbüro',
        description: 'Tippe mit Spiel-Coins auf die Wochenendspiele des Post SV Nürnberg.',
        lang: 'de',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F2F6F3',
        theme_color: '#F2F6F3',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        // Nur App-Dateien werden vorgeladen. Supabase-Aufrufe (Quoten, Guthaben) gehen immer live ans Netz.
        navigateFallbackDenylist: [/^\/auth\//],
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // Nur lateinische Schrift-Subsets offline vorhalten.
        globIgnores: ['**/*cyrillic*', '**/*vietnamese*', '**/*symbols*'],
      },
    }),
  ],
})
