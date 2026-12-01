import { NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { prisma } from "@/lib/prisma";
import { CONTRACTOR_JWT_SECRET } from "@/lib/secrets";

const JWT_SECRET = CONTRACTOR_JWT_SECRET;

// Returns the logged-in contractor's id from the portal's "token" cookie, or null.
export async function getContractorId(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get("token")?.value;
  if (!token) return null;
  try {
    const v = await jwtVerify(token, JWT_SECRET);
    const id = v.payload.sub as string | undefined;
    if (!id) return null;
    const c = await prisma.contractor.findUnique({ where: { id }, select: { id: true } });
    return c?.id || null;
  } catch {
    return null;
  }
}
