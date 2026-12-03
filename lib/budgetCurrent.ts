// CURRENT BUDGET RULE (owner direction 12/02/26)
// For each budget line:
//   1. awarded/secured price, if the line is secured;
//   2. otherwise, if pending bids exist for that line's trade, the HIGHEST bid
//      (competing bids for the same work are never added together);
//   3. otherwise, the budgeted amount / estimate.
// Each pending bid counts toward ONE budget line only: the line tagged with the
// bid's trade, else a line whose description contains the full trade name.

export interface BidLike { id?: string; amount: number; tradeId: string | null; trade?: { name: string } | null }
export interface LineLike { id: string; description: string; budgetedAmount: number; securedAmount?: number | null; tradeId?: string | null }

export type CurrentBasis = "secured" | "high bid" | "budget";

export function applyBidsToBudget<T extends LineLike>(lines: T[], bids: BidLike[]) {
  const byLine = new Map<string, BidLike[]>();
  for (const b of bids) {
    let line = b.tradeId ? lines.find((l) => l.tradeId && l.tradeId === b.tradeId) : undefined;
    if (!line && b.trade?.name) {
      const n = b.trade.name.toLowerCase();
      line = lines.find((l) => !l.tradeId && l.description.toLowerCase().includes(n));
    }
    if (!line) continue;
    byLine.set(line.id, [...(byLine.get(line.id) || []), b]);
  }
  return lines.map((l) => {
    const mine = byLine.get(l.id) || [];
    const amounts = mine.map((m) => m.amount);
    const highBid = amounts.length ? Math.max(...amounts) : null;
    const lowBid = amounts.length ? Math.min(...amounts) : null;
    const secured = l.securedAmount ?? null;
    const basis: CurrentBasis = secured != null ? "secured" : highBid != null ? "high bid" : "budget";
    const currentAmount = secured ?? highBid ?? l.budgetedAmount ?? 0;
    return { ...l, bidsReceived: mine.length, lowBid, highBid, currentAmount, currentBasis: basis };
  });
}
