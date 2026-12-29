import { NextRequest, NextResponse } from "next/server";
import { get } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { getContractorId } from "@/lib/contractorSession";
import { getSignedDocument } from "@/lib/docusign";

// A contractor's own private files: their signed subcontract agreement and the
// bid documents they uploaded (both stored owner-only, so /api/files won't serve them).
export async function GET(req: NextRequest) {
  const contractorId = await getContractorId(req);
  if (!contractorId) return NextResponse.json({ success: false }, { status: 401 });
  const kind = req.nextUrl.searchParams.get("kind");
  const id = req.nextUrl.searchParams.get("id") || "";

  if (kind === "contract") {
    const c = await prisma.contract.findFirst({ where: { id, contractorId } });
    if (!c) return NextResponse.json({ success: false }, { status: 404 });
    if (c.envelopeId && ["signed", "completed"].includes(c.status)) {
      try {
        const pdf = await getSignedDocument(c.envelopeId);
        return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Subcontract Agreement - Nemetz Residence.pdf"` } });
      } catch (e) {
        console.error("signed contract fetch failed", e);
      }
    }
    if (!c.documentUrl) return NextResponse.json({ success: false, message: "Not available yet" }, { status: 404 });
    return stream(c.documentUrl);
  }
  if (kind === "bidDoc") {
    const d = await prisma.document.findFirst({ where: { id, bid: { contractorId } }, select: { fileUrl: true } });
    if (!d) return NextResponse.json({ success: false }, { status: 404 });
    return stream(d.fileUrl);
  }
  return NextResponse.json({ success: false }, { status: 400 });
}

async function stream(url: string) {
  if (!/\.blob\.vercel-storage\.com/.test(url)) return NextResponse.redirect(url);
  const r = await get(url, { access: "private" });
  if (!r || r.statusCode !== 200) return NextResponse.json({ success: false }, { status: 404 });
  return new Response(r.stream, { headers: { "Content-Type": r.blob.contentType, "Content-Disposition": "inline" } });
}
