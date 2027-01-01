import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/** Runs Cloudflare's own tool and returns what it says. */
export type Wrangler = (...args: string[]) => Promise<string>;

const run = promisify(execFile);
const PROGRAM = 'node_modules/wrangler/bin/wrangler.js';

/**
 * Never prints anything by itself: the logs of a public repository are public, and Wrangler tells an address from which
 * everybody can download the exported database, and the e-mail address of the owner.
 */
export const wranglerWith =
  (configuration: string): Wrangler =>
  async (...args) => {
    try {
      const { stdout } = await run(
        process.execPath,
        [PROGRAM, ...args, '--config', configuration],
        {
          env: {
            ...process.env,
            CI: 'true',
            NO_COLOR: '1',
            WRANGLER_SEND_METRICS: 'false',
            // Otherwise, a file in the home folder has every answer, with what he has written and the hash of his password.
            WRANGLER_WRITE_LOGS: 'false',
          },
          maxBuffer: 64 * 1024 * 1024,
        },
      );
      return stdout;
    } catch (error) {
      const {
        stdout = '',
        stderr = '',
        message,
      } = error as Error & { stdout?: string; stderr?: string };
      const said = stderr.trim() || stdout.trim() || message;
      throw new Error(explainFailure(args, said), { cause: error });
    }
  };

/** Cloudflare's numbers for a token that it does not accept, or not for this. */
const WRONG_TOKEN = /\bcode: (10000|9109)\b/;

export function explainFailure(args: readonly string[], said: string): string {
  const options = args.findIndex((text) => text.startsWith('-'));
  const command = options === -1 ? args : args.slice(0, options);
  const reason = WRONG_TOKEN.test(said)
    ? 'The token is wrong, has expired, or lacks a permission. Which ones it needs: docs/deployment-setup.md.'
    : withoutPrivateParts(said);
  return `"wrangler ${command.join(' ')}" failed:\n${reason}`;
}

export const withoutPrivateParts = (text: string): string =>
  text
    .replaceAll(/https?:\/\/\S+/g, (address) =>
      address.startsWith('https://developers.cloudflare.com/') ? address : '(address)',
    )
    .replaceAll(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '(e-mail address)');
