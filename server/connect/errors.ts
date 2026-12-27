import type { ErrorCode } from '@/contract';
import { ApiError } from '../http/errors';

/** How the standards call what can go wrong (RFC 6749, 7591 and 8707). An AI decides by it what it does next. */
type OAuthCode =
  | 'invalid_request'
  | 'invalid_client'
  /** The AI has to ask the user again. */
  | 'invalid_grant'
  | 'unsupported_grant_type'
  | 'invalid_target'
  | 'invalid_redirect_uri'
  | 'invalid_client_metadata'
  /** It keeps what it has, and tries again later. */
  | 'temporarily_unavailable';

export class OAuthError extends ApiError {
  override name = 'OAuthError';
  readonly standardCode: OAuthCode;
  constructor(
    standardCode: OAuthCode,
    message: string,
    code: ErrorCode = 'bad_request',
    headers?: Record<string, string>,
  ) {
    super(code, message, undefined, headers);
    this.standardCode = standardCode;
  }
}

/** The form in which an AI understands an error. What has nothing to do with it must not make it forget its connection. */
export function toOAuthAnswer(error: ApiError): Response {
  const { status, message, headers } = error;
  const others = status < 500 ? 'invalid_request' : 'temporarily_unavailable';
  const code = error instanceof OAuthError ? error.standardCode : others;
  return Response.json({ error: code, error_description: message }, { status, headers });
}
