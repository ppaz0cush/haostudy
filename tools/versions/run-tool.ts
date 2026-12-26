import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { constants } from 'node:os';
import { setTimeout } from 'node:timers/promises';
import { reasonIn } from './run.ts';

export interface Ended {
  code: number;
  /** Whether the app was there for the user. */
  hasComeUp: boolean;
  /** What it said about why it has ended. */
  reason: string;
}

const stopping = new AbortController();
/** Whether somebody has stopped the app, for example with Ctrl+C. */
export const stopped = stopping.signal;

/** What the app tells whoever has started it. Between versions, so it has to stay as it is. */
export const IS_RUNNING = 'running';

const MOST = 20_000;

/** Runs the tool of a version in the window of this one. */
export function runTool(words: readonly string[], onRunning?: () => void): Promise<Ended> {
  // The channel ends with this process, however that happens, and then the app stops as well.
  const tool = spawn(process.execPath, words, { stdio: ['inherit', 'inherit', 'pipe', 'ipc'] });
  let hasComeUp = false;
  let said = '';
  tool.stderr!.on('data', (text: Buffer) => {
    process.stderr.write(text);
    if (!hasComeUp) said = (said + String(text)).slice(-MOST);
  });
  tool.on('message', (message) => {
    if (message !== IS_RUNNING) return;
    hasComeUp = true;
    try {
      onRunning?.();
    } catch (error) {
      // The app runs. What is left is done the next time.
      console.error(error);
    }
  });
  // It decides what a signal means, and this process ends after it.
  const passOn = (signal: NodeJS.Signals) => {
    stopping.abort();
    tool.kill(signal);
  };
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
  for (const signal of signals) process.on(signal, passOn);
  return new Promise((resolve, reject) => {
    tool.once('error', reject);
    tool.once('exit', async (code, signal) => {
      for (const name of signals) process.off(name, passOn);
      // Its last words. A program that it has started may still be there and never close this.
      await Promise.race([once(tool.stderr!, 'close'), setTimeout(1000)]);
      resolve({
        code: code ?? 128 + constants.signals[signal ?? 'SIGKILL'],
        hasComeUp,
        reason: reasonIn(said) || 'It has stopped without a reason.',
      });
    });
  });
}
