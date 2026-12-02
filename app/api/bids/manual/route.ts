import { NextRequest, NextResponse, after } from "next/server";
import { runBidReview } from "@/lib/bidReview";

export const maxDuration = 300;
import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { hasWriteAccess } from "@/lib/apiAuth";

// POST /api/bids/manual - owner records a bid received outside the portal
// (email/PDF). Creates (or reuses) an offline contractor record so the bid
// shows on the owner Bids page, the budget and the lender portal, and can be
// awarded like any other bid.
// Body: { companyName, tradeId | tradeName, amount, contactName?, email?, phone?,
//         licenseNumber?, notes?, submittedAt?, documentIds?: string[] }
export async function POST(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false, message: "Owner only" }, { status: 401 });
  const b = await req.json();
  if (!b.companyName || !b.amount || !(b.tradeId || b.tradeName)) {
    return NextResponse.json({ success: false, message: "companyName, amount and trade are required" }, { status: 400 });
  }
  const trade = b.tradeId
    ? await prisma.trade.findUnique({ where: { id: b.tradeId } })
    : await prisma.trade.findFirst({ where: { name: b.tradeName } });
  if (!trade) return NextResponse.json({ success: false, message: "Trade not found" }, { status: 400 });
  const project = await prisma.project.findFirst({ orderBy: { createdAt: "asc" } });
  if (!project) return NextResponse.json({ success: false, message: "No project" }, { status: 400 });

  const slug = String(b.companyName).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const email = (b.email ? String(b.email) : `offline-${slug}@bids.1330paseodecaballo.com`).toLowerCase();
  let contractor = await prisma.contractor.findFirst({ where: { OR: [{ email }, { companyName: b.companyName }] } });
  if (!contractor) {
    contractor = await prisma.contractor.create({
      data: {
        email, companyName: b.companyName, contactName: b.contactName || null, phone: b.phone || null,
        licenseNumber: b.licenseNumber || null, password: await hashPassword(randomBytes(16).toString("hex")),
        description: "Bid received outside the portal (entered by owner).",
      },
    });
  }
  await prisma.contractorTrade.upsert({
    where: { contractorId_tradeId: { contractorId: contractor.id, tradeId: trade.id } },
    update: {}, create: { contractorId: contractor.id, tradeId: trade.id },
  }).catch(() => {});

  const bid = await prisma.bid.create({
    data: {
      projectId: project.id, contractorId: contractor.id, tradeId: trade.id, amount: Number(b.amount),
      notes: b.notes || null, status: "pending", submittedAt: b.submittedAt ? new Date(b.submittedAt) : new Date(),
    },
  });
  if (Array.isArray(b.documentIds) && b.documentIds.length) {
    await prisma.document.updateMany({ where: { id: { in: b.documentIds } }, data: { bidId: bid.id } });
  }
  if (!b.skipReview) after(async () => { await runBidReview(bid.id).catch((e) => console.error("bid review", e)); });
  return NextResponse.json({ success: true, data: { bidId: bid.id, contractorId: contractor.id, trade: trade.name } }, { status: 201 });
}
