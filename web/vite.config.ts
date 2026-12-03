import react from '@vitejs/plugin-react'
import { copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Die App liegt auf GitHub Pages unter der Subdomain https://tippoff.jonathansommerer.me/
// (Settings → Pages → Custom domain), also an der Wurzel. Ohne eigene Domain wäre der Pfad '/Tippoff/'.
const BASE = '/'

// GitHub Pages kennt keine Umleitungen. Damit Adressen wie /rangliste auch beim
// Neuladen funktionieren, liefert Pages bei unbekannten Pfaden die 404.html aus, und die
// ist hier eine Kopie der App.
function spaFallback(): Plugin {
  const dist = fileURLToPath(new URL('./dist/', import.meta.url))
  return {
    name: 'tippoff:spa-404',
    apply: 'build',
    closeBundle() {
      copyFileSync(`${dist}index.html`, `${dist}404.html`)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    spaFallback(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'logo.svg'],
      manifest: {
        name: 'Tippoff',
        short_name: 'Tippoff',
        description: 'Tippe mit Spiel-Coins auf die Basketballspiele am Wochenende.',
        lang: 'de',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F7F4F1',
        theme_color: '#FFFFFF',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Offline-Start der App. Supabase-Aufrufe (Quoten, Guthaben) gehen immer live ans Netz.
        navigateFallback: `${BASE}index.html`,
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // Push-Nachrichten anzeigen und beim Antippen die App öffnen (public/push-sw.js)
        importScripts: ['push-sw.js'],
        // Nur lateinische Schrift-Subsets offline vorhalten, 404.html ist nur für GitHub Pages da.
        globIgnores: ['**/*cyrillic*', '**/*vietnamese*', '**/*symbols*', '404.html'],
      },
    }),
  ],
})
