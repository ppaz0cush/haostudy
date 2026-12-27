/**
 * The slow part of signing in, which makes guessing passwords expensive. It runs where the password is typed,
 * because a request to the server may only use 10 ms of CPU and this takes many times as long. The server
 * only ever sees the result, and stores a hash of it.
 */
export interface PasswordParameters {
  /** Random, base64url. Not secret. */
  salt: string;
  /** Rounds of PBKDF2-SHA-256. */
  iterations: number;
}

/** What OWASP recommends for PBKDF2-SHA-256. The server does not accept less. */
export const MIN_ITERATIONS = 600_000;

export const toBase64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

export const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (character) =>
    character.charCodeAt(0),
  );

/** For a new password. */
export const createPasswordParameters = (): PasswordParameters => ({
  salt: toBase64Url(crypto.getRandomValues(new Uint8Array(16))),
  iterations: MIN_ITERATIONS,
});

/** Proves that somebody knows the password, without telling it. */
export async function deriveProof(
  password: string,
  { salt, iterations }: PasswordParameters,
): Promise<string> {
  // Keyboards and systems write the same accented letter in different ways.
  const secret = new TextEncoder().encode(password.normalize('NFKC'));
  const key = await crypto.subtle.importKey('raw', secret, 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64Url(salt), iterations },
    key,
    256,
  );
  return toBase64Url(new Uint8Array(bits));
}
