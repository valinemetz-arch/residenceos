import { get } from "@vercel/blob";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { prisma } from "@/lib/prisma";
import { CLAUDE_MODEL, parseJsonResponse } from "@/lib/ai";
import { contractorDocumentWhere } from "@/lib/contractorDocs";
import { notifyOwners } from "@/lib/email";
import { notifySubOfReview } from "@/lib/bidReviewShare";

// BID REVIEW: every bid that comes in (portal, or recorded by the owner) is
// checked against the trade's bid spec, addenda, spec schedules, budget and
// the other bids for the same trade. The result - red/yellow flags plus a
// ready-to-send clarification email to the sub - is stored on the bid and
// emailed to the owner. Nothing is ever sent to the sub automatically.

export interface BidFlag {
  severity: "red" | "yellow";
  category: string; // exclusion | missing scope | spec mismatch | quantity | allowance | price | schedule | terms | license/insurance | other
  item: string;
  bidSays: string;
  specRequires: string;
  reference: string;
  question: string;
}

interface ReviewResult {
  verdict: "ready" | "clarify" | "serious";
  summary: string;
  includedScope: string[];
  flags: BidFlag[];
  priceNote: string;
  email: { subject: string; body: string };
}

const SPEC_NAME = /BID SPEC|ADDENDUM|Bid Schedules|SCHEDULE|TITLE ?24|CF-?1R|ENERGY|GENERAL NOTES|SCOPE OF WORK/i;
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://1330paseodecaballo.com";

async function readPdfText(url: string, maxChars: number, maxPages = 40): Promise<string> {
  try {
    let buf: ArrayBuffer;
    if (new URL(url).hostname.endsWith(".private.blob.vercel-storage.com")) {
      const r = await get(url, { access: "private" });
      if (!r || r.statusCode !== 200) return "";
      buf = await new Response(r.stream).arrayBuffer();
    } else {
      buf = await (await fetch(url)).arrayBuffer();
    }
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
    let text = "";
    for (let i = 1; i <= Math.min(pdf.numPages, maxPages) && text.length < maxChars; i++) {
      const page = await pdf.getPage(i);
      const c = await page.getTextContent();
      text += c.items.map((it) => ("str" in it ? it.str : "")).join(" ") + "\n";
    }
    return text.replace(/\s+/g, " ").slice(0, maxChars);
  } catch (e) {
    console.error("bid review: could not read", url, e);
    return "";
  }
}

