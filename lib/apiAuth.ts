import { timingSafeEqual } from "crypto";
import { checkAdminAccess, requireAuth } from "./auth";

// Write-access gate for internal (owner/admin) API routes.
//
// A request is allowed if EITHER:
//   1. it carries a valid owner/admin login token (Authorization: Bearer ...),
//      which is what the web app sends via authFetch(), or
//   2. it carries the agent API key in an `x-api-key` header matching the
//      AGENT_API_KEY environment variable. This is what lets Claude (or any
//      script you trust) update the site directly.
//
// If AGENT_API_KEY isn't set, the key path is simply disabled (fails closed).
export async function hasWriteAccess(req: Request): Promise<boolean> {
  const expected = process.env.AGENT_API_KEY;
  const provided = req.headers.get("x-api-key");
  if (expected && provided) {
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }

  const auth = await requireAuth(req);
  if (auth && (await checkAdminAccess(auth.userId))) return true;

  return false;
}
