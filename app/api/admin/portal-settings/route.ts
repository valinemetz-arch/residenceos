import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";

// Owner: what bidders see on the contractor landing page (project blurb, bid
// deadline, build timeline) and the expected start month for each trade.
async function house() {
  return prisma.project.findFirst({ where: { status: "active" }, orderBy: { createdAt: "asc" } });
}

export async function GET(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false }, { status: 401 });
  const [p, trades, images] = await Promise.all([
    house(),
    prisma.trade.findMany({ orderBy: [{ sequence: { sort: "asc", nulls: "last" } }, { name: "asc" }], select: { id: true, name: true, expectedStart: true, sequence: true, drawStage: true } }),
    prisma.photo.findMany({ where: { tradeRefId: { not: null } }, select: { id: true, url: true, caption: true, tradeRefId: true }, orderBy: { createdAt: "asc" } }),
  ]);
  return NextResponse.json({
    success: true,
    data: {
      project: p && { id: p.id, name: p.name, address: p.address, description: p.description, bidDueDate: p.bidDueDate, startDate: p.startDate, endDate: p.endDate, timelineNotes: p.timelineNotes },
      trades,
      images,
    },
  });
}

const d = (v: unknown) => (typeof v === "string" && v ? new Date(v.length === 10 ? v + "T17:00:00-08:00" : v) : v === "" || v === null ? null : undefined);

export async function POST(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const p = await house();
  if (p && b.project) {
    const x = b.project;
    await prisma.project.update({
      where: { id: p.id },
      data: {
        description: typeof x.description === "string" ? x.description : undefined,
        address: typeof x.address === "string" && x.address ? x.address : undefined,
        timelineNotes: typeof x.timelineNotes === "string" ? x.timelineNotes : undefined,
        bidDueDate: d(x.bidDueDate),
        startDate: d(x.startDate),
        endDate: d(x.endDate),
      },
    });
  }
  if (Array.isArray(b.trades)) {
    for (const t of b.trades as { id: string; expectedStart?: string | null }[]) {
      if (t?.id) await prisma.trade.update({ where: { id: t.id }, data: { expectedStart: t.expectedStart?.trim() || null } });
    }
  }
  return NextResponse.json({ success: true });
}
