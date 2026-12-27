import { z } from '@hono/zod-openapi';
import { cleanName, isSafeRedirect, toClientId } from '@/contract';
import { OAuthError } from './errors';

/** So that the id, which contains them, still fits into an address. */
const MOST_ADDRESSES = 10;
const LONGEST_ADDRESSES = 1500;

/** AIs send much more, and some of it is not possible here. The answer says what is. */
const registrationSchema = z.object({
  redirect_uris: z.array(z.string()).min(1),
  client_name: z.string().nullish(),
});

/** What an AI says about itself (RFC 7591). Nothing is stored: its id contains all of it, and is checked when the AI uses it. */
export function register(text: string) {
  let given: unknown;
  try {
    given = JSON.parse(text);
  } catch {
    throw new OAuthError('invalid_client_metadata', 'The body has to be JSON');
  }
  const { data, error } = registrationSchema.safeParse(given);
  if (!data) {
    const isAddress = error.issues.some(({ path }) => path[0] === 'redirect_uris');
    throw isAddress
      ? new OAuthError('invalid_redirect_uri', 'redirect_uris has to be a list of addresses')
      : new OAuthError('invalid_client_metadata', 'It has to be an object, client_name a text');
  }
  // Some programs also name addresses that only they themselves can open. They use one of the others then.
  const redirectUris = data.redirect_uris.filter(isSafeRedirect);
  if (redirectUris.length === 0) {
    throw new OAuthError(
      'invalid_redirect_uri',
      'At least one of redirect_uris has to begin with https://, or with http:// and lead to localhost, 127.0.0.1 or [::1]. Without a user name and a fragment',
    );
  }
  if (redirectUris.length > MOST_ADDRESSES || redirectUris.join('').length > LONGEST_ADDRESSES) {
    throw new OAuthError(
      'invalid_redirect_uri',
      `redirect_uris can have ${MOST_ADDRESSES} addresses with ${LONGEST_ADDRESSES} characters in total`,
    );
  }
  const name = cleanName(data.client_name);
  return {
    client_id: toClientId(name, redirectUris),
    client_id_issued_at: Math.floor(Date.now() / 1000),
    ...(name && { client_name: name }),
    redirect_uris: redirectUris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  };
}
