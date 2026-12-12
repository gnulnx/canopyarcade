import { isBuiltin } from 'node:module'
import { defineConfig } from 'vite'

// The development and preview pages use the same host for all four cabinets.
const target = 'http://127.0.0.1:' + (process.env.BARREL_PORT || 3000)
const proxy = { '/arcade': { target, ws: true }, '/api/rankings': target }
const lan = process.env.ASTRALINKS_LAN !== '0'
const builder = process.env.ASTRALINKS_BUILDER !== '0'
export default defineConfig({
  define: {
    'import.meta.env.VITE_LAN': JSON.stringify(lan),
    'import.meta.env.VITE_BUILDER': JSON.stringify(builder),
    'import.meta.env.VITE_RANKINGS': JSON.stringify(isBuiltin('node:sqlite')),
    'import.meta.env.VITE_SHARE_ORIGIN': JSON.stringify(process.env.ASTRALINKS_PUBLIC_ORIGIN || ''),
  },
  plugins: [{
    name: 'golf-options',
    transformIndexHtml(html) {
      return html.replace(/<!-- local:(lan|builder) -->([\s\S]*?)<!-- endlocal -->/g,
        (_, option, body) => (option === 'lan' ? lan : builder) ? body : '')
    },
  }],
  server: { proxy, fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**'] } },
  preview: { proxy },
  build: { rollupOptions: { input: ['index.html', 'barrel.html', 'lumen.html', 'golf.html', 'neon.html'] } },
})
