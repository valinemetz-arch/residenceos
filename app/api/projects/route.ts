import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { successResponse, errorResponse } from "@/lib/api";
import { hasWriteAccess } from "@/lib/apiAuth";
import { effectiveTradeIds } from "@/lib/contractorTrades";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const contractorId = searchParams.get("contractorId");

    let where: any = { status: "active" };

    // If contractorId is provided, filter by matching trades
    if (contractorId) {
      const { tradeIds, isGeneralContractor } = await effectiveTradeIds(contractorId);

      if (tradeIds.length === 0) {
        // Contractor has no trades, return empty list
        return NextResponse.json(successResponse([]));
      }

      // A general contractor sees every active project. Others see projects
      // tagged with one of their trades, or projects not tagged to any
      // trade yet (open to all trades).
      if (!isGeneralContractor) {
        where.OR = [{ trades: { some: { tradeId: { in: tradeIds } } } }, { trades: { none: {} } }];
      }
    }

    const projects = await prisma.project.findMany({
      where,
      include: {
        spaces: { select: { id: true, name: true } },
        bids: { select: { id: true } },
        trades: { include: { trade: true } }
      },
      orderBy: { createdAt: "desc" },
    });

    // The project budget is the owner's number - never shown to contractors.
    const data = (await hasWriteAccess(req)) ? projects : projects.map((p) => ({ ...p, budget: null }));
    return NextResponse.json(successResponse(data));
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      errorResponse("Failed to fetch projects"),
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const project = await prisma.project.create({
      data: {
        name: body.name,
        address: body.address || null,
        description: body.description || null,
        budget: body.budget || null,
        startDate: body.startDate ? new Date(body.startDate) : null,
        endDate: body.endDate ? new Date(body.endDate) : null,
      },
    });

    return NextResponse.json(
      successResponse(project, "Project created"),
      { status: 201 }
    );
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      errorResponse("Failed to create project"),
      { status: 500 }
    );
  }
}
