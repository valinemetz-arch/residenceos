import { NextRequest, NextResponse, after } from "next/server";
import { getContractorId } from "@/lib/contractorSession";
import { sendBidReceivedEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";
import { runBidReview } from "@/lib/bidReview";
import { cleanLineItems, lineTotal } from "@/lib/bidLineItems";

// The bid review reads PDFs and calls Claude after the response is sent.
export const maxDuration = 300;

// Bid amounts are confidential: only the owner/admin (or the agent API key)
// may list bids. Contractors see their own via /api/bids/my-bids.
export async function GET(req: NextRequest) {
  try {
    if (!(await hasWriteAccess(req))) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get("projectId");
    const contractorId = searchParams.get("contractorId");
    const status = searchParams.get("status");

    const where: any = {};
    if (projectId) where.projectId = projectId;
    if (contractorId) where.contractorId = contractorId;
    if (status) where.status = status;

    const bids = await prisma.bid.findMany({
      where,
      include: {
        project: true,
        trade: true,
        documents: { select: { id: true, name: true, fileUrl: true, fileName: true } },
        reviews: { orderBy: { createdAt: "desc" }, take: 1 },
        contractor: {
          select: {
            id: true, email: true, companyName: true, contactName: true, phone: true, address: true, website: true, logo: true,
            licenseNumber: true, licenseExpiry: true, licenseStatus: true, licenseClassifications: true, description: true,
            insuranceExpiry: true, insuranceDocument: true, licenseDocument: true,
          },
        },
        contract: {
          select: {
            id: true,
            status: true,
            sentAt: true,
            signedAt: true,
          },
        },
      },
      orderBy: { submittedAt: "desc" },
    });

    return NextResponse.json({
      success: true,
      data: bids,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch bids" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { projectId, tradeId, notes, includesInstallation, installEstimate } = body;
    const workingDays = Number.isFinite(Number(body.workingDays)) && Number(body.workingDays) > 0 ? Math.round(Number(body.workingDays)) : null;
    const lineItems = cleanLineItems(body.lineItems);
    const amount = body.amount ? Number(body.amount) : lineItems ? lineTotal(lineItems) : 0;

    // The bidder is always the logged-in contractor (never trusted from the body).
    const contractorId = await getContractorId(req);
    if (!contractorId) {
      return NextResponse.json({ success: false, message: "Please sign in to submit a bid" }, { status: 401 });
    }
    if (!projectId || !amount || !tradeId) {
      return NextResponse.json({ success: false, message: "Project, trade, and amount are required" }, { status: 400 });
    }
    const ownsTrade = await prisma.contractorTrade.findFirst({ where: { contractorId, tradeId } });
    if (!ownsTrade) {
      return NextResponse.json({ success: false, message: "Add this trade to your profile before bidding on it" }, { status: 400 });
    }

    const me = await prisma.contractor.findUnique({ where: { id: contractorId }, select: { insuranceDocument: true, insuranceExpiry: true } });
    if (!me?.insuranceDocument) {
      return NextResponse.json({ success: false, message: "Upload your certificate of insurance on your Profile page before bidding" }, { status: 400 });
    }
    if (me.insuranceExpiry && me.insuranceExpiry < new Date()) {
      return NextResponse.json({ success: false, message: "Your insurance on file has expired. Upload a current certificate on your Profile page." }, { status: 400 });
    }

    const existingBid = await prisma.bid.findFirst({ where: { projectId, contractorId, tradeId } });
    if (existingBid) {
      return NextResponse.json({ success: false, message: "You already submitted a bid for this trade on this project" }, { status: 400 });
    }

    const bid = await prisma.bid.create({
      data: {
        projectId,
        contractorId,
        tradeId,
        amount,
        lineItems: lineItems ?? undefined,
        notes: notes || null,
        includesInstallation: includesInstallation ?? null,
        installEstimate: installEstimate || null,
        workingDays,
        submittedAt: new Date(),
        status: "pending",
      },
      include: { project: true, contractor: true, trade: true },
    });

    after(() => sendBidReceivedEmail(bid));
    // Give the sub ~2 minutes to attach their bid PDF, then review it against the spec
    // (an attached document triggers its own review, so skip if one already ran).
    after(async () => {
      await new Promise((r) => setTimeout(r, 120000));
      const done = await prisma.bidReview.count({ where: { bidId: bid.id } });
      if (!done) await runBidReview(bid.id).catch((e) => console.error("bid review", e));
    });

    const { password: _pw, ...contractor } = bid.contractor;
    return NextResponse.json({ success: true, data: { ...bid, contractor }, message: "Bid submitted successfully" }, { status: 201 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ success: false, message: "Failed to submit bid" }, { status: 500 });
  }
}
