/** What the platform provides, see `wrangler.jsonc`. */
export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  /** The files of the app. */
  ASSETS: Fetcher;
  ENVIRONMENT: 'local' | 'production';
  /** Only for trying out how an AI renews its access. Counts for nothing in production. */
  ACCESS_TOKEN_SECONDS?: string;
}
