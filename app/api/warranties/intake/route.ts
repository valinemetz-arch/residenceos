import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";
import { looksLikeProductSpec, processSpecForWarranties } from "@/lib/warrantyIntake";

export const maxDuration = 300;

// POST /api/warranties/intake  { documentId }  -> pull warranty for one spec
//                              { all: true }   -> every spec sheet not yet processed (a few per call)
export async function POST(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  try {
    if (body.documentId) return NextResponse.json({ success: true, data: [await processSpecForWarranties(body.documentId)] });
    const docs = (await prisma.document.findMany({ where: { warrantyCheckedAt: null, NOT: { fileUrl: { contains: "/uploads/document/owner/" } } }, orderBy: { createdAt: "asc" } }))
      .filter((d) => looksLikeProductSpec(d))
      .filter((d) => !(body.skip || []).includes(d.id));
    const batch = docs.slice(0, Math.max(1, Math.min(Number(body.limit) || 3, 6)));
    const out = [];
    for (const d of batch) {
      try {
        out.push(await processSpecForWarranties(d.id));
      } catch (e) {
        out.push({ document: d.name, documentId: d.id, error: e instanceof Error ? e.message : String(e) });
        await prisma.document.update({ where: { id: d.id }, data: { warrantyCheckedAt: new Date() } });
      }
    }
    return NextResponse.json({ success: true, data: out, remaining: docs.length - batch.length });
  } catch (e) {
    console.error("Warranty intake failed:", e);
    return NextResponse.json({ success: false, message: e instanceof Error ? e.message : "Warranty intake failed" }, { status: 500 });
  }
}
