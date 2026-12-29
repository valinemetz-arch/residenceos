import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getContractorId } from "@/lib/contractorSession";
import { effectiveTradeIds } from "@/lib/contractorTrades";
import { contractorDocumentWhere } from "@/lib/contractorDocs";
import { buildSchedule } from "@/lib/schedule";

// Everything a subcontractor needs for their trade(s), and nothing else:
// project overview (location, bid deadline, timeline, their trade's start),
// selections/specs, confirmed takeoff quantities, plans & specs grouped by
// trade, the owner's reference images for their trade, and a bid checklist.
// (Pinterest/Instagram inspiration photos are owner-only and never shown.)
export async function GET(req: NextRequest) {
  const contractorId = await getContractorId(req);
  if (!contractorId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  // A general contractor sees every trade's scope (see lib/contractorTrades.ts).
  const { tradeIds, myTrades, isGeneralContractor } = await effectiveTradeIds(contractorId);

  const grants = tradeIds.length ? await prisma.tradeResourceAccess.findMany({ where: { tradeId: { in: tradeIds } } }) : [];
  const granted = (type: string) => grants.filter((g) => g.resourceType === type).map((g) => g.resourceId);
  const docScope = await contractorDocumentWhere(tradeIds, contractorId);

  const [assets, takeoff, documents, refImages, house, tradeInfo, me, myBids] = await Promise.all([
    prisma.asset.findMany({
      where: { OR: [{ tradeId: { in: tradeIds } }, { id: { in: granted("asset") } }] },
      select: { id: true, name: true, manufacturer: true, model: true, finish: true, size: true, notes: true, manualUrl: true, trade: { select: { name: true } }, space: { select: { id: true, name: true } }, documents: { select: { id: true, name: true, fileUrl: true } } },
      orderBy: [{ space: { name: "asc" } }, { name: "asc" }],
    }),
    prisma.takeoffItem.findMany({ where: { tradeId: { in: tradeIds }, status: "confirmed" }, select: { id: true, description: true, quantity: true, unit: true, trade: { select: { name: true } } } }),
    prisma.document.findMany({ where: docScope.where, select: { id: true, name: true, type: true, fileUrl: true, tradeId: true }, orderBy: { name: "asc" } }),
    tradeIds.length ? prisma.photo.findMany({ where: { tradeRefId: { in: tradeIds } }, select: { id: true, url: true, caption: true, tradeRefId: true }, orderBy: { createdAt: "asc" } }) : Promise.resolve([]),
    prisma.project.findFirst({ where: { status: "active" }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, address: true, phase: true, gateCode: true, description: true, bidDueDate: true, startDate: true, endDate: true, timelineNotes: true } }),
    prisma.trade.findMany({ where: { id: { in: myTrades.map((t) => t.id) } }, select: { id: true, name: true, expectedStart: true } }),
    prisma.contractor.findUnique({ where: { id: contractorId }, select: { licenseNumber: true, licenseStatus: true, licenseVerifiedAt: true, licenseExpiry: true, insuranceDocument: true, insuranceExpiry: true, profileData: true } }),
    prisma.bid.findMany({ where: { contractorId }, select: { id: true, tradeId: true, status: true, amount: true, workingDays: true, submittedAt: true, trade: { select: { name: true } }, documents: { select: { id: true, name: true } }, contract: { select: { id: true, status: true, signedAt: true } } } }),
  ]);
  const awardedBids = myBids.filter((b) => b.status === "approved");
  const schedule = awardedBids.length ? await buildSchedule() : null;

  const grantedDocs = new Set(granted("document"));
  const docTrade = (d: { id: string; tradeId: string | null }) => {
    if (d.tradeId && tradeIds.includes(d.tradeId)) return [d.tradeId];
    return grants.filter((g) => g.resourceType === "document" && g.resourceId === d.id).map((g) => g.tradeId);
  };
  // One group per trade the sub bids: plans & specs for that trade only.
  const byTrade = myTrades.map((t) => ({
    tradeId: t.id,
    trade: t.name,
    docs: documents.filter((d) => docTrade(d).includes(t.id)),
  }));
  const general = documents.filter((d) => !d.tradeId && !grantedDocs.has(d.id));
  const cslb = ((me?.profileData as Record<string, unknown> | null)?.cslb || null) as Record<string, unknown> | null;

  return NextResponse.json({
    success: true,
    data: {
      trades: tradeInfo.map((t) => ({ id: t.id, name: t.name, expectedStart: t.expectedStart })),
      isGeneralContractor,
      // the gate code is only given to subs who are on the job
      house: house && { ...house, gateCode: awardedBids.length ? house.gateCode : null },
      assets,
      takeoff,
      docsByTrade: byTrade,
      generalPlans: general.filter((d) => d.type === "plan"),
      generalDocs: general.filter((d) => d.type !== "plan"),
      // kept for older clients
      plans: documents.filter((d) => d.type === "plan"),
      specs: documents.filter((d) => d.type !== "plan" && ((d.tradeId && tradeIds.includes(d.tradeId)) || grantedDocs.has(d.id))),
      otherDocs: documents.filter((d) => d.type !== "plan" && !d.tradeId),
      referenceImages: refImages,
      checklist: {
        license: { number: me?.licenseNumber || null, status: me?.licenseStatus || null, verifiedAt: me?.licenseVerifiedAt || null, expiry: me?.licenseExpiry || null, cslb },
        insurance: { onFile: !!me?.insuranceDocument, expiry: me?.insuranceExpiry || null },
        bids: myBids.map(({ trade: _t, documents: _d, contract: _c, ...b }) => b),
      },
      // Once a bid is awarded the portal switches to "on the job" mode.
      awards: awardedBids.map((b) => {
        const row = schedule?.rows.find((r) => r.tradeId === b.tradeId);
        return {
          bidId: b.id, tradeId: b.tradeId, trade: b.trade?.name || "Your trade", amount: b.amount, workingDays: b.workingDays,
          documents: b.documents, contract: b.contract,
          start: row?.start || null, end: row?.end || null,
        };
      }),
      scheduleAsOf: new Date().toISOString(),
    },
  });
}
