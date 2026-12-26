import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';

/** Link previews need a picture with a full address, and only the host knows what that is. */
const previews: Plugin = {
  name: 'previews',
  transformIndexHtml() {
    const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    return host ? [{ tag: 'meta', attrs: { property: 'og:image', content: `https://${host}/preview.jpg` }, injectTo: 'head' }] : [];
  },
};

export default defineConfig({
  base: './',
  plugins: [preact(), previews],
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, assetsInlineLimit: 0, rollupOptions: { output: { manualChunks: (id) => (id.includes('node_modules/three') ? 'three' : undefined) } } },
  server: { port: 5173, strictPort: false },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 60_000 },
} as Parameters<typeof defineConfig>[0]);
