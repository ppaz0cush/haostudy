import type { Id, Space } from '@/domain';
import type { Env } from '../env';

/** The words that `public_links` has for what can be public. */
export type KindName = 'concept' | 'render';

/** What a link opens. */
export interface Target {
  link: string;
  kind: string;
  id: Id;
  /** Where it is, and null for what belongs to no workspace. */
  space: Space | null;
}

export type PublicEnv = Pick<Env, 'DB' | 'FILES' | 'ASSETS' | 'ENVIRONMENT' | 'RENDER_ADDRESS'>;

export interface PublicRequest {
  request: Request;
  env: PublicEnv;
  target: Target;
  /** What stands behind the link in the address, in parts: ["drw_1"] for `/cpt_1/drw_1`. */
  rest: readonly string[];
}

/** What strangers get when they open the link. Null when there is nothing for them after all. It answers GET and HEAD, and nobody has to take care of HEAD. */
export type Kind = (asked: PublicRequest) => Promise<Response | null>;
