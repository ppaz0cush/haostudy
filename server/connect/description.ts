import { z } from '@hono/zod-openapi';
import { cleanName, isNamed, leadsHome, type AiClient, type ConnectRequest } from '@/contract';
import { ApiError } from '../http/errors';

const LARGEST = 64 * 1024;
const LONGEST_WAIT = 5000;

const descriptionSchema = z.object({
  client_id: z.string(),
  client_name: z.string().nullish().catch(null),
  redirect_uris: z.array(z.string()),
  token_endpoint_auth_method: z.string().nullish(),
  token_endpoint_auth_methods_supported: z.array(z.string()).nullish(),
});

/** Fails without an answer in time, also when that arrives byte by byte. Nothing for one that is too large, and stops reading there. */
async function load(address: string): Promise<string | null> {
  const response = await fetch(address, {
    headers: { Accept: 'application/json', 'User-Agent': 'HaoStudy' },
    // Another address would not have been checked.
    redirect: 'manual',
    signal: AbortSignal.timeout(LONGEST_WAIT),
  });
  if (response.status !== 200) {
    await response.body?.cancel();
    throw new Error(`Status ${response.status}`);
  }
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for await (const part of response.body ?? []) {
    size += part.byteLength;
    if (size > LARGEST) return null;
    text += decoder.decode(part, { stream: true });
  }
  return text;
}

/**
 * Asks the host of an AI for its description (a "client ID metadata document"): what the AI is called, and whether the way back is one of those that are named
 * there. Called only after the password was right. Whoever asks learns nothing about what was found at the address.
 */
export async function readName(
  { id, host }: Extract<AiClient, { kind: 'described' }>,
  request: ConnectRequest,
): Promise<string | null> {
  let text: string | null;
  try {
    text = await load(id);
  } catch (error) {
    console.warn(JSON.stringify({ event: 'no_description', host, message: String(error) }));
    // The host of ChatGPT refuses every server that runs on Cloudflare. Then nobody has checked the way back, as for an AI that has registered itself. The page
    // tells the user the same about both: which host gets the answer.
    if (leadsHome(request)) return null;
    throw new ApiError(
      'unavailable',
      `HaoStudy could not find out from ${host} who is asking. Nothing was connected. Try again in a few minutes`,
    );
  }
  const description = text === null ? undefined : parse(text);
  if (description?.client_id !== id) {
    throw new ApiError(
      'refused',
      `What ${host} says about this AI is not valid. Nothing was connected`,
    );
  }
  if (!isNamed(request.redirectUri, description.redirect_uris)) {
    throw new ApiError(
      'refused',
      `${host} does not know the address that you would go back to. Somebody may have changed the link. Nothing was connected`,
    );
  }
  const {
    token_endpoint_auth_method: method,
    token_endpoint_auth_methods_supported: methods,
    client_name: name,
  } = description;
  if (!methods?.includes('none') && (method ?? 'none') !== 'none') {
    throw new ApiError(
      'refused',
      `${host} wants to prove who it is in a way that HaoStudy does not know. Nothing was connected`,
    );
  }
  return cleanName(name);
}

function parse(text: string) {
  try {
    return descriptionSchema.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}
