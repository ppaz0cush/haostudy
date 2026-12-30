import type { D1Migration } from 'cloudflare:test';
import type { Env as ServerEnv } from '../env';
import type * as server from '../index';

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof server;
    }
    interface Env extends ServerEnv {
      MIGRATIONS: D1Migration[];
    }
  }
}
