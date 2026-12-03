import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";
import { getContractorId } from "@/lib/contractorSession";
import { cleanFormItems } from "@/lib/bidLineItems";

// GET /api/bid-forms?tradeId=…  → the owner's bid-form line items for that trade (contractors + owner)
export async function GET(req: NextRequest) {
  const tradeId = new URL(req.url).searchParams.get("tradeId");
  if (!(await hasWriteAccess(req)) && !(await getContractorId(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!tradeId) {
    const all = await prisma.tradeBidForm.findMany({ include: { trade: { select: { name: true } } } });
    return NextResponse.json({ data: all });
  }
  const form = await prisma.tradeBidForm.findUnique({ where: { tradeId } });
  return NextResponse.json({ data: form });
}

// PUT /api/bid-forms  { tradeId | tradeName, title?, sourceDoc?, items:[{label,unit}] }  (owner / agent key)
export async function PUT(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const b = await req.json();
  const trade = b.tradeId
    ? await prisma.trade.findUnique({ where: { id: String(b.tradeId) } })
    : await prisma.trade.findUnique({ where: { name: String(b.tradeName || "") } });
  if (!trade) return NextResponse.json({ error: "Trade not found" }, { status: 404 });
  const items = cleanFormItems(b.items);
  if (!items.length) return NextResponse.json({ error: "items required" }, { status: 400 });
  const data = { title: b.title ? String(b.title).slice(0, 200) : null, sourceDoc: b.sourceDoc ? String(b.sourceDoc).slice(0, 300) : null, items };
  const form = await prisma.tradeBidForm.upsert({ where: { tradeId: trade.id }, create: { tradeId: trade.id, ...data }, update: data });
  return NextResponse.json({ data: form });
}
