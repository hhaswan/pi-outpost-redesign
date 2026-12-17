
import react from '@vitejs/plugin-react'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'
import { defineConfig } from 'vite'

// Dev backend port; override with PI_OUTPOST_PORT when the server runs elsewhere.
const port = process.env.PI_OUTPOST_PORT ?? '3141'

/**
 * Libraries the interface loads on first paint, each in a chunk of its own.
 *
 * Not cosmetic: the browser fetches these in parallel with the application chunk,
 * and keeps them across a deployment that only changed application code, since
 * their content hash does not move. Only libraries already reached from the entry
 * are listed — grouping one that only a lazy panel needs would pull it back into
 * the first load, which is the opposite of what this is for.
 *
 * Paths are matched with `[\\/]` so the rules hold on Windows too.
 */
// KaTeX is left out on purpose: it is fetched when a message may hold math (see
// ui/src/util/lazyKatex.ts), and naming it in a group would preload it again.
const vendorGroups = [
  { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|react-is|scheduler)[\\/]/ },
  {
    name: 'vendor-markdown',
    test: /node_modules[\\/](react-markdown|remark-[^\\/]+|rehype-(?!katex)[^\\/]+|micromark[^\\/]*|mdast-[^\\/]+|hast-[^\\/]+|unist-[^\\/]+|unified|vfile[^\\/]*|parse5|property-information|entities|character-entities[^\\/]*|decode-named-character-reference|comma-separated-tokens|space-separated-tokens|html-void-elements|html-url-attributes|longest-streak|markdown-table|zwitch|ccount|devlop|trim-lines|bail|trough|is-plain-obj|extend)[\\/]/,
  },
  { name: 'vendor-graph', test: /node_modules[\\/]@dagrejs[\\/]/ },
  { name: 'vendor-zoom', test: /node_modules[\\/]react-zoom-pan-pinch[\\/]/ },
]

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), {
    name: 'outpost-precompressed-web-assets',
    apply: 'build',
    async writeBundle({ dir }, bundle) {
      if (!dir) return
      const brotli = promisify(brotliCompress)
      const gzipAsync = promisify(gzip)
      for (const output of Object.values(bundle)) {
        if (!/\.(?:css|m?js)$/.test(output.fileName)) continue
        const bytes = Buffer.from(output.type === 'chunk' ? output.code : output.source)
        const [br, gz] = await Promise.all([
          brotli(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }),
          gzipAsync(bytes, { level: 9 }),
        ])
        const file = path.join(dir, output.fileName)
        if (br.length < bytes.length) await writeFile(`${file}.br`, br)
        if (gz.length < bytes.length) await writeFile(`${file}.gz`, gz)
      }
    },
  }],
  build: {
    rollupOptions: {
      // The application, and the poster editor frame the file viewer hosts.
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        posterEditor: fileURLToPath(new URL('./poster-editor.html', import.meta.url)),
      },
      output: {
        codeSplitting: { groups: vendorGroups },
      },
    },
  },
  server: {
    
    port: 5173,
    proxy: {
      '/ws': {
        target: `ws://127.0.0.1:${port}`,
        ws: true,
      },
      '/branding': `http://127.0.0.1:${port}`,
      '/health': `http://127.0.0.1:${port}`,
      '/files': `http://127.0.0.1:${port}`,
    },
  },
})
