import { defineConfig } from '@vite-pwa/assets-generator/config'

// Erzeugt Favicon, PWA-Icons (64/192/512, maskable) und das Apple-Touch-Icon aus public/logo.svg.
// Das Logo bringt seinen dunklen Hintergrund selbst mit, deshalb ohne Rand. Die Ecken füllt
// dieselbe Farbe, iOS und Android runden selbst ab.
// Ausführen mit: npm run icons
const INK = '#0E1712'

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    transparent: { sizes: [64, 192, 512], favicons: [[48, 'favicon.ico']], padding: 0 },
    maskable: { sizes: [512], padding: 0, resizeOptions: { background: INK } },
    apple: { sizes: [180], padding: 0, resizeOptions: { background: INK } },
  },
  images: ['public/logo.svg'],
})
