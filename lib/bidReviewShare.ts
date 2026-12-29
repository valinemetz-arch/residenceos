import { prisma } from "@/lib/prisma";
import { sendPlainEmail } from "@/lib/email";

// What a subcontractor is allowed to see from the AI plan/spec check of their
// bid: scope items they missed, excluded or priced against the wrong spec.
// Price comparisons (budget, other bidders) and internal notes stay owner-only.
export interface SubFlag { severity: "red" | "yellow"; item: string; bidSays: string; specRequires: string; reference: string; question: string }

export function subFacingFlags(flags: unknown): SubFlag[] {
  if (!Array.isArray(flags)) return [];
  return (flags as Record<string, string>[])
    .filter((f) => !/price/i.test(f.category || "") && !/other bid|budget|lowest|highest|compar/i.test(`${f.item} ${f.bidSays} ${f.specRequires} ${f.question}`))
    .map((f) => ({ severity: f.severity === "red" ? "red" : "yellow", item: f.item || "", bidSays: f.bidSays || "", specRequires: f.specRequires || "", reference: f.reference || "", question: f.question || "" }));
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

/** Email the sub the items their bid missed against the plans/specs, with a link to revise it. */
export async function notifySubOfReview(bidId: string) {
  const bid = await prisma.bid.findUnique({
    where: { id: bidId },
    include: { trade: { select: { name: true } }, contractor: { select: { email: true, contactName: true, companyName: true } }, reviews: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  const r = bid?.reviews[0];
  if (!bid || !r || r.status !== "done") return;
  const items = subFacingFlags(r.flags);
  const site = process.env.SITE_URL || "https://1330paseodecaballo.com";
  const trade = bid.trade?.name || "your trade";
  const hello = bid.contractor.contactName || bid.contractor.companyName;
  const subject = items.length
    ? `Nemetz Residence – ${items.length} item${items.length === 1 ? "" : "s"} to address in your ${trade} bid`
    : `Nemetz Residence – your ${trade} bid was received and checked`;
  const list = items
    .map((f, i) => `<li style="margin-bottom:10px"><strong style="color:${f.severity === "red" ? "#8B3A3A" : "#8A6A1F"}">${esc(f.item)}</strong><br>
      <span style="color:#555">Your bid: ${esc(f.bidSays)}</span><br>
      <span style="color:#555">Plans/spec: ${esc(f.specRequires)}${f.reference ? ` (${esc(f.reference)})` : ""}</span><br>
      ${f.question ? `<em>${esc(f.question)}</em>` : ""}</li>`)
    .join("");
  const html = `<p>Hi ${esc(hello)},</p>
    <p>Thank you for your ${esc(trade)} bid for the Nemetz Residence (1330 Paseo de Caballo, San Luis Obispo).
    ${items.length ? "We checked it against the plans, specifications, addenda and Title 24 requirements for your trade. Please confirm or revise the following:" : "We checked it against the plans, specifications, addenda and Title 24 requirements for your trade and found nothing missing. We'll be in touch."}</p>
    ${items.length ? `<ol>${list}</ol><p>If an item was intentionally excluded, just say so in a message. Otherwise upload a revised bid (or a line-item add) from the Bids tab.</p>` : ""}
    <p><a href="${site}/contractor/bids" style="background:#2D5016;color:#fff;padding:10px 18px;text-decoration:none;border-radius:6px;display:inline-block;">Open your bid</a></p>
    <p>Vali Nemetz, Owner – 1330 Paseo de Caballo</p>`;
  await sendPlainEmail(bid.contractor.email, subject, html);
}
