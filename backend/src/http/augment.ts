import type { AuthInfo } from '../auth/middleware.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Correlation id, also returned in `X-Request-Id` and in every error body. */
      id: string;
      /** Keyed hash of the client address (IPv6 collapsed to its /64). Never the address itself. */
      ipHash: string;
      uaHash: string;
      auth?: AuthInfo;
    }
  }
}
export {};
