import { NextRequest, NextResponse } from "next/server";
import { getContractorId } from "@/lib/contractorSession";
import { hasWriteAccess } from "@/lib/apiAuth";
import { verifyContractorLicenses } from "@/lib/cslb";

export const maxDuration = 300;

// POST: a contractor verifies their own license; the owner can pass { contractorId } or { all: true }.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const self = await getContractorId(req);
  const owner = !self && (await hasWriteAccess(req));
  if (!self && !owner) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const ids = self ? [self] : body.all ? undefined : body.contractorId ? [String(body.contractorId)] : [];
  try {
    const results = await verifyContractorLicenses(ids);
    return NextResponse.json({ success: true, data: results });
  } catch (e) {
    return NextResponse.json({ success: false, message: e instanceof Error ? e.message : "CSLB check failed" }, { status: 502 });
  }
}
