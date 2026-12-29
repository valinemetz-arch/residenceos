import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";
import { sendPlainEmail } from "@/lib/email";
import { escHtml } from "@/lib/messaging";

export async function GET(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false }, { status: 401 });
  const cos = await prisma.changeOrder.findMany({
    orderBy: [{ status: "asc" }, { requestedAt: "desc" }],
    include: { contract: { select: { id: true, contractor: { select: { companyName: true } }, bid: { select: { amount: true, trade: { select: { name: true } } } } } } },
  });
  return NextResponse.json({ success: true, data: cos });
}

export async function PATCH(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  if (!b.id || !["approved", "rejected", "pending"].includes(b.status)) return NextResponse.json({ success: false }, { status: 400 });
  const co = await prisma.changeOrder.update({
    where: { id: String(b.id) },
    data: { status: b.status, approvedAt: b.status === "approved" ? new Date() : null, approvedBy: b.status === "approved" ? "Vali Nemetz" : null, notes: typeof b.note === "string" ? b.note : undefined },
    include: { contract: { select: { contractor: { select: { email: true, companyName: true } } } } },
  });
  const site = process.env.SITE_URL || req.nextUrl.origin;
  if (b.status !== "pending" && co.contract.contractor.email) {
    sendPlainEmail(co.contract.contractor.email, `[Nemetz Residence] Change order #${co.number} ${b.status}`,
      `<p>Change order #${co.number} – <strong>${escHtml(co.title)}</strong> (${co.adjustmentAmount.toLocaleString("en-US", { style: "currency", currency: "USD" })}) was <strong>${b.status}</strong> by Vali Nemetz.</p>${b.note ? `<p>${escHtml(String(b.note))}</p>` : ""}<p><a href="${site}/contractor">Open your portal</a></p>`).catch(() => {});
  }
  return NextResponse.json({ success: true, data: co });
}
