import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

const offlineAssets = {
  name: 'poker-track-offline-assets',
  apply: 'build',
  generateBundle(_options, bundle) {
    const paths = Object.keys(bundle)
      .filter((name) => /^assets\/.+\.(js|css)$/.test(name))
      .map((name) => `/${name}`)
    this.emitFile({ type: 'asset', fileName: 'offline-assets.json', source: JSON.stringify(paths) })
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [svelte(), offlineAssets],
  // Avoid a dev server reload when the invitation dialog first imports the QR encoder.
  optimizeDeps: { include: ['qrcode'] },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'firebase', test: /node_modules[\\/](?:@firebase|firebase)[\\/]/ },
            { name: 'svelte', test: /node_modules[\\/](?:svelte|svelte-spa-router)[\\/]/ },
          ],
        },
      },
    },
  },
})
