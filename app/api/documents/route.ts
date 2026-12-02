import { NextRequest, NextResponse, after } from "next/server";
import { looksLikeProductSpec, processSpecForWarranties } from "@/lib/warrantyIntake";
import { runBidReview } from "@/lib/bidReview";

// Spec-sheet uploads trigger a background warranty pull (web research + PDF save).
export const maxDuration = 300;
import { prisma } from "@/lib/prisma";
import { successResponse, errorResponse } from "@/lib/api";
import { hasWriteAccess } from "@/lib/apiAuth";
import { getContractorId } from "@/lib/contractorSession";
import { effectiveTradeIds } from "@/lib/contractorTrades";
import { contractorDocumentWhere } from "@/lib/contractorDocs";

// Files uploaded under this Blob prefix are owner-only (bids, contracts,
// permits, due diligence). Only owner/admin logins or the agent API key see
// them; contractors and anonymous callers never get them in a listing.
const OWNER_ONLY_PREFIX = "/uploads/document/owner/";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get("projectId");

    // projectId scopes to the contractor bidding/contract subsystem's
    // documents. Omitting it (the Owner Dashboard / Contractor Portal
    // "Project" tab) returns every house document, with the relations
    // needed to group by room and trade-scope by specification.
    const canSeeOwnerOnly = await hasWriteAccess(req);
    let ownerFilter: any = canSeeOwnerOnly ? {} : { NOT: { fileUrl: { contains: OWNER_ONLY_PREFIX } } };
    // A signed-in contractor only gets their own trade's documents (see
    // lib/contractorDocs.ts), never the whole house's.
    if (!canSeeOwnerOnly) {
      const cid = await getContractorId(req);
      if (cid) {
        const { tradeIds } = await effectiveTradeIds(cid);
        ownerFilter = (await contractorDocumentWhere(tradeIds, cid)).where;
      }
    }

    const documents = await prisma.document.findMany({
      where: { ...(projectId ? { projectId } : {}), ...ownerFilter },
      include: {
        space: { select: { id: true, name: true } },
        specification: { select: { id: true, trade: true } },
      },
      orderBy: { revisionDate: "desc" },
    });

    return NextResponse.json({
      success: true,
      data: documents,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch documents" },
      { status: 500 }
    );
  }
}

// POST /api/documents - Create a Document record for an already-uploaded
// file (call /api/upload first to get fileUrl/fileName/fileSize/fileType).
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if (!body.name || !body.fileUrl || !body.fileName) {
      return NextResponse.json(
        errorResponse("name, fileUrl, and fileName are required"),
        { status: 400 }
      );
    }

    // Only owner/admin (or the agent key) may tag a document for the lender
    // portal or publish it to every contractor. A contractor (proxy.ts lets
    // them through for portal uploads) may only file documents under their
    // own account and their own bids.
    const isOwner = await hasWriteAccess(req);
    const lenderCategory = body.lenderCategory && isOwner ? String(body.lenderCategory) : null;
    if (!isOwner) {
      const contractorId = await getContractorId(req);
      if (!contractorId) {
        return NextResponse.json(errorResponse("Sign in required"), { status: 401 });
      }
      if (body.bidId) {
        const bid = await prisma.bid.findUnique({ where: { id: String(body.bidId) }, select: { contractorId: true } });
        if (bid?.contractorId !== contractorId) {
          return NextResponse.json(errorResponse("Not your bid"), { status: 403 });
        }
      }
      body.contractorId = contractorId;
      body.visibleToAll = false;
      body.contractId = null;
      body.changeOrderId = null;
      body.budgetItemId = null;
    }

    const document = await prisma.document.create({
      data: {
        name: body.name,
        lenderCategory,
        type: body.type || "other",
        fileUrl: body.fileUrl,
        fileName: body.fileName,
        fileSize: body.fileSize || null,
        fileType: body.fileType || null,
        description: body.description || null,
        spaceId: body.spaceId || null,
        assetId: body.assetId || null,
        systemId: body.systemId || null,
        taskId: body.taskId || null,
        specificationId: body.specificationId || null,
        milestoneId: body.milestoneId || null,
        maintenanceId: body.maintenanceId || null,
        budgetItemId: body.budgetItemId || null,
        warrantyId: body.warrantyId || null,
        projectId: body.projectId || null,
        bidId: body.bidId || null,
        contractId: body.contractId || null,
        contractorId: body.contractorId || null,
        changeOrderId: body.changeOrderId || null,
        tradeId: body.tradeId || null,
        visibleToAll: !!body.visibleToAll,
      },
    });

    // A bid document attached? Re-check the bid against the spec.
    if (document.bidId && /pdf/i.test(document.fileType || document.fileName || "")) {
      const bidId = document.bidId;
      after(async () => { await runBidReview(bidId).catch((e) => console.error("bid review", e)); });
    }

    // Product spec / manual? Pull its manufacturer warranty onto the Warranties page.
    if (looksLikeProductSpec(document) && !document.lenderCategory && !document.fileUrl.includes("/uploads/document/owner/")) {
      after(async () => {
        try {
          await processSpecForWarranties(document.id);
        } catch (e) {
          console.error("Warranty intake failed for", document.id, e);
        }
      });
    }

    return NextResponse.json(successResponse(document, "Document created"), {
      status: 201,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json(errorResponse("Failed to create document"), {
      status: 500,
    });
  }
}

// DELETE /api/documents?id=... - remove a document record (owner/admin or
// the agent key). The stored file stays in Blob storage.
export async function DELETE(req: NextRequest) {
  if (!(await hasWriteAccess(req))) {
    return NextResponse.json(errorResponse("Not allowed"), { status: 403 });
  }
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json(errorResponse("id is required"), { status: 400 });
  try {
    await prisma.document.delete({ where: { id } });
    return NextResponse.json(successResponse(null, "Document deleted"));
  } catch {
    return NextResponse.json(errorResponse("Document not found"), { status: 404 });
  }
}

// PATCH /api/documents?id=... - owner/agent: retag who sees a document
// (tradeId, visibleToAll) or rename it.
export async function PATCH(req: NextRequest) {
  if (!(await hasWriteAccess(req))) {
    return NextResponse.json(errorResponse("Not allowed"), { status: 403 });
  }
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json(errorResponse("id is required"), { status: 400 });
  const body = await req.json();
  const data: Record<string, unknown> = {};
  if ("tradeId" in body) data.tradeId = body.tradeId || null;
  if ("visibleToAll" in body) data.visibleToAll = !!body.visibleToAll;
  if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim();
  try {
    const doc = await prisma.document.update({ where: { id }, data, select: { id: true, name: true, tradeId: true, visibleToAll: true } });
    return NextResponse.json(successResponse(doc));
  } catch {
    return NextResponse.json(errorResponse("Document not found"), { status: 404 });
  }
}
