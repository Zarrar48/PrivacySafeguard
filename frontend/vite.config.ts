import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

import pkg from './package.json' with { type: 'json' };

const backend = 'http://127.0.0.1:8000';
const proxy = Object.fromEntries(
  ['/api', '/health', '/docs', '/docs-assets', '/openapi.json'].map((path) => [
    path,
    { target: backend, changeOrigin: false },
  ]),
);

const LOCAL_LINE = 'Everything runs on your machine.';
const HOSTED_LINE = 'Files are deleted from the server automatically.';

function policy(apiOrigin: string): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${apiOrigin}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

// A hosted build calls an API on another origin, so it carries its own policy.
function hostedPage(env: Record<string, string>): Plugin {
  return {
    name: 'privacyguard-hosted-page',
    transformIndexHtml(html) {
      if (env.VITE_HOSTED !== 'true') return html;
      if (!env.VITE_API_BASE_URL) {
        throw new Error('A hosted build needs VITE_API_BASE_URL, the https address of the API.');
      }
      const meta = `<meta http-equiv="Content-Security-Policy" content="${policy(new URL(env.VITE_API_BASE_URL).origin)}" />`;
      return html
        .replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    ${meta}`)
        .replace(LOCAL_LINE, HOSTED_LINE);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), hostedPage(loadEnv(mode, process.cwd(), 'VITE_'))],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { host: 'localhost', port: 5173, strictPort: true, proxy },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, proxy },
  build: { target: 'es2023', sourcemap: false },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    testTimeout: 20_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/**/__kit/**', 'src/types/**'],
    },
  },
}));
