import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";
import { CONTRACTOR_JWT_SECRET, OWNER_JWT_SECRET } from "@/lib/secrets";

// Central access control for every /api route and the owner app pages.
//
// Most route handlers predate any login check, so instead of patching ~80
// handlers one by one, every request passes through here first and is
// matched against the rules below. Handlers that already check access
// (bids, lender, budget writes...) keep doing so; this is the outer wall.
//
// Who can be signed in:
//   owner  - owner/admin user (Bearer token or owner_token cookie) or the agent API key
//   viewer - viewer user: read-only
//   lender - lender user: lender portal + its files
//   contractor - contractor portal cookie ("token")

type Who =
  | { kind: "owner"; id: string | null }
  | { kind: "viewer"; id: string }
  | { kind: "lender"; id: string }
  | { kind: "contractor"; id: string }
  | { kind: "anon" };

const OWNER_SECRET = OWNER_JWT_SECRET;
const CONTRACTOR_SECRET = CONTRACTOR_JWT_SECRET;
const OWNER_ONLY_FILES = "/uploads/document/owner/";

function agentKeyOk(req: NextRequest) {
  const expected = process.env.AGENT_API_KEY;
  const provided = req.headers.get("x-api-key");
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Who a signed-in user/contractor is, cached per server instance for a
// minute. A single page can fire dozens of requests at once (every photo
// thumbnail is an /api/files call); looking each one up in the database
// exhausted its connections. Signature checks still run on every request;
// only the role/existence lookup is cached, so deactivating a user takes
// effect within CACHE_MS.
const CACHE_MS = 60_000;
const roleCache = new Map<string, { at: number; role: string | null }>();
const contractorCache = new Map<string, { at: number; exists: boolean }>();
const inflight = new Map<string, Promise<unknown>>();

// One shared lookup per key at a time, retried once on a database hiccup
// (cold-start bursts can briefly exhaust connections).
function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  const running = inflight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const attempt = () => load();
  const p = attempt()
    .catch(() => new Promise((r) => setTimeout(r, 250)).then(attempt))
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

async function userRole(userId: string): Promise<string | null> {
  const hit = roleCache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.role;
  const role = await once(`u:${userId}`, async () => {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, isActive: true } });
    return user?.isActive ? user.role : null;
  });
  roleCache.set(userId, { at: Date.now(), role });
  return role;
}

async function contractorExists(id: string): Promise<boolean> {
  const hit = contractorCache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.exists;
  const exists = await once(`c:${id}`, async () => !!(await prisma.contractor.findUnique({ where: { id }, select: { id: true } })));
  contractorCache.set(id, { at: Date.now(), exists });
  return exists;
}

async function whoIs(req: NextRequest): Promise<Who> {
  if (agentKeyOk(req)) return { kind: "owner", id: null };

  const auth = req.headers.get("authorization");
  const userToken = auth?.startsWith("Bearer ") ? auth.slice(7) : req.cookies.get("owner_token")?.value;
  if (userToken) {
    try {
      const { payload } = await jwtVerify(userToken, OWNER_SECRET);
      const userId = payload.userId as string | undefined;
      if (userId) {
        const role = await userRole(userId);
        if (role === "owner" || role === "admin") return { kind: "owner", id: userId };
        if (role === "lender") return { kind: "lender", id: userId };
        if (role) return { kind: "viewer", id: userId };
      }
    } catch (e) {
      if (!(e instanceof Error && /JWS|JWT|signature/i.test(e.name + e.message))) console.error("[proxy] user lookup failed", e);
    }
  }

  const contractorToken = req.cookies.get("token")?.value;
  if (contractorToken) {
    try {
      const { payload } = await jwtVerify(contractorToken, CONTRACTOR_SECRET);
      const id = payload.sub;
      if (id && (await contractorExists(id))) return { kind: "contractor", id };
    } catch (e) {
      if (!(e instanceof Error && /JWS|JWT|signature/i.test(e.name + e.message))) console.error("[proxy] contractor lookup failed", e);
    }
  }
  return { kind: "anon" };
}

// Valid owner/user or contractor token signature, without a database lookup.
async function hasValidSignature(req: NextRequest): Promise<boolean> {
  if (agentKeyOk(req)) return true;
  const auth = req.headers.get("authorization");
  const userToken = auth?.startsWith("Bearer ") ? auth.slice(7) : req.cookies.get("owner_token")?.value;
  if (userToken) {
    try {
      await jwtVerify(userToken, OWNER_SECRET);
      return true;
    } catch {}
  }
  const contractorToken = req.cookies.get("token")?.value;
  if (contractorToken) {
    try {
      await jwtVerify(contractorToken, CONTRACTOR_SECRET);
      return true;
    } catch {}
  }
  return false;
}

