import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";
import { getContractorId } from "@/lib/contractorSession";
import { isAwarded, awardedGcs } from "@/lib/messaging";

// Who the signed-in user may address a new message to.
export async function GET(req: NextRequest) {
  const contractorId = await getContractorId(req);
  if (contractorId) {
    const [awarded, gcs] = await Promise.all([isAwarded(contractorId), awardedGcs()]);
    let trades: { id: string; name: string; contractors: { id: string; companyName: string }[] }[] = [];
    if (awarded) {
      const bids = await prisma.bid.findMany({ where: { status: "approved", contractorId: { not: contractorId }, tradeId: { not: null } }, select: { trade: { select: { id: true, name: true, sequence: true } }, contractor: { select: { id: true, companyName: true } } } });
      const m = new Map<string, { id: string; name: string; seq: number; contractors: { id: string; companyName: string }[] }>();
      for (const b of bids) {
        if (!b.trade) continue;
        const e = m.get(b.trade.id) || { id: b.trade.id, name: b.trade.name, seq: b.trade.sequence ?? 999, contractors: [] };
        e.contractors.push(b.contractor);
        m.set(b.trade.id, e);
      }
      trades = [...m.values()].sort((a, b) => a.seq - b.seq).map(({ seq: _s, ...t }) => t);
    }
    return NextResponse.json({ success: true, data: { role: "contractor", awarded, gc: gcs.filter((g) => g.id !== contractorId).map((g) => ({ id: g.id, companyName: g.companyName })), trades } });
  }
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false }, { status: 401 });
  const trades = await prisma.trade.findMany({
    orderBy: [{ sequence: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    select: { id: true, name: true, contractors: { select: { contractor: { select: { id: true, companyName: true } } } } },
  });
  return NextResponse.json({
    success: true,
    data: { role: "owner", trades: trades.filter((t) => t.contractors.length).map((t) => ({ id: t.id, name: t.name, contractors: t.contractors.map((c) => c.contractor) })) },
  });
}
