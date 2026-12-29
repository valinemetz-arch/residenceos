import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";

export async function GET(req: NextRequest) {
  try {
    const trades = await prisma.trade.findMany({
      orderBy: [{ sequence: { sort: "asc", nulls: "last" } }, { name: "asc" }],
      select: { id: true, name: true, description: true, sequence: true, drawStage: true }
    });

    return NextResponse.json({ trades }, { status: 200 });
  } catch (error) {
    console.error("Error fetching trades:", error);
    return NextResponse.json(
      { error: "Failed to fetch trades" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    // Owner/admin login or the agent API key.
    if (!(await hasWriteAccess(req))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { name, description } = await req.json();

    if (!name || typeof name !== "string" || name.trim().length === 0) {
      return NextResponse.json(
        { error: "Trade name is required" },
        { status: 400 }
      );
    }

    const trade = await prisma.trade.create({
      data: {
        name: name.trim(),
        description: description?.trim() || null
      }
    });

    return NextResponse.json({ trade }, { status: 201 });
  } catch (error: any) {
    if (error.code === "P2002") {
      return NextResponse.json(
        { error: "Trade already exists" },
        { status: 409 }
      );
    }
    console.error("Error creating trade:", error);
    return NextResponse.json(
      { error: "Failed to create trade" },
      { status: 500 }
    );
  }
}

// PATCH /api/trades  [{ name, sequence?, drawStage? }]  – construction order + loan draw stage (owner / agent key)
export async function PATCH(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const rows = (await req.json()) as { name: string; sequence?: number | null; drawStage?: number | null }[];
  let updated = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    const res = await prisma.trade.updateMany({ where: { name: String(r.name) }, data: { sequence: r.sequence ?? null, drawStage: r.drawStage ?? null } });
    updated += res.count;
  }
  return NextResponse.json({ updated });
}
