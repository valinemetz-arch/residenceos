import { NextRequest, NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";
import { buildSubcontractDocx } from "@/lib/subcontract";
import { sendDocumentForSignature } from "@/lib/docusign";
import { sendAwardEmail } from "@/lib/email";

export const maxDuration = 60;

// POST /api/bids/:id/award   (owner/admin only)
// 1. Builds the subcontract from the master agreement with the trade's scope (Exhibit B) and price.
// 2. Sends it through DocuSign: subcontractor signs first, then the owner.
// 3. Marks the bid awarded (other bids for the trade -> not awarded).
// 4. Updates that trade's budget line to the awarded amount and locks it as a secured price.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));

  const bid = await prisma.bid.findUnique({ where: { id }, include: { contractor: true, trade: true, project: true, contract: true } });
  if (!bid) return NextResponse.json({ success: false, message: "Bid not found" }, { status: 404 });
  if (bid.status === "approved" || bid.contract) return NextResponse.json({ success: false, message: "This bid has already been awarded" }, { status: 400 });

  const owner = await prisma.user.findFirst({ where: { role: "owner", isActive: true }, orderBy: { createdAt: "asc" } });
  const ownerEmail = body.ownerEmail || process.env.OWNER_SIGNER_EMAIL || owner?.email;
  const ownerName = body.ownerName || process.env.OWNER_SIGNER_NAME || owner?.name || "Valeska Nemetz";
  if (!ownerEmail) return NextResponse.json({ success: false, message: "No owner signer email configured" }, { status: 400 });

  const c = bid.contractor;
  const signerName = body.signerName || c.contactName || c.companyName;
  const tradeName = bid.trade?.name || "General";

  // Build + send first; nothing is changed if this fails.
  let envelopeId: string;
  let docUrl: string | null = null;
  let sections;
  try {
    const built = await buildSubcontractDocx(bid.id, signerName);
    sections = built.sections;
    const fileName = `Subcontract - ${tradeName} - ${c.companyName}.docx`;
    try {
      const blob = await put(`uploads/document/owner/subcontracts/${bid.id}.docx`, built.buffer, {
        access: "private", addRandomSuffix: true,
        contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      docUrl = blob.url;
    } catch (e) {
      console.error("Could not store subcontract copy:", e);
    }
    const sent = await sendDocumentForSignature({
      documentBase64: built.buffer.toString("base64"),
      fileName,
      fileExtension: "docx",
      emailSubject: `Subcontract for signature – ${tradeName} – 1330 Paseo de Caballo`,
      signers: [
        { email: c.email, name: signerName, routingOrder: 1, anchor: "/sn1/" },
        { email: ownerEmail, name: ownerName, routingOrder: 2, anchor: "/on1/" },
      ],
    });
    envelopeId = sent.envelopeId;
  } catch (e) {
    console.error("Award failed:", e);
    return NextResponse.json({ success: false, message: e instanceof Error ? e.message : "Could not send the subcontract" }, { status: 502 });
  }

  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    await tx.bid.update({ where: { id: bid.id }, data: { status: "approved" } });
    if (bid.tradeId)
      await tx.bid.updateMany({ where: { projectId: bid.projectId, tradeId: bid.tradeId, id: { not: bid.id }, status: "pending" }, data: { status: "rejected" } });

    const contract = await tx.contract.create({
      data: {
        projectId: bid.projectId, bidId: bid.id, contractorId: c.id, envelopeId,
        signerEmail: c.email, signerName,
        projectDetails: { projectName: bid.project.name, tradeService: tradeName, contractAmount: bid.amount, scope: JSON.parse(JSON.stringify(sections)) },
        status: "sent", sentAt: now, documentUrl: docUrl,
      },
    });
    if (docUrl)
      await tx.document.create({
        data: { name: `Subcontract – ${tradeName} – ${c.companyName}`, type: "other", fileUrl: docUrl, fileName: `subcontract-${bid.id}.docx`,
          fileType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          description: "OWNER ONLY – generated subcontract sent for signature.", contractId: contract.id, contractorId: c.id },
      });

    // Budget: the trade's line, else a line whose description names the trade, else a new line.
    let item = bid.tradeId ? await tx.budgetItem.findFirst({ where: { tradeId: bid.tradeId, lockedAt: null } }) : null;
    if (!item) {
      const candidates = await tx.budgetItem.findMany({ where: { lockedAt: null } });
      const words = tradeName.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
      item = candidates.find((b) => words.some((w) => b.description.toLowerCase().includes(w))) || null;
    }
    const note = `Secured ${now.toLocaleDateString("en-US")}: ${c.companyName} bid ${bid.amount.toLocaleString("en-US", { style: "currency", currency: "USD" })} awarded.`;
    const budget = item
      ? await tx.budgetItem.update({
          where: { id: item.id },
          data: { tradeId: bid.tradeId, securedAmount: bid.amount, securedBidId: bid.id, lockedAt: now, status: "secured", vendor: c.companyName,
            notes: [item.notes, note].filter(Boolean).join("\n") },
        })
      : await tx.budgetItem.create({
          data: { category: "contract", description: tradeName, budgetedAmount: bid.amount, tradeId: bid.tradeId, securedAmount: bid.amount,
            securedBidId: bid.id, lockedAt: now, status: "secured", vendor: c.companyName, notes: note },
        });
    return { contract, budget };
  });

  await sendAwardEmail(c.email, c.companyName, tradeName, bid.amount);

  return NextResponse.json({
    success: true,
    data: { envelopeId, contractId: result.contract.id, budgetItemId: result.budget.id, budgetLine: result.budget.description, securedAmount: bid.amount },
    message: `Awarded to ${c.companyName}; subcontract sent for signature and budget secured.`,
  });
}
