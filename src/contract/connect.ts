import { z } from 'zod';
import { signInSchema } from './account';
import { MCP_PATH, permissionSchema } from './ai';
import {
  isNamed,
  isOnThisComputer,
  isSafeRedirect,
  readAiClient,
  type AiClient,
} from './ai-client';

/** What an AI wants when it opens the page on which the user lets it in. */
export interface ConnectRequest {
  client: AiClient;
  /** Where the browser goes with the answer. */
  redirectUri: string;
  /** What the AI wants to get back, to recognize its own question. */
  state: string | null;
  /** Only whoever knows what this was made from can use the answer (PKCE). */
  challenge: string;
}

const LONGEST = 8000;

/** Whether an AI means this HaoStudy. Each of them writes it a little differently. */
export function isThisResource(resource: string, origin: string): boolean {
  const addresses = ['', '/', MCP_PATH, `${MCP_PATH}/`].map((path) => origin + path);
  return addresses.includes(resource);
}

/**
 * Reads the part of the address after "?". The page shows what this finds out, and the server asks it again before it lets anybody in.
 * A problem is for the user, and the word in brackets for whoever has built the AI.
 */
export function readConnectRequest(
  search: string,
  origin: string,
): ConnectRequest | { problem: string } {
  const parameters = new URLSearchParams(search);
  const names = [...parameters.keys()].filter((name) => name !== 'resource');
  if (search.length > LONGEST) return { problem: 'It has sent too much.' };
  if (new Set(names).size < names.length) {
    return { problem: 'It has sent something twice, and it is not clear what counts.' };
  }

  const client = readAiClient(parameters.get('client_id') ?? '');
  if (!client) return { problem: 'It does not say who it is (client_id).' };

  const redirectUri = parameters.get('redirect_uri') ?? '';
  if (!isSafeRedirect(redirectUri)) {
    return { problem: 'It does not name a safe address to go back to (redirect_uri).' };
  }
  if (client.kind === 'registered' && !isNamed(redirectUri, client.redirectUris)) {
    return {
      problem:
        'It wants to go back to an address that it has not named before (redirect_uri). Somebody else may have changed the link.',
    };
  }
  if (
    !parameters
      .getAll('resource')
      .filter(Boolean)
      .every((resource) => isThisResource(resource, origin))
  ) {
    return { problem: 'It wants to be connected with something else than HaoStudy (resource).' };
  }
  if (
    parameters.get('response_type') !== 'code' ||
    (parameters.get('response_mode') || 'query') !== 'query'
  ) {
    return { problem: 'It wants an answer that HaoStudy does not give (response_type).' };
  }
  const challenge = parameters.get('code_challenge') ?? '';
  if (parameters.get('code_challenge_method') !== 'S256' || !/^[\w-]{43}$/.test(challenge)) {
    return {
      problem:
        'It does not protect the connection in the way that HaoStudy needs (code_challenge with S256).',
    };
  }
  return { client, redirectUri, state: parameters.get('state'), challenge };
}

/** Where the AI is, as far as somebody else than itself vouches for that. Null for a program on this computer, which cannot prove who it is. */
export function addressOf({ client, redirectUri }: ConnectRequest): string | null {
  if (client.kind === 'described') return client.host;
  return isOnThisComputer(redirectUri) ? null : new URL(redirectUri).host;
}

/** Whether the browser goes back to where the user expects it: to the host that the page names, or to a program on this computer. */
export const leadsHome = (request: ConnectRequest): boolean =>
  isOnThisComputer(request.redirectUri) || new URL(request.redirectUri).host === addressOf(request);

/** The way back with the answer. From "iss", the AI sees that it comes from here and not from somebody else (RFC 9207). */
export function wayBack(
  { redirectUri, state }: ConnectRequest,
  origin: string,
  answer: { code: string } | { error: 'access_denied' },
): string {
  const parameters = new URLSearchParams({
    ...answer,
    ...(state !== null && { state }),
    iss: origin,
  });
  return `${redirectUri}${redirectUri.includes('?') ? '&' : '?'}${parameters}`;
}

export const connectSchema = signInSchema.extend({
  request: z
    .string()
    .max(LONGEST)
    .meta({ description: 'What the AI has added to the address of the page, after "?"' }),
  permission: permissionSchema,
});
