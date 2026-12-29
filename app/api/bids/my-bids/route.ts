import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { successResponse, errorResponse } from "@/lib/api";
import { getContractorId } from "@/lib/contractorSession";
import { subFacingFlags } from "@/lib/bidReviewShare";

// A contractor's own bids, with the plan/spec check results they need to act on.
// Price comparisons to budget or other bidders are never included.
export async function GET(req: NextRequest) {
  try {
    const contractorId = await getContractorId(req);
    if (!contractorId) return NextResponse.json(errorResponse("Unauthorized"), { status: 401 });
    const bids = await prisma.bid.findMany({
      where: { contractorId },
      include: {
        project: { select: { id: true, name: true, address: true } },
        trade: { select: { id: true, name: true } },
        documents: { select: { id: true, name: true } },
        reviews: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, verdict: true, flags: true, createdAt: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    const data = bids.map(({ reviews, ...b }) => {
      const r = reviews[0];
      return {
        ...b,
        review: r ? { status: r.status, checkedAt: r.createdAt, ready: r.verdict === "ready", items: r.status === "done" ? subFacingFlags(r.flags) : [] } : null,
      };
    });
    return NextResponse.json(successResponse(data));
  } catch (error) {
    console.error(error);
    return NextResponse.json(errorResponse("Failed to fetch bids"), { status: 500 });
  }
}
