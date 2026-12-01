import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { getLenderViewer, isManager } from "@/lib/lenderAuth";

// GET /api/lender/users - list lender logins (owner/admin only)
export async function GET(req: NextRequest) {
  const v = await getLenderViewer(req);
  if (!v || !isManager(v.role)) return NextResponse.json({ success: false, message: "Not authorized" }, { status: 403 });
  const users = await prisma.user.findMany({
    where: { role: "lender" },
    orderBy: { createdAt: "desc" },
    select: { id: true, email: true, name: true, company: true, isActive: true, lastLoginAt: true, createdAt: true },
  });
  return NextResponse.json({ success: true, data: users });
}

// POST /api/lender/users - create a lender login {email, name, company, password}
export async function POST(req: NextRequest) {
  const v = await getLenderViewer(req);
  if (!v || !isManager(v.role)) return NextResponse.json({ success: false, message: "Not authorized" }, { status: 403 });
  const { email, name, company, password } = await req.json();
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized.includes("@")) return NextResponse.json({ success: false, message: "Valid email is required" }, { status: 400 });
  if (!password || String(password).length < 8) return NextResponse.json({ success: false, message: "Password must be at least 8 characters" }, { status: 400 });
  const existing = await prisma.user.findUnique({ where: { email: normalized } });
  if (existing) return NextResponse.json({ success: false, message: "A login with that email already exists" }, { status: 409 });
  const user = await prisma.user.create({
    data: { email: normalized, name: name || null, company: company || null, role: "lender", password: await hashPassword(String(password).trim()), createdBy: v.userId },
    select: { id: true, email: true, name: true, company: true, isActive: true, createdAt: true },
  });
  return NextResponse.json({ success: true, data: user }, { status: 201 });
}
