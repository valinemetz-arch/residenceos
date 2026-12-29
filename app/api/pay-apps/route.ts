import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";
import { getContractorId } from "@/lib/contractorSession";
import { getLenderViewer } from "@/lib/lenderAuth";
import { notifyOwners } from "@/lib/email";
import { checkPayApp, contractPosition, RETENTION_PCT, scheduledPayDate } from "@/lib/payControl";

const r2 = (n: number) => Math.round(n * 100) / 100;
const OWNER_PREFIX = "/uploads/document/owner/";

// GET /api/pay-apps – owner/lender: every request with controller checks; contractor: their awards + requests
export async function GET(req: NextRequest) {
  const owner = await hasWriteAccess(req);
  const lender = owner ? null : await getLenderViewer(req);
  if (owner || lender) {
    const apps = await prisma.paymentApplication.findMany({
      orderBy: [{ createdAt: "desc" }],
      include: { waivers: { orderBy: { createdAt: "asc" } }, trade: { select: { id: true, name: true, sequence: true, drawStage: true } }, draw: { select: { id: true, number: true, name: true, status: true } }, contractor: { select: { id: true, companyName: true, email: true, contactName: true } } },
    });
    const withChecks = await Promise.all(apps.map(async (a) => ({ ...a, check: await checkPayApp(a.id) })));
    return NextResponse.json({ data: withChecks });
  }
  const contractorId = await getContractorId(req);
  if (!contractorId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const awarded = await prisma.bid.findMany({ where: { contractorId, status: "approved" }, select: { id: true } });
  const awards = [];
  for (const b of awarded) {
    const pos = await contractPosition(b.id);
    if (!pos) continue;
    awards.push({ bidId: b.id, trade: pos.bid.trade?.name || "Contract", contractSum: pos.contractSum, grossBilled: pos.grossBilled, retentionHeld: pos.retentionHeld, paid: pos.paid, contractStatus: pos.bid.contract?.status || null });
  }
  const apps = await prisma.paymentApplication.findMany({ where: { contractorId }, orderBy: { createdAt: "desc" }, include: { waivers: true, trade: { select: { name: true } } } });
  return NextResponse.json({ data: { awards, apps } });
}

// POST /api/pay-apps – contractor submits a payment request (pay app) for an awarded bid
export async function POST(req: NextRequest) {
  const contractorId = await getContractorId(req);
  if (!contractorId) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
  const b = await req.json();
  const pos = await contractPosition(String(b.bidId || ""));
  if (!pos || pos.bid.contractorId !== contractorId) return NextResponse.json({ error: "Contract not found" }, { status: 404 });
  if (pos.bid.status !== "approved") return NextResponse.json({ error: "This bid has not been awarded" }, { status: 400 });
  const isRetention = b.isRetention === true;
  const invoiceUrl = typeof b.invoiceUrl === "string" && b.invoiceUrl.includes(OWNER_PREFIX) ? b.invoiceUrl : null;
  let workValue = 0, retentionAmount = 0, netAmount = 0;
  if (isRetention) {
    netAmount = r2(pos.retentionHeld);
    if (netAmount <= 0) return NextResponse.json({ error: "No retention is being held on this contract" }, { status: 400 });
  } else {
    const pct = Number(b.claimedPercent);
    workValue = b.workValue != null && b.workValue !== "" ? r2(Number(b.workValue)) : Number.isFinite(pct) ? r2((pct / 100) * pos.contractSum - pos.grossBilled) : 0;
    if (!(workValue > 0)) return NextResponse.json({ error: "Enter the amount of work completed this period" }, { status: 400 });
    if (pos.grossBilled + workValue > pos.contractSum + 1) return NextResponse.json({ error: `This would bill more than the contract sum ($${pos.contractSum.toLocaleString()}). Submit a change order first.` }, { status: 400 });
    retentionAmount = r2(workValue * (RETENTION_PCT / 100));
    netAmount = r2(workValue - retentionAmount);
  }
  const number = (await prisma.paymentApplication.count({ where: { bidId: pos.bid.id } })) + 1;
  const isFinal = b.isFinal === true || isRetention;
  // Default draw: the open/upcoming draw for this trade's stage
  const stage = pos.bid.trade?.drawStage ?? null;
  const draw = stage != null ? await prisma.loanDraw.findFirst({ where: { number: { gte: stage }, status: { in: ["upcoming", "open"] } }, orderBy: { number: "asc" } }) : null;
  const app = await prisma.paymentApplication.create({
    data: {
      number, bidId: pos.bid.id, contractorId, tradeId: pos.bid.tradeId, drawId: draw?.id ?? null,
      isRetention, isFinal,
      invoiceNumber: b.invoiceNumber ? String(b.invoiceNumber).slice(0, 60) : null,
      invoiceUrl, invoiceName: invoiceUrl && b.invoiceName ? String(b.invoiceName).slice(0, 200) : null,
      description: b.description ? String(b.description).slice(0, 4000) : null,
      periodEnd: b.periodEnd ? new Date(b.periodEnd) : new Date(),
      claimedPercent: isRetention ? 100 : Number.isFinite(Number(b.claimedPercent)) ? Number(b.claimedPercent) : r2(((pos.grossBilled + workValue) / pos.contractSum) * 100),
      workValue, retentionPct: isRetention ? 0 : RETENTION_PCT, retentionAmount, netAmount,
      scheduledPayDate: scheduledPayDate(new Date()),
      waivers: { create: [{ type: isFinal ? "conditional_final" : "conditional_progress", amount: netAmount, throughDate: b.periodEnd ? new Date(b.periodEnd) : new Date() }] },
    },
  });
  // Optional: conditional waiver uploaded with the request
  if (typeof b.waiverUrl === "string" && b.waiverUrl.includes(OWNER_PREFIX)) {
    await prisma.lienWaiver.updateMany({ where: { payAppId: app.id }, data: { fileUrl: b.waiverUrl, fileName: b.waiverName ? String(b.waiverName).slice(0, 200) : null, status: "submitted", submittedAt: new Date() } });
  }
  const site = process.env.SITE_URL || req.nextUrl.origin;
  const sub = await prisma.contractor.findUnique({ where: { id: contractorId }, select: { companyName: true } });
  notifyOwners(
    `Invoice received: ${sub?.companyName} – ${pos.bid.trade?.name || ""} – ${netAmount.toLocaleString("en-US", { style: "currency", currency: "USD" })}`,
    `<h2>New invoice / payment request #${number}</h2><p><strong>${sub?.companyName}</strong> – ${pos.bid.trade?.name || ""}</p><p>Net due: <strong>${netAmount.toLocaleString("en-US", { style: "currency", currency: "USD" })}</strong>${app.invoiceNumber ? " · invoice " + app.invoiceNumber : ""}</p><p>Scheduled pay date: ${app.scheduledPayDate ? new Date(app.scheduledPayDate).toLocaleDateString() : "—"}</p><p><a href="${site}/app/payments" style="background:#2D5016;color:#fff;padding:10px 18px;text-decoration:none;border-radius:6px;display:inline-block;">Review &amp; pay</a></p>`
  ).catch((e) => console.error("invoice email", e));
  return NextResponse.json({ data: app }, { status: 201 });
}
