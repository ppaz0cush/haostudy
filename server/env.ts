/** What the platform provides, see `wrangler.jsonc`. */
export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  /** The files of the app. */
  ASSETS: Fetcher;
  ENVIRONMENT: 'local' | 'production';
}
