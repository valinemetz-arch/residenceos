import { NextRequest, NextResponse, after } from "next/server";
import { looksLikeProductSpec, processSpecForWarranties } from "@/lib/warrantyIntake";

// Spec-sheet uploads trigger a background warranty pull (web research + PDF save).
export const maxDuration = 300;
import { prisma } from "@/lib/prisma";
import { successResponse, errorResponse } from "@/lib/api";
import { hasWriteAccess } from "@/lib/apiAuth";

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
    const ownerFilter = canSeeOwnerOnly ? {} : { NOT: { fileUrl: { contains: OWNER_ONLY_PREFIX } } };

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

    // Only owner/admin (or the agent key) may tag a document for the lender portal.
    const lenderCategory = body.lenderCategory && (await hasWriteAccess(req)) ? String(body.lenderCategory) : null;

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
