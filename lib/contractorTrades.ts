import { prisma } from "@/lib/prisma";

// A contractor registered under this trade bids the whole project, so they
// see every trade's selections, specs and takeoff instead of one trade's.
export const GENERAL_CONTRACTOR_TRADE = "General Contractor";

// The trade ids whose scope a contractor may see: their own trades, or every
// trade when they're a general contractor.
export async function effectiveTradeIds(contractorId: string) {
  const mine = await prisma.contractorTrade.findMany({
    where: { contractorId },
    include: { trade: { select: { id: true, name: true } } },
  });
  const isGeneralContractor = mine.some((t) => t.trade.name === GENERAL_CONTRACTOR_TRADE);
  if (!isGeneralContractor) {
    return { isGeneralContractor, tradeIds: mine.map((t) => t.tradeId), myTrades: mine.map((t) => t.trade) };
  }
  const all = await prisma.trade.findMany({ select: { id: true } });
  return { isGeneralContractor, tradeIds: all.map((t) => t.id), myTrades: mine.map((t) => t.trade) };
}
