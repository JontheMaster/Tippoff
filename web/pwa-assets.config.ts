import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Erzeugt Favicon, PWA-Icons (64/192/512, maskable) und das Apple-Touch-Icon aus public/logo.svg.
// Ausführen mit: npm run icons
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: '#0E1712' } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#0E1712' } },
  },
  images: ['public/logo.svg'],
})
