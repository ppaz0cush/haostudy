import { MCP_PATH } from '@/contract';

export const RESOURCE_METADATA = '/.well-known/oauth-protected-resource';

/** Tells an AI where it finds out how to sign in (RFC 9728). `isRefused` when it has sent something that is not valid (any more). */
export const challenge = (origin: string, isRefused: boolean): string =>
  [
    `Bearer resource_metadata="${origin}${RESOURCE_METADATA}${MCP_PATH}"`,
    'scope="read write"',
    ...(isRefused ? ['error="invalid_token"'] : []),
  ].join(', ');
