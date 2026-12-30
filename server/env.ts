/** What the platform provides, see `wrangler.jsonc`. */
export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  /** The files of the app. */
  ASSETS: Fetcher;
  ENVIRONMENT: 'local' | 'production';
  /** Where everybody can open the pages of Render. A release says it (tools/release/configuration.ts). Elsewhere it follows from the address of the app. */
  RENDER_ADDRESS?: string;
  /** Only for trying out how an AI renews its access. Counts for nothing in production. */
  ACCESS_TOKEN_SECONDS?: string;
}