async function callClaude(prompt: string): Promise<string> {
  const key = process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_TOKEN || process.env.ANTHROPIC_API;
  if (!key) throw new Error("ANTHROPIC_API_KEY not configured");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: 6000, messages: [{ role: "user", content: prompt }] }),
  });
  if (!res.ok) throw new Error(`Claude ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { content: { type: string; text?: string }[] };
  return data.content.filter((b) => b.type === "text").map((b) => b.text || "").join("\n") || "{}";
}

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function runBidReview(bidId: string, opts: { notify?: boolean } = {}) {
  const bid = await prisma.bid.findUnique({
    where: { id: bidId },
    include: {
      trade: true,
      contractor: { select: { companyName: true, contactName: true, email: true, licenseNumber: true, licenseStatus: true, licenseExpiry: true, insuranceExpiry: true, insuranceDocument: true } },
      documents: { select: { id: true, name: true, fileUrl: true, fileType: true, fileName: true } },
    },
  });
  if (!bid) throw new Error("Bid not found");
  const review = await prisma.bidReview.create({ data: { bidId, status: "running" } });

  try {
    const tradeIds = bid.tradeId ? [bid.tradeId] : [];
    // Specs this trade can see on the portal (its own + granted + whole-project bid docs).
    const scope = await contractorDocumentWhere(tradeIds, null);
    const specDocs = (await prisma.document.findMany({ where: scope.where, select: { id: true, name: true, fileUrl: true, fileType: true, fileName: true, updatedAt: true }, orderBy: { updatedAt: "desc" } }))
      .filter((d) => SPEC_NAME.test(d.name) && /pdf/i.test(d.fileType || d.fileName || ""));
    // De-duplicate copies of the same spec (same name prefix) – keep newest.
    const seen = new Set<string>();
    const specs = specDocs.filter((d) => { const k = d.name.slice(0, 60); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 7);

    let specText = "";
    for (const d of specs) {
      const t = await readPdfText(d.fileUrl, 28000);
      if (t) specText += `\n\n=== SPEC DOCUMENT: ${d.name} ===\n${t}`;
      if (specText.length > 90000) break;
    }

    let bidText = "";
    for (const d of bid.documents) {
      if (!/pdf/i.test(d.fileType || d.fileName || "")) continue;
      const t = await readPdfText(d.fileUrl, 30000);
      if (t) bidText += `\n\n=== BID DOCUMENT: ${d.name} ===\n${t}`;
    }

    const assets = bid.tradeId ? await prisma.asset.findMany({ where: { tradeId: bid.tradeId }, select: { name: true, manufacturer: true, model: true, finish: true, space: { select: { name: true } } }, take: 80 }) : [];
    const takeoff = bid.tradeId ? await prisma.takeoffItem.findMany({ where: { tradeId: bid.tradeId, status: "confirmed" }, select: { description: true, quantity: true, unit: true }, take: 60 }) : [];
    const budget = await prisma.budgetItem.findMany({ where: bid.tradeId ? { OR: [{ tradeId: bid.tradeId }, { description: { contains: bid.trade?.name.split(/[ /&]/)[0] || "zzz", mode: "insensitive" } }] } : { id: "none" }, select: { description: true, budgetedAmount: true } });
    const others = bid.tradeId ? await prisma.bid.findMany({ where: { tradeId: bid.tradeId, id: { not: bid.id } }, select: { amount: true, status: true, notes: true, contractor: { select: { companyName: true } } } }) : [];

    const form = bid.tradeId ? await prisma.tradeBidForm.findUnique({ where: { tradeId: bid.tradeId } }) : null;
    const li = (bid.lineItems as { label: string; unit?: string; price: number | null; excluded?: boolean; note?: string }[] | null) || [];
    const lineText = li.length
      ? li.map((i) => `- ${i.label}${i.unit ? " [" + i.unit + "]" : ""}: ${i.excluded ? "EXCLUDED" : i.price != null ? money(i.price) : "NOT PRICED"}${i.note ? " – " + i.note : ""}`).join("\n")
      : form ? "(bidder did not use the online bid form – compare the uploaded bid against these required lines: " + (form.items as { label: string }[]).map((x) => x.label).join("; ") + ")" : "(no line items)";
    const today = new Date();
    const prompt = `You are the owner's construction bid reviewer for a high-end custom home: Nemetz Residence + ADU, 1330 Paseo de Caballo, San Luis Obispo, CA (owner-builder Vali Nemetz).
Compare the subcontractor's bid against the owner's bid requirements and flag EVERYTHING that is inconsistent, missing, excluded, vague, or could change cost or the award decision. Be specific and cite the spec section/line. Do not invent requirements that are not in the documents below; when the bid is silent on a required item, flag it as "not addressed".

TRADE: ${bid.trade?.name || "unspecified"}
BIDDER: ${bid.contractor.companyName}${bid.contractor.contactName ? " (" + bid.contractor.contactName + ")" : ""}
BID AMOUNT: ${money(bid.amount)}
INCLUDES INSTALLATION: ${bid.includesInstallation === null ? "not stated" : bid.includesInstallation ? "yes" : "NO – materials only"}
DURATION: ${bid.installEstimate || "not stated"}
BID NOTES: ${bid.notes || "(none)"}
BID FORM LINE ITEMS (owner's required lines; flag any line not priced, excluded, or out of line with the spec):
${lineText}
LICENSE: ${bid.contractor.licenseNumber ? "CSLB #" + bid.contractor.licenseNumber + " " + (bid.contractor.licenseStatus || "status unknown") + (bid.contractor.licenseExpiry ? " exp " + bid.contractor.licenseExpiry.toISOString().slice(0, 10) : "") : "none on file"}
INSURANCE: ${bid.contractor.insuranceDocument ? "certificate on file" + (bid.contractor.insuranceExpiry ? ", expires " + bid.contractor.insuranceExpiry.toISOString().slice(0, 10) : "") : "NONE on file"}
TODAY: ${today.toISOString().slice(0, 10)}

BUDGET LINE(S) FOR THIS TRADE: ${budget.length ? budget.map((b) => `${b.description}: ${money(b.budgetedAmount)}`).join("; ") : "none matched"}
OTHER BIDS FOR THIS TRADE: ${others.length ? others.map((o) => `${o.contractor.companyName}: ${money(o.amount)} (${o.status})`).join("; ") : "none yet"}
OWNER SELECTIONS FOR THIS TRADE: ${assets.length ? assets.map((a) => `${a.space?.name || ""} – ${a.name} ${a.manufacturer || ""} ${a.model || ""} ${a.finish || ""}`.trim()).join("; ") : "none recorded"}
CONFIRMED TAKEOFF: ${takeoff.length ? takeoff.map((t) => `${t.description}: ${t.quantity} ${t.unit}`).join("; ") : "none"}

OWNER'S BID REQUIREMENTS (bid specs, addenda, schedules):${specText || "\n(no bid spec found for this trade – review against general good practice and say so in the summary)"}

THE SUBCONTRACTOR'S BID DOCUMENT(S):${bidText || "\n(no bid document attached – only the amount and notes above)"}

Also check the bid against the approved plans' notes and the California Title 24 energy compliance requirements (CF1R / mandatory measures) in the documents for this trade – e.g. insulation R-values, HERS-verified items, glazing U-factor/SHGC, duct sealing, lighting controls, water heating – and flag any that apply to this trade and the bid does not cover.
Check at least: every scope line and bid-form line in the spec (priced? included? excluded?); every addendum item; exclusions and "by others"; allowances (amount and what they cover); quantities vs. the plans/takeoff; specified products, grades, finishes vs. substitutions; code/inspection/testing/permit responsibilities; materials-only vs. installed; schedule/lead times; bid validity, payment terms, escalation clauses; license/insurance; price vs. budget and vs. other bids (an outlier low price usually means missing scope).

Return ONLY JSON:
{
 "verdict": "ready" | "clarify" | "serious",   // ready = complete and consistent; clarify = questions before award; serious = major scope gaps or conflicts
 "summary": "2-4 sentences: what the bid covers, the biggest risks, and how it compares on price",
 "includedScope": ["short list of what the bid clearly includes"],
 "flags": [ { "severity": "red"|"yellow", "category": "exclusion|missing scope|spec mismatch|quantity|allowance|price|schedule|terms|license/insurance|other", "item": "short name", "bidSays": "what the bid says or 'not addressed'", "specRequires": "what the owner's documents require", "reference": "document + section/line", "question": "the exact question to ask the sub" } ],
 "priceNote": "one sentence comparing to budget and other bids",
 "email": { "subject": "...", "body": "Plain-text email from Vali Nemetz to ${bid.contractor.contactName || bid.contractor.companyName}: thank them, list each red and yellow item as a numbered question asking whether it was intentionally excluded or whether they can revise the bid to include it (ask for a revised number or a line-item add), ask for a written revision by a reasonable date, sign 'Vali Nemetz, Owner – 1330 Paseo de Caballo'." }
}
Red = would change cost, compliance, or award. Yellow = needs confirmation. Order flags red first.`;

    const raw = await callClaude(prompt);
    const r = parseJsonResponse<ReviewResult>(raw);
    const flags = (r.flags || []).sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "red" ? -1 : 1));
    const saved = await prisma.bidReview.update({
      where: { id: review.id },
      data: {
        status: "done",
        verdict: r.verdict || "clarify",
        summary: r.summary || "",
        includedScope: r.includedScope || [],
        flags: flags as unknown as object,
        priceNote: r.priceNote || "",
        emailSubject: r.email?.subject || "",
        emailBody: r.email?.body || "",
        sourcesUsed: { specs: specs.map((s) => s.name), bidDocs: bid.documents.map((d) => d.name) },
      },
    });

    if (opts.notify !== false) {
      const reds = flags.filter((f) => f.severity === "red").length;
      const yellows = flags.length - reds;
      const label = r.verdict === "ready" ? "Ready to award" : r.verdict === "serious" ? "SERIOUS GAPS" : "Clarify before award";
      await notifyOwners(
        `Bid review: ${bid.trade?.name || "Bid"} – ${bid.contractor.companyName} – ${money(bid.amount)} – ${reds} red / ${yellows} yellow`,
        `<h2>${esc(label)}: ${esc(bid.contractor.companyName)} – ${esc(bid.trade?.name || "")} – ${money(bid.amount)}</h2>
         <p>${esc(r.summary || "")}</p><p><em>${esc(r.priceNote || "")}</em></p>
         <table cellpadding="6" style="border-collapse:collapse;font-size:13px">
         <tr style="background:#2d2d2d;color:#fff"><th></th><th align="left">Item</th><th align="left">Bid says</th><th align="left">Spec requires</th><th align="left">Ref</th></tr>
         ${flags.map((f) => `<tr style="border-bottom:1px solid #ddd"><td style="color:${f.severity === "red" ? "#b3261e" : "#b8742a"};font-weight:700">${f.severity === "red" ? "RED" : "YELLOW"}</td><td>${esc(f.item)}</td><td>${esc(f.bidSays)}</td><td>${esc(f.specRequires)}</td><td>${esc(f.reference)}</td></tr>`).join("")}
         </table>
         <h3>Draft clarification email to the sub (not sent)</h3>
         <p><strong>${esc(r.email?.subject || "")}</strong></p>
         <pre style="white-space:pre-wrap;font-family:inherit;background:#f4f4f2;padding:12px">${esc(r.email?.body || "")}</pre>
         <p><a href="${APP_URL}/app/bids" style="background:#2d2d2d;color:#fff;padding:10px 18px;text-decoration:none;border-radius:4px;display:inline-block;">Open Bids</a></p>`
      );
    }
    if (opts.notify !== false) await notifySubOfReview(bidId).catch((e) => console.error("sub review email", e));
    return saved;
  } catch (e) {
    console.error("Bid review failed", bidId, e);
    return prisma.bidReview.update({ where: { id: review.id }, data: { status: "error", error: e instanceof Error ? e.message.slice(0, 500) : "failed" } });
  }
}
