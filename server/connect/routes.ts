import type { Context } from 'hono';
import { CONNECT_PATH, isThisResource, MCP_PATH, PERMISSIONS, readAiClient } from '@/contract';
import { allowOtherOrigins } from '../http/cross-origin';
import { requireSmallBody } from '../http/protection';
import { createRouter, type AppEnv } from '../http/router';
import { OAuthError } from './errors';
import { RESOURCE_METADATA } from './metadata';
import { register } from './registration';
import { endConnection, exchangeCode, renew } from './tokens';

/** How AIs sign in. */
export const connectRoutes = createRouter();
connectRoutes.use('/.well-known/*', allowOtherOrigins);
connectRoutes.use('/oauth/*', allowOtherOrigins, requireSmallBody);

for (const path of [RESOURCE_METADATA, `${RESOURCE_METADATA}${MCP_PATH}`]) {
  connectRoutes.get(path, (c) => {
    const { origin } = new URL(c.req.url);
    return c.json({
      resource: `${origin}${MCP_PATH}`,
      authorization_servers: [origin],
      scopes_supported: PERMISSIONS,
      bearer_methods_supported: ['header'],
      resource_name: 'HaoStudy',
    });
  });
}

/** What an AI has to know about the sign-in (RFC 8414). It is the same for all of them. */
connectRoutes.get('/.well-known/oauth-authorization-server', (c) => {
  const { origin } = new URL(c.req.url);
  return c.json({
    issuer: origin,
    authorization_endpoint: `${origin}${CONNECT_PATH}`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    // Some AIs only ask for lasting access when it is named here. They all get it.
    scopes_supported: [...PERMISSIONS, 'offline_access'],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  });
});

connectRoutes.post('/oauth/register', async (c) => c.json(register(await c.req.text()), 201));

/** What an AI has sent as a form, as the standard asks for. */
async function readForm(c: Context<AppEnv>) {
  const type = c.req.header('Content-Type') ?? '';
  if (!/^application\/x-www-form-urlencoded\b/i.test(type)) {
    throw new OAuthError(
      'invalid_request',
      'The body has to be a form (application/x-www-form-urlencoded)',
    );
  }
  const form = new URLSearchParams(await c.req.text());
  const optional = (name: string): string | undefined => {
    const [value, ...more] = form.getAll(name);
    if (more.length > 0) throw new OAuthError('invalid_request', `${name} is there twice`);
    return value || undefined;
  };
  const required = (name: string): string => {
    const value = optional(name);
    if (!value) throw new OAuthError('invalid_request', `${name} is missing`);
    return value;
  };
  return { optional, required, resources: form.getAll('resource').filter(Boolean) };
}

connectRoutes.post('/oauth/token', async (c) => {
  const { optional, required, resources } = await readForm(c);
  const { origin } = new URL(c.req.url);
  if (!resources.every((resource) => isThisResource(resource, origin))) {
    throw new OAuthError('invalid_target', 'resource is not this HaoStudy');
  }
  const grantType = required('grant_type');
  const clientId = required('client_id');
  if (!readAiClient(clientId)) {
    throw new OAuthError('invalid_client', 'client_id is not known. Register again');
  }
  switch (grantType) {
    case 'authorization_code':
      return c.json(
        await exchangeCode(c.env, {
          code: required('code'),
          clientId,
          verifier: required('code_verifier'),
          redirectUri: optional('redirect_uri'),
        }),
      );
    case 'refresh_token':
      return c.json(await renew(c.env, { refreshToken: required('refresh_token'), clientId }));
    default:
      throw new OAuthError(
        'unsupported_grant_type',
        'grant_type has to be authorization_code or refresh_token',
      );
  }
});

/** Ends the connection (RFC 7009), as "Disconnect" in the settings does. */
connectRoutes.post('/oauth/revoke', async (c) => {
  const { optional, required } = await readForm(c);
  await endConnection(c.env.DB, required('token'), optional('client_id'));
  return c.body(null, 200);
});
