import { createRoute, z } from '@hono/zod-openapi';
import {
  addressOf,
  connectSchema,
  isOnThisComputer,
  readConnectRequest,
  wayBack,
  type ConnectRequest,
} from '@/contract';
import { requireOwnOrigin } from '../auth/access';
import { checkPassword } from '../auth/check-password';
import { ApiError } from '../http/errors';
import { answers, body, createRouter } from '../http/router';
import { readName } from './description';
import { letIn } from './tokens';

/** What the list in the settings calls an AI that has no name. A host can have several: ChatGPT, and a program on this computer from the same company. */
const nameless = ({ client, redirectUri }: ConnectRequest): string => {
  if (!isOnThisComputer(redirectUri)) return new URL(redirectUri).host;
  return client.kind === 'described'
    ? client.id.slice('https://'.length)
    : 'A program on your computer';
};

/** What the page asks for when the user lets an AI in. Being signed in is not enough for that, and not needed: the password is. */
export const approvalRoutes = createRouter().openapi(
  createRoute({
    method: 'post',
    path: '/account/connect',
    tags: ['Account'],
    summary: 'Lets an AI in. Only the page /connect does that',
    security: [],
    request: { body: body(connectSchema) },
    responses: answers(
      z.object({
        wayBack: z.string().meta({ description: 'Where the browser goes' }),
      }),
      'The AI can fetch its access now',
    ),
  }),
  async (c) => {
    requireOwnOrigin(c);
    const { request, permission, proof } = c.req.valid('json');
    const { origin } = new URL(c.req.url);
    const asked = readConnectRequest(request, origin);
    if ('problem' in asked) throw new ApiError('bad_request', asked.problem);
    await checkPassword(c, proof);
    const { client, redirectUri, challenge } = asked;
    const name = client.kind === 'described' ? await readName(client, asked) : client.name;
    const address = addressOf(asked);
    const code = await letIn(c.env.DB, {
      name: name ?? nameless(asked),
      permission,
      clientId: client.id,
      address,
      redirectUri,
      challenge,
    });
    return c.json({ wayBack: wayBack(asked, origin, { code }) }, 200);
  },
);
