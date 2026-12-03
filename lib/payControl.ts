// Controller / lender cross-check for sub payment applications.
// Every pay app is checked against: the awarded bid (+ approved change orders),
// what has already been billed and paid, owner-verified completion, the
// California statutory lien releases, insurance/license, and the loan draw.
import { prisma } from "@/lib/prisma";

export const RETENTION_PCT = 10; // Exhibit C. SB 61 5% cap does not apply to ≤4-story, non-mixed-use residential.
export const WAIVER_LABEL: Record<string, string> = {
  conditional_progress: "Conditional Waiver & Release on Progress Payment (Civ. Code §8132)",
  unconditional_progress: "Unconditional Waiver & Release on Progress Payment (Civ. Code §8134)",
  conditional_final: "Conditional Waiver & Release on Final Payment (Civ. Code §8136)",
  unconditional_final: "Unconditional Waiver & Release on Final Payment (Civ. Code §8138)",
};

export type Flag = { level: "red" | "yellow" | "green"; code: string; text: string };

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const round2 = (n: number) => Math.round(n * 100) / 100;

// Subcontract: pay requests confirmed by the 5th are paid on the 20th; later ones next month.
export function scheduledPayDate(submitted: Date): Date {
  const d = new Date(submitted);
  const y = d.getFullYear(), m = d.getMonth();
  return d.getDate() <= 5 ? new Date(y, m, 20) : new Date(y, m + 1, 20);
}

export async function contractPosition(bidId: string, excludePayAppId?: string) {
  const bid = await prisma.bid.findUnique({
    where: { id: bidId },
    include: {
      contract: { include: { changeOrders: true } },
      contractor: true,
      trade: true,
      payApps: { where: { status: { not: "rejected" } }, include: { waivers: true }, orderBy: { number: "asc" } },
    },
  });
  if (!bid) return null;
  const coTotal = (bid.contract?.changeOrders || [])
    .filter((c) => c.status === "approved" || c.status === "completed")
    .reduce((s, c) => s + (c.adjustmentAmount || 0), 0);
  const contractSum = round2(bid.amount + coTotal);
  const others = bid.payApps.filter((p) => p.id !== excludePayAppId);
  const grossBilled = round2(others.filter((p) => !p.isRetention).reduce((s, p) => s + p.workValue, 0));
  const retentionHeld = round2(others.filter((p) => !p.isRetention).reduce((s, p) => s + p.retentionAmount, 0) - others.filter((p) => p.isRetention).reduce((s, p) => s + p.netAmount, 0));
  const paid = round2(others.filter((p) => p.paidAt).reduce((s, p) => s + (p.paidAmount ?? p.netAmount), 0));
  return { bid, coTotal, contractSum, grossBilled, retentionHeld, paid, others };
}

