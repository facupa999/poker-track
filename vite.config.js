import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

// https://vite.dev/config/
export default defineConfig({
  plugins: [svelte()],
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
