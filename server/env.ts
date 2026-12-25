/** What the platform provides, see `wrangler.jsonc`. */
export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  ENVIRONMENT: 'local' | 'production';
}