export async function checkPayApp(payAppId: string): Promise<{ flags: Flag[]; summary: Record<string, number | string | null> }> {
  const pa = await prisma.paymentApplication.findUnique({ where: { id: payAppId }, include: { waivers: true, draw: true, trade: true } });
  if (!pa) return { flags: [{ level: "red", code: "missing", text: "Payment request not found" }], summary: {} };
  const pos = await contractPosition(pa.bidId, pa.id);
  const flags: Flag[] = [];
  const add = (level: Flag["level"], code: string, text: string) => flags.push({ level, code, text });
  if (!pos) return { flags: [{ level: "red", code: "bid", text: "Bid not found" }], summary: {} };
  const { bid, contractSum, grossBilled, retentionHeld, others } = pos;
  const c = bid.contractor;

  // 1. Contract status
  if (bid.status !== "approved") add("red", "award", "Bid has not been awarded – no payment can be released.");
  if (!bid.contract) add("red", "contract", "No subcontract on file for this award.");
  else if (!["signed", "completed"].includes(bid.contract.status)) add("red", "contract", `Subcontract not fully signed (status: ${bid.contract.status}).`);
  else add("green", "contract", "Subcontract signed.");

  // 2. Insurance / license
  if (!c.insuranceDocument) add("red", "insurance", "No certificate of insurance on file.");
  else if (c.insuranceExpiry && c.insuranceExpiry < new Date()) add("red", "insurance", `Insurance expired ${c.insuranceExpiry.toISOString().slice(0, 10)} – get a current certificate before paying.`);
  else add("green", "insurance", "Insurance on file and current.");
  if (c.licenseStatus && !/active|clear/i.test(c.licenseStatus)) add("red", "license", `CSLB license status: ${c.licenseStatus}.`);

  // 3. Billing vs contract sum
  const grossToDate = round2(grossBilled + (pa.isRetention ? 0 : pa.workValue));
  const billedPct = contractSum > 0 ? (grossToDate / contractSum) * 100 : 0;
  if (!pa.isRetention) {
    if (grossToDate > contractSum + 1) add("red", "overbill", `Billed to date ${money(grossToDate)} exceeds the contract sum ${money(contractSum)} (bid + approved change orders) by ${money(grossToDate - contractSum)}.`);
    else add("green", "overbill", `Billed to date ${money(grossToDate)} of ${money(contractSum)} (${billedPct.toFixed(1)}%).`);
    if (pa.claimedPercent != null && billedPct > pa.claimedPercent + 2) add("yellow", "pct", `Billing (${billedPct.toFixed(1)}%) is ahead of the sub's own % complete (${pa.claimedPercent}%).`);
    if (pa.verifiedPercent == null) add("red", "verify", "Work not yet verified on site – record verified % complete (site walk / photos / lender inspection).");
    else if (billedPct > pa.verifiedPercent + 2) add("red", "verify", `Billing (${billedPct.toFixed(1)}%) is ahead of verified completion (${pa.verifiedPercent}%). Pay only for work completed – reduce to ${money(Math.max(0, (pa.verifiedPercent / 100) * contractSum - grossBilled))}.`);
    else add("green", "verify", `Verified ${pa.verifiedPercent}% complete – billing is within verified work.`);
  }

  // 4. Retention math
  const expectedRet = pa.isRetention ? 0 : round2(pa.workValue * (pa.retentionPct / 100));
  if (!pa.isRetention && Math.abs(expectedRet - pa.retentionAmount) > 1) add("red", "retention", `Retention should be ${money(expectedRet)} (${pa.retentionPct}%), request shows ${money(pa.retentionAmount)}.`);
  const expectedNet = pa.isRetention ? pa.netAmount : round2(pa.workValue - expectedRet);
  if (!pa.isRetention && Math.abs(expectedNet - pa.netAmount) > 1) add("red", "net", `Net due should be ${money(expectedNet)}.`);
  if (pa.isRetention) {
    if ((pa.verifiedPercent ?? 0) < 100) add("red", "retention", "Retention release requires the work verified 100% complete and accepted.");
    if (pa.netAmount > retentionHeld + 1) add("red", "retention", `Retention requested ${money(pa.netAmount)} exceeds retention held ${money(retentionHeld)}.`);
  }

  // 5. Lien releases
  const condType = pa.isFinal || pa.isRetention ? "conditional_final" : "conditional_progress";
  const cond = pa.waivers.find((w) => w.type === condType && w.status !== "rejected");
  if (!cond || !cond.fileUrl) add("red", "waiver", `Signed ${WAIVER_LABEL[condType]} for ${money(pa.netAmount)} not submitted.`);
  else if (Math.abs(cond.amount - pa.netAmount) > 1) add("red", "waiver", `Conditional release amount ${money(cond.amount)} does not match this payment ${money(pa.netAmount)}.`);
  else if (cond.status !== "accepted") add("yellow", "waiver", "Conditional release submitted – review and accept it.");
  else add("green", "waiver", "Conditional release accepted.");
  for (const p of others.filter((o) => o.paidAt)) {
    const t = p.isFinal || p.isRetention ? "unconditional_final" : "unconditional_progress";
    const u = p.waivers.find((w) => w.type === t && w.status === "accepted");
    if (!u) add("red", "prior-waiver", `Unconditional release for pay app #${p.number} (${money(p.paidAmount ?? p.netAmount)} paid) not on file – required before any further payment.`);
  }

  // 6. Duplicate invoice
  if (pa.invoiceNumber) {
    const dup = await prisma.paymentApplication.count({ where: { contractorId: pa.contractorId, invoiceNumber: pa.invoiceNumber, id: { not: pa.id }, status: { not: "rejected" } } });
    if (dup) add("red", "duplicate", `Invoice # ${pa.invoiceNumber} was already submitted.`);
  }
  if (!pa.invoiceUrl) add("yellow", "invoice", "No invoice document attached.");

  // 7. Loan draw
  if (!pa.drawId) add("yellow", "draw", "Not assigned to a loan draw yet.");
  else if (pa.draw) {
    const stage = pa.trade?.drawStage;
    if (stage != null && pa.draw.number < stage) add("yellow", "draw", `${pa.trade?.name} normally falls in Draw ${stage}; it is in Draw ${pa.draw.number} (${pa.draw.name}).`);
    if (pa.draw.amount) {
      const inDraw = await prisma.paymentApplication.aggregate({ where: { drawId: pa.drawId, status: { not: "rejected" } }, _sum: { netAmount: true } });
      if ((inDraw._sum.netAmount || 0) > pa.draw.amount + 1) add("yellow", "draw", `Draw ${pa.draw.number} requests ${money(inDraw._sum.netAmount || 0)} against ${money(pa.draw.amount)} scheduled from the lender.`);
    }
    if (pa.draw.status !== "funded") add("yellow", "draw", `Draw ${pa.draw.number} not funded yet (status: ${pa.draw.status}).`);
  }

  return {
    flags,
    summary: { contractSum, grossBilledBefore: grossBilled, grossToDate, billedPct: Math.round(billedPct * 10) / 10, retentionHeld: round2(retentionHeld + (pa.isRetention ? -pa.netAmount : pa.retentionAmount)), balanceToFinish: round2(contractSum - grossToDate) },
  };
}

export const hasRed = (flags: Flag[]) => flags.some((f) => f.level === "red");
