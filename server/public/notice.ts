/** What every answer to strangers has. A page may do whatever it likes in its own address, so there is no policy for its scripts. */
export const PUBLIC_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  // Whoever has a link can open it, and nobody finds one by searching.
  'X-Robots-Tag': 'noindex, nofollow',
};

/** For whoever gets no page. It does not say whose pages these are. The door uses it as well, so nothing here may need the rest of the server. */
const notice = (status: 404 | 503, text: string): Response =>
  new Response(
    `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="dark light">
<title>${text}</title>
<p style="margin: 40vh 24px 0; font: 16px/1.5 system-ui; text-align: center">${text}</p>
</html>
`,
    {
      status,
      headers: {
        ...PUBLIC_HEADERS,
        'Cache-Control': 'no-store',
        // A page that has opened this window must not read its address either: a ticket can be in it (`render/passes.ts`).
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    },
  );

export const NOTHING_HERE = 'There is no page at this address.';
export const nothingHere = (): Response => notice(404, NOTHING_HERE);

export function notNow(reason: unknown): Response {
  console.error(JSON.stringify({ event: 'public_page_failed', message: String(reason) }));
  return notice(503, 'This page cannot be shown at the moment. Try again in a few minutes.');
}
