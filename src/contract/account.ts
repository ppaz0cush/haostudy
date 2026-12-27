import { z } from 'zod';
import type { IsoDateTime } from '@/domain';
import { permissionSchema, type Permission } from './ai';
import { MIN_ITERATIONS, type PasswordParameters } from './password';

/** Everything around signing in, as the app and the server say it to each other. */
const proof = z
  .string()
  .regex(/^[\w-]{43}$/)
  .meta({ description: '256 bits from PBKDF2-SHA-256 of the password, as base64url' });

export const newPasswordSchema = z.object({
  salt: z
    .string()
    .regex(/^[\w-]{22,}$/)
    .meta({ description: 'At least 128 random bits, as base64url' }),
  iterations: z.int().min(MIN_ITERATIONS).max(10_000_000),
  proof,
});

export const signInSchema = z.object({ proof });
export const changePasswordSchema = z.object({ current: proof, next: newPasswordSchema });
export const newKeySchema = z.object({
  name: z.string().trim().min(1).max(60),
  proof,
  permission: permissionSchema
    .default('write')
    .meta({ description: 'Whether it may also change things' }),
});
export const accessChangeSchema = z.object({ permission: permissionSchema });

/** The answer to signing in. */
export interface SignedIn {
  /** The half of the session that the page has to keep (`SESSION_HEADER`); null when the cookie is enough. */
  half: string | null;
}

export interface AccountStatus {
  isSignedIn: boolean;
  /** How to derive the proof; null when there is no password yet. */
  password: PasswordParameters | null;
  /** Whether the first password can be chosen in the app. In production, only the owner's tools can set it. */
  canSetUp: boolean;
  /** Where the data is: on this computer or at Cloudflare. */
  environment: 'local' | 'production';
}

/** A browser that is signed in, a key for programs, or an AI that the user has connected. */
export interface AccessEntry {
  id: string;
  kind: 'browser' | 'key' | 'ai';
  name: string;
  /** A browser may always do everything. */
  permission: Permission;
  /** Where an AI is, for example "chatgpt.com". Null for all others. */
  address: string | null;
  createdAt: IsoDateTime;
  lastUsedAt: IsoDateTime;
  isCurrent: boolean;
}