const test = (path: string, patterns: RegExp[]) => patterns.some((re) => re.test(path));

// Open to anyone (the handler does its own checks, if any).
const PUBLIC_ANY = [
  /^auth\/(login|logout|change-password)$/, // change-password checks the token + current password itself
  /^auth\/contractor\/(login|signup|me)$/,
  /^admin\/signup$/,
  /^access-request$/, // login-page "contact Vali for access" form (rate-limited in the handler)
  /^admin\/invitations\/[^/]+$/,
  /^webhooks\/docusign$/,
  /^cron\//,
  /^lender\//,
];
// Readable by anyone: the trade list on the contractor sign-up form.
const PUBLIC_GET = [/^trades$/];

// Readable only by the owner/admin (financial and internal data).
const OWNER_ONLY_GET = [
  /^budget-items(\/|$)/,
  /^dashboard$/,
  /^analysis\//,
  /^contracts\/project\//,
  /^contracts\/[^/]+\/status$/,
  /^trade-access$/,
  /^assignees$/,
  /^admin\//,
];

// Writes a signed-in contractor may make (handlers scope them to the
// contractor). Method-specific: e.g. a contractor may upload a photo (POST)
// but never delete or edit one.
const CONTRACTOR_POSTS = [
  /^bids$/,
  /^contractor\/(trades|track-access|extract-info|enrich|verify-license|change-orders|supplier-waivers)$/,
  /^documents$/,
  /^photos$/,
  /^upload$/,
  /^upload\/client$/,
  /^messages$/,
];
const CONTRACTOR_PUTS = [/^contractor\/profile$/, /^contractor\/tasks\/[^/]+$/];

const deny = (status: 401 | 403) =>
  NextResponse.json({ success: false, message: status === 401 ? "Sign in required" : "Not allowed" }, { status });

async function guardApi(req: NextRequest) {
  const path = req.nextUrl.pathname.replace(/^\/api\//, "").replace(/\/$/, "");
  const method = req.method.toUpperCase();
  const isRead = method === "GET" || method === "HEAD";

  if (method === "OPTIONS" || test(path, PUBLIC_ANY)) return NextResponse.next();
  if (isRead && test(path, PUBLIC_GET)) return NextResponse.next();

  // Ordinary files (photos, plans, specs) only need a valid sign-in, checked
  // by signature alone: a page of thumbnails fires dozens of these at once,
  // and a database lookup per image is what overloaded the connections.
  // Owner-only files still go through the full role check below.
  if (isRead && path === "files" && !(req.nextUrl.searchParams.get("url") || "").includes(OWNER_ONLY_FILES)) {
    return (await hasValidSignature(req)) ? NextResponse.next() : deny(401);
  }

  const who = await whoIs(req);
  if (who.kind === "anon") return deny(401);
  if (who.kind === "owner") return NextResponse.next();

  if (isRead) {
    if (test(path, OWNER_ONLY_GET)) return deny(403);

    // Owner-only files (bids, contracts, due diligence): owner, or the lender
    // for the documents shared on the lender portal.
    if (path === "files") {
      const url = req.nextUrl.searchParams.get("url") || "";
      if (url.includes(OWNER_ONLY_FILES) && who.kind !== "lender") return deny(403);
      return NextResponse.next();
    }
    if (who.kind === "lender") return deny(403); // lenders only use /api/lender/* and files

    if (who.kind === "contractor") {
      // A contractor only ever reads their own contracts and conversation.
      const m = path.match(/^contracts\/contractor\/([^/]+)$/);
      if (m && m[1] !== who.id) return deny(403);
      if (path === "messages") {
        const url = req.nextUrl.clone();
        url.searchParams.set("contractorId", who.id);
        return NextResponse.rewrite(url);
      }
    }
    return NextResponse.next();
  }

  // Writes
  if (who.kind === "contractor") {
    if (method === "POST" && test(path, CONTRACTOR_POSTS)) return NextResponse.next();
    if (method === "PUT" && test(path, CONTRACTOR_PUTS)) return NextResponse.next();
  }
  return deny(403);
}

// Owner app pages: send signed-out visitors to the login page.
async function guardOwnerPages(req: NextRequest) {
  const who = await whoIs(req);
  if (who.kind === "owner" || who.kind === "viewer") return NextResponse.next();
  const login = req.nextUrl.clone();
  login.pathname = "/";
  login.search = "";
  return NextResponse.redirect(login);
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/")) return guardApi(req);
  if (pathname.startsWith("/admin/signup")) return NextResponse.next();
  return guardOwnerPages(req);
}

export const config = {
  matcher: ["/api/:path*", "/app/:path*", "/app", "/admin/:path*", "/admin"],
};
