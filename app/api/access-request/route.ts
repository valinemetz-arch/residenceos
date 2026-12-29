import { NextRequest, NextResponse } from "next/server";
import { notifyOwners } from "@/lib/email";

const esc = (s: unknown) => String(s ?? "").slice(0, 2000).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
const recent = new Map<string, number>();

// Public "request access" form on the login page -> emails the owner(s).
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  if (!b.name || !b.email || !String(b.email).includes("@")) return NextResponse.json({ success: false, message: "Name and email are required" }, { status: 400 });
  const ip = req.headers.get("x-forwarded-for") || "?";
  const last = recent.get(ip) || 0;
  if (Date.now() - last < 30000) return NextResponse.json({ success: false, message: "Please wait a moment" }, { status: 429 });
  recent.set(ip, Date.now());
  const site = process.env.SITE_URL || req.nextUrl.origin;
  await notifyOwners(
    `Access request: ${String(b.name).slice(0, 80)} (${String(b.role || "owner").slice(0, 20)} login)`,
    `<h2>Portal access request</h2>
     <p><strong>${esc(b.name)}</strong> &lt;${esc(b.email)}&gt;${b.phone ? " · " + esc(b.phone) : ""}</p>
     <p>Company / role: ${esc(b.company) || "—"}<br>Login tab: ${esc(b.role)}</p>
     <blockquote style="background:#f4f1ea;padding:10px 14px;border-left:4px solid #2D5016;">${esc(b.message).replace(/\n/g, "<br>") || "(no message)"}</blockquote>
     <p><a href="${site}/admin/users" style="background:#2D5016;color:#fff;padding:10px 18px;text-decoration:none;border-radius:6px;display:inline-block;">Invite them in Users &amp; Access</a></p>`
  );
  return NextResponse.json({ success: true });
}
