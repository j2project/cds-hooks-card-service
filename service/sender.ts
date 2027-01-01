import { createLocalJWKSet, decodeJwt, jwtVerify } from 'jose';
import type { JWK } from 'jose';

/** A record system that may ask, with its public keys. Both come from the settings of the service. */
export interface Sender {
  readonly name: string;
  readonly keys: readonly JWK[];
}

/** Fixed here. What the signature says about itself doesn’t count, and neither does an address for keys (`jku`). */
const ALGORITHMS = ['ES384', 'RS384'];
/** Our own limit, in seconds. The standard sets none. */
export const LONGEST = 5 * 60;
/** Two computers never agree to the second, and some senders round up. */
const AHEAD = 5;

export type SenderCheck = (header: string | null, receiver: string) => Promise<boolean>;

/** Says only yes or no. A stranger doesn’t learn which part of the signature was wrong. */
export function createSenderCheck(senders: readonly Sender[], now: () => Date): SenderCheck {
  const keysOf = new Map(senders.map((s) => [s.name, createLocalJWKSet({ keys: [...s.keys] })]));
  /** Each number and the second it ends. After a restart this is empty. */
  const used = new Map<string, number>();

  return async (header, receiver) => {
    const token = /^Bearer (\S+)$/i.exec(header ?? '')?.[1];
    if (token === undefined) return false;
    try {
      // Not trusted yet. It only picks whose key has to fit.
      const issuer = decodeJwt(token).iss;
      const keys = issuer === undefined ? undefined : keysOf.get(issuer);
      if (!issuer || !keys) return false;
      const { payload, protectedHeader } = await jwtVerify(token, keys, {
        algorithms: ALGORITHMS,
        audience: receiver,
        issuer,
        currentDate: now(),
        requiredClaims: ['exp', 'iat', 'jti'],
      });

      // A signature for two services could be used at the second one by whoever runs the first.
      if ([payload.aud].flat().length !== 1) return false;
      const { exp = 0, iat = 0, jti } = payload;
      const second = now().getTime() / 1000;
      // From the future, or for too long. Together they also keep the end close.
      if (iat > second + AHEAD || exp - iat > LONGEST) return false;
      if (typeof jti !== 'string' || jti === '' || jti.length > 200) return false;
      if (!protectedHeader.kid) return false;

      for (const [key, end] of used) if (end <= second) used.delete(key);
      // No waiting between looking and writing, or two copies sent together would both pass.
      const key = `${issuer} ${jti}`;
      if (used.has(key)) return false;
      used.set(key, exp);
      return true;
    } catch {
      // The package throws for each way a signature can be wrong. For the sender all of them are one answer: 401.
      return false;
    }
  };
}
