import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { getLenderViewer, isManager } from "@/lib/lenderAuth";

// PATCH /api/lender/users/:id - {isActive?, password?} for a lender login (owner/admin only)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await getLenderViewer(req);
  if (!v || !isManager(v.role)) return NextResponse.json({ success: false, message: "Not authorized" }, { status: 403 });
  const { id } = await params;
  const target = await prisma.user.findUnique({ where: { id }, select: { role: true } });
  if (!target || target.role !== "lender") return NextResponse.json({ success: false, message: "Lender login not found" }, { status: 404 });
  const body = await req.json();
  const data: { isActive?: boolean; password?: string } = {};
  if (typeof body.isActive === "boolean") data.isActive = body.isActive;
  if (body.password) {
    if (String(body.password).length < 8) return NextResponse.json({ success: false, message: "Password must be at least 8 characters" }, { status: 400 });
    data.password = await hashPassword(String(body.password).trim());
  }
  const user = await prisma.user.update({ where: { id }, data, select: { id: true, email: true, name: true, company: true, isActive: true } });
  return NextResponse.json({ success: true, data: user });
}
