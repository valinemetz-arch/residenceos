import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyToken, verifyPassword, hashPassword } from "@/lib/auth";

// POST /api/auth/change-password { currentPassword, newPassword }
// For any signed-in owner/admin/viewer/lender user (Bearer token or the
// owner_token cookie). Requires the current password.
export async function POST(req: NextRequest) {
  const header = req.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : req.cookies.get("owner_token")?.value;
  const auth = token ? await verifyToken(token) : null;
  if (!auth?.userId) {
    return NextResponse.json({ success: false, message: "Sign in required" }, { status: 401 });
  }

  const { currentPassword, newPassword } = await req.json().catch(() => ({}));
  if (!currentPassword || !newPassword) {
    return NextResponse.json({ success: false, message: "Current and new password are required" }, { status: 400 });
  }
  const next = String(newPassword);
  if (next.length < 10) {
    return NextResponse.json({ success: false, message: "New password must be at least 10 characters" }, { status: 400 });
  }
  if (next === "demo123" || next === String(currentPassword)) {
    return NextResponse.json({ success: false, message: "Choose a new password" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id: auth.userId }, select: { id: true, password: true, isActive: true } });
  if (!user?.isActive || !(await verifyPassword(String(currentPassword), user.password))) {
    return NextResponse.json({ success: false, message: "Current password is incorrect" }, { status: 403 });
  }

  await prisma.user.update({ where: { id: user.id }, data: { password: await hashPassword(next) } });
  return NextResponse.json({ success: true, message: "Password changed" });
}
