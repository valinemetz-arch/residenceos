import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";
import { enrichContractor } from "@/lib/contractorEnrich";

export const maxDuration = 60;

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET || "your-secret-key-change-in-production");

// POST /api/contractor/enrich
// - A logged-in contractor refreshes their own profile (optionally saving a new website / license # first).
// - The owner/admin (or agent API key) can refresh any contractor by passing contractorId.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    let contractorId: string | null = null;

    const token = req.cookies.get("token")?.value;
    if (token) {
      try {
        const v = await jwtVerify(token, JWT_SECRET);
        const id = v.payload.sub as string | undefined;
        if (id && (await prisma.contractor.findUnique({ where: { id }, select: { id: true } }))) contractorId = id;
      } catch {
        /* not a contractor session */
      }
    }
    if (!contractorId && body.contractorId && (await hasWriteAccess(req))) contractorId = body.contractorId;
    if (!contractorId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const patch: Record<string, string> = {};
    if (typeof body.website === "string" && body.website.trim()) patch.website = body.website.trim();
    if (typeof body.licenseNumber === "string" && body.licenseNumber.replace(/\D/g, "")) patch.licenseNumber = body.licenseNumber.replace(/\D/g, "");
    if (Object.keys(patch).length) await prisma.contractor.update({ where: { id: contractorId }, data: patch });

    const result = await enrichContractor(contractorId);
    const { password: _pw, ...contractor } = result.contractor as typeof result.contractor & { password?: string };
    return NextResponse.json({ success: true, data: { contractor, foundWebsite: !!result.site, foundLicense: !!result.license?.status, logoStored: result.logoStored } });
  } catch (error) {
    console.error("Enrich error:", error);
    return NextResponse.json({ success: false, message: "Could not build profile" }, { status: 500 });
  }
}
