import { requireAuth } from "./auth";
import { prisma } from "./prisma";

// Lender portal access: lender logins (read-only) plus owner/admin (who also manage it).
export async function getLenderViewer(req: Request): Promise<{ userId: string; role: string; name: string | null } | null> {
  const auth = await requireAuth(req);
  if (!auth) return null;
  const user = await prisma.user.findUnique({ where: { id: auth.userId }, select: { role: true, isActive: true, name: true } });
  if (!user || !user.isActive || !["lender", "owner", "admin"].includes(user.role)) return null;
  return { userId: auth.userId, role: user.role, name: user.name };
}

export const isManager = (role: string) => role === "owner" || role === "admin";
