import { notNow } from '../../public/notice';

interface Env {
  /** `Pages` in server/index.ts, and nothing else of HaoStudy: no data, no files, no other address. */
  PAGES: Fetcher;
}

/**
 * The public address of Render, a Worker of its own (`wrangler.jsonc`). It passes on whatever strangers ask for. So the pages, which can run any script, are at another
 * address than HaoStudy, and the browser keeps both apart.
 */
export default {
  async fetch(request, { PAGES }) {
    try {
      return await PAGES.fetch(request);
    } catch (error) {
      // For example, HaoStudy went back to a version from before there was Render.
      return notNow(error);
    }
  },
} satisfies ExportedHandler<Env>;
