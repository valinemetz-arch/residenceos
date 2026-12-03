import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";
import { getContractorId } from "@/lib/contractorSession";
import { checkPayApp, hasRed, WAIVER_LABEL } from "@/lib/payControl";

const OWNER_PREFIX = "/uploads/document/owner/";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!(await hasWriteAccess(req))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json({ data: await checkPayApp(id) });
}

// PATCH /api/pay-apps/:id  { action, ... }
// Owner: verify {percent, note} · approve {note?, override?} · reject {note} · assign_draw {drawId} · mark_paid {amount, ref, payableTo?}
//        accept_waiver {waiverId} · reject_waiver {waiverId, note}
// Contractor: attach_waiver {type, fileUrl, fileName}
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const b = await req.json();
  const pa = await prisma.paymentApplication.findUnique({ where: { id }, include: { waivers: true } });
  if (!pa) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (b.action === "attach_waiver") {
    const contractorId = await getContractorId(req);
    const owner = await hasWriteAccess(req);
    if (!owner && contractorId !== pa.contractorId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (!WAIVER_LABEL[b.type] || typeof b.fileUrl !== "string" || !b.fileUrl.includes(OWNER_PREFIX)) return NextResponse.json({ error: "Invalid waiver" }, { status: 400 });
    const existing = pa.waivers.find((w) => w.type === b.type);
    const data = { fileUrl: b.fileUrl, fileName: b.fileName ? String(b.fileName).slice(0, 200) : null, status: "submitted", submittedAt: new Date(), note: null };
    if (existing) await prisma.lienWaiver.update({ where: { id: existing.id }, data });
    else await prisma.lienWaiver.create({ data: { payAppId: pa.id, type: b.type, amount: pa.paidAmount ?? pa.netAmount, ...data } });
    return NextResponse.json({ ok: true });
  }

  if (!(await hasWriteAccess(req))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const now = new Date();
  switch (b.action) {
    case "verify": {
      const pct = Number(b.percent);
      if (!(pct >= 0 && pct <= 100)) return NextResponse.json({ error: "Percent 0–100" }, { status: 400 });
      await prisma.paymentApplication.update({ where: { id }, data: { verifiedPercent: pct, verifyNote: b.note ? String(b.note).slice(0, 2000) : null, verifiedAt: now, status: pa.status === "submitted" ? "verified" : pa.status } });
      break;
    }
    case "assign_draw":
      await prisma.paymentApplication.update({ where: { id }, data: { drawId: b.drawId || null } });
      break;
    case "approve": {
      const chk = await checkPayApp(id);
      if (hasRed(chk.flags) && !(b.override && b.note)) return NextResponse.json({ error: "Red flags must be cleared before approval (or override with a written reason).", flags: chk.flags }, { status: 409 });
      await prisma.paymentApplication.update({ where: { id }, data: { status: "approved", approvedAt: now, approveNote: b.note ? String(b.note).slice(0, 2000) : null } });
      break;
    }
    case "reject":
      await prisma.paymentApplication.update({ where: { id }, data: { status: "rejected", rejectNote: String(b.note || "").slice(0, 2000) } });
      break;
    case "mark_paid": {
      if (pa.status !== "approved") return NextResponse.json({ error: "Approve the payment first" }, { status: 400 });
      const amount = Number(b.amount ?? pa.netAmount);
      await prisma.paymentApplication.update({ where: { id }, data: { status: "paid", paidAt: now, paidAmount: amount, paymentRef: b.ref ? String(b.ref).slice(0, 120) : null, payableTo: b.payableTo ? String(b.payableTo).slice(0, 300) : pa.payableTo } });
      // Request the matching unconditional release (required before the next payment).
      const t = pa.isFinal || pa.isRetention ? "unconditional_final" : "unconditional_progress";
      if (!pa.waivers.some((w) => w.type === t)) await prisma.lienWaiver.create({ data: { payAppId: id, type: t, amount, throughDate: pa.periodEnd } });
      // Keep the budget's actual-to-date in step
      const bid = await prisma.bid.findUnique({ where: { id: pa.bidId }, select: { tradeId: true } });
      if (bid?.tradeId) {
        const line = await prisma.budgetItem.findFirst({ where: { tradeId: bid.tradeId } });
        if (line) await prisma.budgetItem.update({ where: { id: line.id }, data: { actualAmount: (line.actualAmount || 0) + amount } });
      }
      break;
    }
    case "accept_waiver":
    case "reject_waiver": {
      const w = pa.waivers.find((x) => x.id === b.waiverId);
      if (!w) return NextResponse.json({ error: "Waiver not found" }, { status: 404 });
      await prisma.lienWaiver.update({ where: { id: w.id }, data: { status: b.action === "accept_waiver" ? "accepted" : "rejected", reviewedAt: now, note: b.note ? String(b.note).slice(0, 1000) : null } });
      // All unconditional releases in → close the pay app
      if (b.action === "accept_waiver" && w.type.startsWith("unconditional") && pa.status === "paid") await prisma.paymentApplication.update({ where: { id }, data: { status: "closed" } });
      break;
    }
    default:
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
  return NextResponse.json({ ok: true, check: await checkPayApp(id) });
}
