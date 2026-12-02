import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";
import { runBidReview } from "@/lib/bidReview";

export const maxDuration = 300;

// GET  /api/bids/:id/review  – latest review for a bid (owner only)
// POST /api/bids/:id/review  – run the review now (owner only); body {notify?: boolean}
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false, message: "Owner only" }, { status: 401 });
  const { id } = await params;
  const review = await prisma.bidReview.findFirst({ where: { bidId: id }, orderBy: { createdAt: "desc" } });
  return NextResponse.json({ success: true, data: review });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false, message: "Owner only" }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const review = await runBidReview(id, { notify: body.notify !== false });
  return NextResponse.json({ success: review.status === "done", data: review, message: review.status === "done" ? "Review complete" : review.error || "Review failed" });
}
