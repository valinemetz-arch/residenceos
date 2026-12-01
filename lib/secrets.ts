import { randomBytes } from "crypto";

// Signing secrets for login tokens.
//
// There is deliberately no hard-coded fallback: this repo is public, so a
// default like "your-secret-key" would let anyone mint a valid token. If a
// secret is missing, a random one is used instead - tokens then simply fail
// to verify (fail closed) rather than being forgeable.
const encoder = new TextEncoder();

function secret(value: string | undefined, name: string): Uint8Array {
  if (value) return encoder.encode(value);
  console.warn(`[secrets] ${name} is not set - logins signed with it will not work.`);
  return new Uint8Array(randomBytes(32));
}

// Contractor portal session ("token" cookie).
export const CONTRACTOR_JWT_SECRET = secret(process.env.JWT_SECRET, "JWT_SECRET");

// Owner / admin / viewer / lender session (Bearer token + owner_token cookie).
// Uses NEXTAUTH_SECRET when set, else a value derived from JWT_SECRET so it
// is still secret but never interchangeable with a contractor token.
export const OWNER_JWT_SECRET = secret(
  process.env.NEXTAUTH_SECRET || (process.env.JWT_SECRET ? `${process.env.JWT_SECRET}:owner-session` : undefined),
  "NEXTAUTH_SECRET (or JWT_SECRET)"
);
