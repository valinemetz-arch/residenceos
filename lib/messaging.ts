import { prisma } from "@/lib/prisma";

// Email-style portal messages. Every message is stored here and also emailed.
// Who can see a message:
//  - the owner/admin sees everything
//  - the contractor who sent it
//  - contractors listed in toContractorIds
//  - every contractor when toType = "all" (owner announcements)
//  - legacy: owner messages with no recipient were project-wide
export const GC_TRADE = "General Contractor";

export function visibleToContractor(projectId: string, contractorId: string) {
  return {
    projectId,
    OR: [
      { contractorId },
      { toContractorIds: { has: contractorId } },
      { toType: "all" },
      { contractorId: null, toType: null, senderType: "owner" },
    ],
  };
}

/** Bids awarded to this contractor (only awarded subs may message other trades). */
export async function isAwarded(contractorId: string) {
  return (await prisma.bid.count({ where: { contractorId, status: "approved" } })) > 0;
}

/** The awarded general contractor(s), if the job has one. */
export async function awardedGcs() {
  const bids = await prisma.bid.findMany({ where: { status: "approved", trade: { name: GC_TRADE } }, select: { contractor: { select: { id: true, companyName: true, email: true } } } });
  return bids.map((b) => b.contractor);
}

/** Contractors working (awarded) or bidding a trade. */
export async function contractorsForTrade(tradeId: string, awardedOnly: boolean) {
  if (awardedOnly) {
    const bids = await prisma.bid.findMany({ where: { tradeId, status: "approved" }, select: { contractor: { select: { id: true, companyName: true, email: true } } } });
    return bids.map((b) => b.contractor);
  }
  const links = await prisma.contractorTrade.findMany({ where: { tradeId }, select: { contractor: { select: { id: true, companyName: true, email: true } } } });
  return links.map((l) => l.contractor);
}

export const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

export function emailHtml(opts: { from: string; to: string; subject: string; body: string; link: string; linkLabel: string }) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:640px">
    <p style="color:#666;font-size:13px;margin:0 0 4px">Nemetz Residence project portal · 1330 Paseo de Caballo</p>
    <table style="font-size:14px;margin:8px 0 12px"><tr><td style="color:#666;padding-right:8px">From:</td><td><strong>${escHtml(opts.from)}</strong></td></tr>
    <tr><td style="color:#666;padding-right:8px">To:</td><td>${escHtml(opts.to)}</td></tr>
    <tr><td style="color:#666;padding-right:8px">Subject:</td><td><strong>${escHtml(opts.subject)}</strong></td></tr></table>
    <div style="font-size:15px;line-height:1.55;border-top:1px solid #ddd;padding-top:12px">${escHtml(opts.body).replace(/\n/g, "<br>")}</div>
    <p style="margin-top:20px"><a href="${opts.link}" style="background:#2D5016;color:#fff;padding:10px 18px;text-decoration:none;border-radius:6px;display:inline-block">${escHtml(opts.linkLabel)}</a></p>
    <p style="color:#888;font-size:12px">Reply in the portal so the whole conversation stays with the project.</p></div>`;
}
