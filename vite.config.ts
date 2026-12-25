import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { mcpPlugin } from './mcp/plugin.ts';
import { readBuild } from './tools/build-information.ts';
import { ALIAS, yamlPlugin } from './tools/typescript.ts';
import { defineConfig } from 'vitest/config';

/** `npm start` serves the user's real workspace there. Development and tests never use this port. */
const APP_PORT = 5180;
const DEV_PORT = Number(process.env.PORT ?? 5181);
/** Where the local server keeps its data. The user's app and tests have folders of their own. */
const STATE = process.env.HAOSTUDY_STATE ?? '.wrangler/state';
// Otherwise, the runtime writes 10 KB about every request into the folder with the user's data, never deletes them, and takes
// twice as long for each request.
process.env.X_LOCAL_OBSERVABILITY ??= 'false';

/** Serves Excalidraw's fonts from the app itself. It would load them from the internet otherwise. */
function excalidrawFontsPlugin(): Plugin {
  const folder = fileURLToPath(
    new URL('./node_modules/@excalidraw/excalidraw/dist/prod/fonts', import.meta.url),
  );
  const path = '/excalidraw/fonts/';
  return {
    name: 'haostudy:excalidraw-fonts',
    // Excalidraw also has an address on the internet for each font, in case that its own files are missing. The app must
    // not load anything from there, and the browser would report each of them.
    // And it gives its worker one second, which includes the download. Without the worker, pictures contain whole fonts.
    transform: {
      filter: {
        id: /@excalidraw\/excalidraw\/dist\/prod\//,
        code: /https:\/\/esm\.sh\/|\.ttl\|\|1e3/,
      },
      handler: (code) =>
        code
          .replace(
            /`https:\/\/esm\.sh\/.*?\/dist\/prod\/`/,
            "new URL('/excalidraw/', location.origin).href",
          )
          .replace('.ttl||1e3', '.ttl||2e4'),
    },
    configureServer(server) {
      server.middlewares.use(path, (request, response, next) => {
        const file = join(folder, decodeURIComponent(request.url?.split('?')[0] ?? ''));
        if (!file.startsWith(folder) || !file.endsWith('.woff2')) return next();
        try {
          response.setHeader('Content-Type', 'font/woff2').end(readFileSync(file));
        } catch {
          next();
        }
      });
    },
    generateBundle() {
      if (this.environment.name !== 'client') return;
      for (const file of readdirSync(folder, { recursive: true, encoding: 'utf8' })) {
        if (!file.endsWith('.woff2')) continue;
        const source = readFileSync(join(folder, file));
        this.emitFile({ type: 'asset', fileName: `${path.slice(1)}${file}`, source });
      }
    },
  };
}

const excalidrawFonts = excalidrawFontsPlugin();

export default defineConfig(async ({ mode }) => ({
  define: { HAOSTUDY_BUILD: JSON.stringify(readBuild(import.meta.dirname)) },
  // The development server bundles libraries in advance, without the other plugins.
  optimizeDeps: {
    rolldownOptions: {
      plugins: [{ name: excalidrawFonts.name, transform: excalidrawFonts.transform }],
    },
  },
  plugins: [
    yamlPlugin(),
    excalidrawFonts,
    mcpPlugin(),
    // Runs the server in the runtime of Cloudflare. Tests start one of their own.
    !process.env.VITEST &&
      cloudflare({
        persistState: { path: STATE },
        inspectorPort: false,
        // Only `npm run build` makes something for production.
        config: () => ({
          vars: { ENVIRONMENT: mode === 'production' ? 'production' : 'local' },
        }),
      }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  resolve: { alias: ALIAS },
  server: { port: DEV_PORT, strictPort: true },
  preview: { port: Number(process.env.PORT ?? APP_PORT), strictPort: true },
  build: {
    // Excalidraw's core is loaded together with the canvas only.
    chunkSizeWarningLimit: 2000,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              // Excalidraw prepares fonts in a worker, which cannot load chunks that need the page.
              name: 'excalidraw-worker',
              test: /@excalidraw\/excalidraw\/dist\/prod\/chunk-(EIO257PC|ZUYEQ4TG|SRAX5OIU)\.js/,
            },
          ],
        },
      },
    },
  },
  test: {
    // Also outside of CI: a forgotten `only` would silently switch off all other tests.
    allowOnly: false,
    // Some tests try hundreds of cases, which takes a while on a slow or busy computer.
    testTimeout: 30_000,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['src/**/*.test.ts', 'mcp/*.test.ts', 'tests/{build,docs}/*.test.ts'],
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
      {
        extends: true,
        test: {
          name: 'tools',
          environment: 'node',
          include: ['tests/tools/*.test.ts'],
          // No test can ever find the data of the user.
          env: { HAOSTUDY_DATA: '/nowhere' },
          testTimeout: 300_000,
          hookTimeout: 300_000,
          // They start real runtimes. After all others and a few at a time, they slow nobody down.
          maxWorkers: 2,
          sequence: { groupOrder: 1 },
        },
      },
      {
        // Runs inside of the runtime of Cloudflare. Each file starts with an empty database.
        plugins: [
          cloudflareTest({
            wrangler: { configPath: './wrangler.jsonc' },
            miniflare: {
              bindings: {
                ENVIRONMENT: 'local',
                MIGRATIONS: await readD1Migrations('server/migrations'),
              },
            },
          }),
        ],
        resolve: { alias: ALIAS },
        define: { HAOSTUDY_BUILD: JSON.stringify(readBuild(import.meta.dirname)) },
        test: {
          name: 'server',
          include: ['server/**/*.test.ts'],
          // This runtime measures time with the clock of the computer, which may jump by seconds in WSL.
          testTimeout: 60_000,
          setupFiles: ['./server/testing/setup.ts'],
        },
      },
    ],
  },
}));
