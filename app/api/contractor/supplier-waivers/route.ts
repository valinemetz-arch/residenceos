import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import { getContractorId } from "@/lib/contractorSession";
import { sendPdfForSignature, getEnvelopeStatus } from "@/lib/docusign";

// Subs send the official CSLB statutory lien release forms to their own
// suppliers / lower-tier subs for e-signature (DocuSign), prefilled.
const FORMS: Record<string, { file: string; label: string; progress: boolean; conditional: boolean }> = {
  conditional_progress: { file: "ConditionalWaiverAndReleaseOnProgressPayment.pdf", label: "Conditional Waiver and Release on Progress Payment (Civil Code §8132)", progress: true, conditional: true },
  unconditional_progress: { file: "UnconditionalWaiverAndReleaseOnProgressPayment.pdf", label: "Unconditional Waiver and Release on Progress Payment (Civil Code §8134)", progress: true, conditional: false },
  conditional_final: { file: "ConditionalWaiverAndReleaseOnFinalPayment.pdf", label: "Conditional Waiver and Release on Final Payment (Civil Code §8136)", progress: false, conditional: true },
  unconditional_final: { file: "UnconditionalWaiverAndReleaseOnFinalPayment.pdf", label: "Unconditional Waiver and Release on Final Payment (Civil Code §8138)", progress: false, conditional: false },
};
const OWNER = "Vali Nemetz";
const JOB = "1330 Paseo de Caballo, San Luis Obispo, CA 93405 (APN 073-333-011)";

export async function GET(req: NextRequest) {
  const contractorId = await getContractorId(req);
  if (!contractorId) return NextResponse.json({ success: false }, { status: 401 });
  const rows = await prisma.supplierWaiver.findMany({ where: { contractorId }, orderBy: { createdAt: "desc" } });
  // refresh DocuSign status for anything still out for signature
  for (const r of rows.filter((x) => x.envelopeId && x.status === "sent")) {
    try {
      const s = await getEnvelopeStatus(r.envelopeId!);
      const st = String((s as { status?: string }).status || "");
      if (/completed|signed/i.test(st)) { r.status = "completed"; await prisma.supplierWaiver.update({ where: { id: r.id }, data: { status: "completed" } }); }
      if (/declined|voided/i.test(st)) { r.status = "declined"; await prisma.supplierWaiver.update({ where: { id: r.id }, data: { status: "declined" } }); }
    } catch {}
  }
  return NextResponse.json({ success: true, data: rows });
}

export async function POST(req: NextRequest) {
  const contractorId = await getContractorId(req);
  if (!contractorId) return NextResponse.json({ success: false }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const form = FORMS[String(b.type)];
  if (!form) return NextResponse.json({ success: false, message: "Choose a form" }, { status: 400 });
  if (!b.supplierName || !b.supplierEmail || !String(b.supplierEmail).includes("@")) return NextResponse.json({ success: false, message: "Supplier name and email are required" }, { status: 400 });
  const me = await prisma.contractor.findUnique({ where: { id: contractorId }, select: { companyName: true } });
  const amount = Number(b.amount) || 0;
  const amt = amount ? amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "";
  const through = b.throughDate ? new Date(b.throughDate).toLocaleDateString("en-US") : "";

  const tabs: { anchor: string; value: string }[] = [
    { anchor: "Name of Claimant:", value: String(b.supplierName) },
    { anchor: "Name of Customer:", value: me?.companyName || "" },
    { anchor: "Job Location:", value: JOB },
    { anchor: "Owner:", value: OWNER },
  ];
  if (form.progress && through) tabs.push({ anchor: "Through Date:", value: through });
  if (form.conditional) {
    tabs.push({ anchor: "Maker of Check:", value: me?.companyName || "" });
    if (amt) tabs.push({ anchor: "Amount of Check: $", value: amt });
    tabs.push({ anchor: "Check Payable to:", value: String(b.supplierName) });
  } else if (amt && form.progress) {
    tabs.push({ anchor: "progress payment: $", value: amt });
  }

  const pdf = await readFile(path.join(process.cwd(), "public", "forms", form.file));
  const row = await prisma.supplierWaiver.create({
    data: { contractorId, payAppId: b.payAppId || null, type: String(b.type), supplierName: String(b.supplierName), supplierEmail: String(b.supplierEmail), amount: amount || null, throughDate: b.throughDate ? new Date(b.throughDate) : null, status: "draft" },
  });
  try {
    const env = await sendPdfForSignature({
      pdfBase64: pdf.toString("base64"),
      fileName: form.label,
      emailSubject: `Lien release to sign – ${me?.companyName} – Nemetz Residence`,
      signer: { email: String(b.supplierEmail), name: String(b.supplierName) },
      textTabs: tabs,
      signAnchor: "Claimant's Signature:",
      titleAnchor: "Claimant's Title:",
      dateAnchor: "Date of Signature:",
    });
    await prisma.supplierWaiver.update({ where: { id: row.id }, data: { envelopeId: env.envelopeId, status: "sent" } });
    return NextResponse.json({ success: true });
  } catch (e) {
    await prisma.supplierWaiver.delete({ where: { id: row.id } }).catch(() => {});
    return NextResponse.json({ success: false, message: e instanceof Error ? e.message.slice(0, 200) : "DocuSign send failed" }, { status: 502 });
  }
}
