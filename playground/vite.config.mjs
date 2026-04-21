// @ts-check
import { svelte } from '@sveltejs/vite-plugin-svelte'
import sveltePreprocess from 'svelte-preprocess'
import { defineConfig } from 'vite'
import { resolve } from 'path'

export default defineConfig({
  base: '/playground/',
  resolve: {
    alias: {
      '@bytemd/plugin-wordcount': resolve(
        __dirname,
        '../packages/plugin-wordcount/src/index.ts'
      ),
      '@bytemd/plugin-table-toolbar': resolve(
        __dirname,
        '../packages/plugin-table-toolbar/src/index.ts'
      ),
    },
  },
  plugins: [
    svelte({
      preprocess: [sveltePreprocess({ typescript: true })],
    }),
  ],
})
