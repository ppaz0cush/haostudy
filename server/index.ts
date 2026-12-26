import { createApp } from './app';

/** The entry point on Cloudflare. */
const app = createApp();

// Prepares the table of all addresses while the server starts. Otherwise the first request after every pause does that,
// out of the 10 ms of computing that a request may take.
app.router.match('GET', '/');

export default app;
