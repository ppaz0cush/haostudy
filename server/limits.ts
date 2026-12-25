/** What the free plan of Cloudflare includes. Beyond it, the database refuses to store anything. */
export const DATABASE_LIMIT = 500_000_000;

/** For files. Cloudflare charges for what is beyond 10 GB, and the backups of the database are there as well. */
export const MAX_TOTAL_BYTES = 9_000_000_000;
