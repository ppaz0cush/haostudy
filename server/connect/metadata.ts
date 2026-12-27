import { MCP_PATH } from '@/contract';

export const RESOURCE_METADATA = '/.well-known/oauth-protected-resource';

/**
 * Tells an AI where it finds out how to sign in (RFC 9728). `isRefused` when it has sent something that is not valid (any more).
 *
 * It does not say which scopes there are, although it could: that is in the metadata. Copilot CLI compares them with what it has got, and
 * would open the browser every hour when it may only read, instead of renewing its access.
 */
export const challenge = (origin: string, isRefused: boolean): string =>
  [
    `Bearer resource_metadata="${origin}${RESOURCE_METADATA}${MCP_PATH}"`,
    ...(isRefused ? ['error="invalid_token"'] : []),
  ].join(', ');
