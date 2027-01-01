import { cpSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { build, type Plugin, type PluginOption } from 'vite';
import { readBuild } from './tools/build-information.ts';
import { pageScriptPlugin } from './tools/page-script.ts';
import { ALIAS, yamlPlugin } from './tools/typescript.ts';
import { defineConfig } from 'vitest/config';

/** Where the local server keeps its data. Tests and `npm start` have folders of their own. */
const STATE = process.env.HAOSTUDY_STATE ?? '.wrangler/state';
// Otherwise, the runtime writes 10 KB about every request into the folder with the data, never deletes them, and takes twice as
// long for each request.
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

const WORKER_CHUNK = {
  codeSplitting: {
    groups: [
      {
        // Excalidraw prepares fonts in a worker, which cannot load chunks that need the page.
        name: 'excalidraw-worker',
        test: /@excalidraw\/excalidraw\/dist\/prod\/chunk-(EIO257PC|ZUYEQ4TG|SRAX5OIU)\.js/,
      },
    ],
  },
};

/** What turns the code of every page into what a browser understands. */
const pagePlugins = (): PluginOption[] => [
  excalidrawFonts,
  react(),
  babel({ presets: [reactCompilerPreset()] }),
  tailwindcss(),
];

/**
 * The page that strangers get for a concept that is shared (`reader.html`). Together with the others, it would be cut into dozens of files that they have in common, and each of them is a
 * request of somebody who visits it once. So it is built after them: a script, its style, and what only some pages need. The files are added to those of the app, and are once
 * more in the folder `door`, which the public Worker of Render publishes: there, they count as no requests (`server/render/door/wrangler.jsonc`).
 */
function readerPlugin(): Plugin {
  let isBuilding = false;
  return {
    name: 'haostudy:reader',
    apply: 'build',
    config: () => void (isBuilding = true),
    async closeBundle() {
      if (this.environment.name !== 'client' || !isBuilding) return;
      isBuilding = false;
      const { outDir } = this.environment.config.build;
      const door = join(outDir, '../door');
      const built = await build({
        configFile: false,
        root: import.meta.dirname,
        logLevel: 'error',
        mode: this.environment.config.mode,
        plugins: [pagePlugins()],
        resolve: { alias: ALIAS },
        publicDir: false,
        build: {
          outDir,
          emptyOutDir: false,
          chunkSizeWarningLimit: 2000,
          rolldownOptions: { input: 'reader.html', output: WORKER_CHUNK },
        },
      });
      cpSync('server/render/door/public', door, { recursive: true });
      mkdirSync(join(door, 'assets'), { recursive: true });
      for (const { fileName } of (built as { output: { fileName: string }[] }).output) {
        if (fileName.startsWith('assets/')) cpSync(join(outDir, fileName), join(door, fileName));
      }
    },
  };
}

const LOCAL: Record<string, string> = {
  ENVIRONMENT: 'local',
  ACCESS_TOKEN_SECONDS: process.env.ACCESS_TOKEN_SECONDS ?? '',
};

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
    pageScriptPlugin(),
    readerPlugin(),
    // Runs the server in the runtime of Cloudflare. Tests start one of their own.
    !process.env.VITEST &&
      cloudflare({
        persistState: { path: STATE },
        inspectorPort: false,
        // Only `npm run build` makes something for production.
        config: () => ({ vars: mode === 'production' ? { ENVIRONMENT: 'production' } : LOCAL }),
      }),
    pagePlugins(),
  ],
  resolve: { alias: ALIAS },
  // The page of the workspaces, and that of Render at /render. The one for strangers is built on its own (`readerPlugin`).
  environments: {
    client: { build: { rolldownOptions: { input: ['index.html', 'render.html'] } } },
  },
  build: {
    // Excalidraw's core is loaded together with the canvas only.
    chunkSizeWarningLimit: 2000,
    rolldownOptions: {
      output: WORKER_CHUNK,
    },
  },
  test: {
    // Also outside of CI: a forgotten `only` would silently switch off all other tests.
    allowOnly: false,
    // Some tests try hundreds of cases, which takes a while on a slow computer, or when several agents share one.
    testTimeout: 90_000,
    hookTimeout: 90_000,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['src/**/*.test.ts', 'tests/{build,docs}/*.test.ts'],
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
          hookTimeout: 60_000,
          setupFiles: ['./server/testing/setup.ts'],
        },
      },
    ],
  },
}));
