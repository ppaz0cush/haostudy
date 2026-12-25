import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { parse as parseYaml } from 'yaml';
import type { Plugin } from 'vite';
import { mcpPlugin } from './mcp/plugin.ts';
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

/** Serves Excalidraw's fonts from the app itself. It would load them from the internet otherwise. */
function excalidrawFontsPlugin(): Plugin {
  const folder = fileURLToPath(
    new URL('./node_modules/@excalidraw/excalidraw/dist/prod/fonts', import.meta.url),
  );
  const path = '/excalidraw/fonts/';
  return {
    name: 'haostudy:excalidraw-fonts',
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
      for (const file of readdirSync(folder, { recursive: true, encoding: 'utf8' })) {
        if (!file.endsWith('.woff2')) continue;
        const source = readFileSync(join(folder, file));
        this.emitFile({ type: 'asset', fileName: `${path.slice(1)}${file}`, source });
      }
    },
  };
}

/** The commit that the code in a folder comes from. A folder without Git must still be usable. */
export function readBuild(folder: string): { commit: string; builtAt: string } {
  // Names the repository, because Git would otherwise take one that the folder happens to be in.
  const git = (...args: string[]) =>
    execFileSync('git', ['--git-dir=.git', '--no-optional-locks', ...args], {
      cwd: folder,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  const builtAt = new Date().toISOString();
  try {
    const commit = git('rev-parse', '--short', 'HEAD');
    const isChanged = git('status', '--porcelain') !== '';
    return { commit: isChanged ? `${commit} with uncommitted changes` : commit, builtAt };
  } catch {
    return { commit: 'unknown, built without Git', builtAt };
  }
}

export default defineConfig({
  define: { HAOSTUDY_BUILD: JSON.stringify(readBuild(import.meta.dirname)) },
  plugins: [
    yamlPlugin(),
    excalidrawFontsPlugin(),
    mcpPlugin(),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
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
    ],
  },
});
