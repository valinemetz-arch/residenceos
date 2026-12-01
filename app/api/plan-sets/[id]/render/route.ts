import { NextRequest, NextResponse } from "next/server";
import { get, put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { successResponse, errorResponse } from "@/lib/api";
import { renderPdfPageRange } from "@/lib/pdf-render";

export const maxDuration = 300;

// POST /api/plan-sets/[id]/render - render the next few pages of a plan set.
//
// Rendering a full submittal set in one request (POST /api/plan-sets) can
// run past the function time limit, leaving the set stuck in "rendering"
// with no pages. This picks up after the last saved page and renders a small
// batch, so calling it repeatedly until `done` finishes any size of set.
// Owner-only (proxy.ts gates all writes).
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const batch = Math.min(Math.max(Number(body.batch) || 3, 1), 10);

    const planSet = await prisma.planSet.findUnique({
      where: { id },
      include: { document: true, pages: { select: { pageNumber: true } } },
    });
    if (!planSet) return NextResponse.json(errorResponse("Plan set not found"), { status: 404 });
    if (!planSet.document?.fileUrl) {
      return NextResponse.json(errorResponse("Plan set has no source PDF"), { status: 400 });
    }

    const pdfBlob = await get(planSet.document.fileUrl, { access: "private" });
    if (!pdfBlob || pdfBlob.statusCode !== 200) {
      return NextResponse.json(errorResponse("Failed to retrieve the plan PDF"), { status: 500 });
    }
    const pdfBuffer = Buffer.from(await new Response(pdfBlob.stream).arrayBuffer());

    const done = new Set(planSet.pages.map((p) => p.pageNumber));
    const next = done.size ? Math.max(...done) + 1 : 1;
    const { numPages, pages } = await renderPdfPageRange(pdfBuffer, next, next + batch - 1);

    for (const page of pages) {
      if (done.has(page.pageNumber)) continue;
      const pageBlob = await put(`plan-sets/${planSet.id}/page-${page.pageNumber}.png`, page.pngBuffer, {
        access: "private",
        addRandomSuffix: true,
        contentType: "image/png",
      });
      await prisma.planPage.create({
        data: { planSetId: planSet.id, pageNumber: page.pageNumber, imageUrl: pageBlob.url, status: "pending" },
      });
    }

    const rendered = done.size + pages.length;
    const finished = rendered >= numPages;
    if (finished && planSet.status === "rendering") {
      await prisma.planSet.update({ where: { id: planSet.id }, data: { status: "extracting" } });
    }

    return NextResponse.json(successResponse({ rendered, total: numPages, done: finished }));
  } catch (error) {
    console.error("Plan set render batch failed:", error);
    return NextResponse.json(errorResponse("Failed to render plan pages"), { status: 500 });
  }
}
