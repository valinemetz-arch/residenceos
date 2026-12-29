import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getContractorId } from "@/lib/contractorSession";
import { notifyOwners } from "@/lib/email";
import { escHtml } from "@/lib/messaging";

// Awarded subs price change orders here; the owner approves or rejects them.
export async function GET(req: NextRequest) {
  const contractorId = await getContractorId(req);
  if (!contractorId) return NextResponse.json({ success: false }, { status: 401 });
  const contracts = await prisma.contract.findMany({
    where: { contractorId },
    select: { id: true, bid: { select: { trade: { select: { name: true } } } }, changeOrders: { orderBy: { number: "asc" }, select: { id: true, number: true, title: true, description: true, adjustmentAmount: true, scheduleImpact: true, status: true, requestedAt: true, approvedAt: true, notes: true } } },
  });
  return NextResponse.json({ success: true, data: contracts.map((c) => ({ contractId: c.id, trade: c.bid?.trade?.name || "Subcontract", changeOrders: c.changeOrders })) });
}

export async function POST(req: NextRequest) {
  const contractorId = await getContractorId(req);
  if (!contractorId) return NextResponse.json({ success: false }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const contract = await prisma.contract.findFirst({ where: { id: String(b.contractId || ""), contractorId }, include: { contractor: { select: { companyName: true } }, bid: { select: { trade: { select: { name: true } } } } } });
  if (!contract) return NextResponse.json({ success: false, message: "Choose your subcontract" }, { status: 400 });
  const amount = Number(b.amount);
  if (!b.title || !Number.isFinite(amount)) return NextResponse.json({ success: false, message: "Describe the change and enter the price" }, { status: 400 });
  const number = (await prisma.changeOrder.count({ where: { contractId: contract.id } })) + 1;
  const co = await prisma.changeOrder.create({
    data: {
      contractId: contract.id, number, title: String(b.title).slice(0, 200), description: b.description ? String(b.description).slice(0, 4000) : null,
      adjustmentAmount: amount, scheduleImpact: Number.isFinite(Number(b.days)) ? Math.round(Number(b.days)) : null,
      reason: b.reason ? String(b.reason).slice(0, 200) : null, requestedBy: "contractor", status: "pending", submittedByContractorId: contractorId,
    },
  });
  const site = process.env.SITE_URL || req.nextUrl.origin;
  notifyOwners(
    `Change order #${number} priced: ${contract.contractor.companyName} – ${amount.toLocaleString("en-US", { style: "currency", currency: "USD" })}`,
    `<h2>Change order pricing from ${escHtml(contract.contractor.companyName)} (${escHtml(contract.bid?.trade?.name || "")})</h2>
     <p><strong>CO #${number}: ${escHtml(co.title)}</strong></p><p>${escHtml(co.description || "").replace(/\n/g, "<br>")}</p>
     <p>Price: <strong>${amount.toLocaleString("en-US", { style: "currency", currency: "USD" })}</strong>${co.scheduleImpact ? ` · schedule: ${co.scheduleImpact > 0 ? "+" : ""}${co.scheduleImpact} working days` : ""}</p>
     <p><a href="${site}/app/change-orders" style="background:#2D5016;color:#fff;padding:10px 18px;text-decoration:none;border-radius:6px;display:inline-block;">Approve or reject</a></p>`
  ).catch((e) => console.error("CO email", e));
  return NextResponse.json({ success: true, data: co });
}
