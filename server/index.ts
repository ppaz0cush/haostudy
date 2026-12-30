import { WorkerEntrypoint } from 'cloudflare:workers';
import { createApp } from './app';
import type { Env } from './env';
import { isPublicAddress, sendPublicPage } from './render/public';

const app = createApp();

// Prepares the table of all addresses while the server starts. Otherwise the first request after every pause does that,
// out of the 10 ms of computing that a request may take.
app.router.match('GET', '/');

/** All that strangers can reach: the pages of Render. Only the Worker in `render/door` calls it, which has an address of its own. */
export class Pages extends WorkerEntrypoint<Env> {
  override fetch(request: Request): Promise<Response> {
    return sendPublicPage(request, this.env);
  }
}

/** The entry point on Cloudflare. */
export default {
  fetch: (request, env, context) =>
    isPublicAddress(request.url, env)
      ? sendPublicPage(request, env)
      : app.fetch(request, env, context),
} satisfies ExportedHandler<Env>;
