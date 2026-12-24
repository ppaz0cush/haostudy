import { fileURLToPath } from 'node:url';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { parse as parseYaml } from 'yaml';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Browser storage belongs to an origin, so the port decides which database is used.
 * `npm start` always serves the user's real workspace on APP_PORT; development and tests
 * use other ports and therefore never touch that data.
 */
const APP_PORT = 5180;
const DEV_PORT = Number(process.env.PORT ?? 5181);

/** Demo content is authored as YAML and shipped as plain JSON, so no parser reaches the browser. */
function yamlPlugin(): Plugin {
  return {
    name: 'haostudy:yaml',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('.yaml')) return null;
      return { code: `export default ${JSON.stringify(parseYaml(code))}`, map: null };
    },
  };
}

export default defineConfig({
  plugins: [yamlPlugin(), react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: DEV_PORT, strictPort: true },
  preview: { port: Number(process.env.PORT ?? APP_PORT), strictPort: true },
  build: { chunkSizeWarningLimit: 1500 },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['src/**/*.test.ts', 'tests/docs/*.test.ts'],
          setupFiles: ['./src/shared/testing/setup-unit.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx'],
          setupFiles: ['./src/shared/testing/setup-dom.ts'],
        },
      },
    ],
  },
});
