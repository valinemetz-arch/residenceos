import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";

// PATCH /api/bids/:id – owner edits a pending bid's amount, trade or notes
// (e.g. splitting a combined quote into one bid per trade so each lands on
// its own budget line).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false, message: "Owner only" }, { status: 401 });
  const { id } = await params;
  const b = await req.json();
  const bid = await prisma.bid.findUnique({ where: { id } });
  if (!bid) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });
  if (bid.status !== "pending") return NextResponse.json({ success: false, message: "Only pending bids can be edited" }, { status: 409 });
  const data: Record<string, unknown> = {};
  if (b.amount !== undefined) data.amount = Number(b.amount);
  if (b.tradeId !== undefined) data.tradeId = b.tradeId || null;
  if (b.notes !== undefined) data.notes = b.notes || null;
  const updated = await prisma.bid.update({ where: { id }, data });
  return NextResponse.json({ success: true, data: updated });
}
