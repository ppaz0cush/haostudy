import { CONNECT_PATH, MCP_PATH, PERMISSIONS } from '@/contract';
import { allowOtherOrigins } from '../http/cross-origin';
import { createRouter } from '../http/router';
import { RESOURCE_METADATA } from './metadata';

/** How AIs sign in. */
export const connectRoutes = createRouter();
connectRoutes.use('/.well-known/*', allowOtherOrigins);
connectRoutes.use('/oauth/*', allowOtherOrigins);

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
