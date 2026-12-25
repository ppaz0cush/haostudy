/** What the free plan of Cloudflare includes. Beyond it, the database refuses to store anything. */
export const DATABASE_LIMIT = 500_000_000;

/** Cloudflare charges for what is beyond 10 GB. Several files can arrive at once, so it stops a little earlier. */
export const MAX_TOTAL_BYTES = 9_500_000_000;
