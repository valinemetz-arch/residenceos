import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";

// Owner: build schedule assembled from the bids. Each trade starts at its
// expected start month (or right after the previous trade in construction
// order) and runs for the working days the sub quoted in their bid.
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function parseStart(s: string | null): Date | null {
  if (!s) return null;
  const iso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(`${iso[0]}T12:00:00Z`);
  const m = s.toLowerCase().match(/([a-z]{3})[a-z]*\.?\s+(\d{4})/);
  if (!m) return null;
  const mi = MONTHS.indexOf(m[1]);
  return mi < 0 ? null : new Date(Date.UTC(+m[2], mi, 1, 12));
}
const isWeekend = (d: Date) => d.getUTCDay() === 0 || d.getUTCDay() === 6;
function nextWorkday(d: Date) { const x = new Date(d); while (isWeekend(x)) x.setUTCDate(x.getUTCDate() + 1); return x; }
function addWorkdays(start: Date, n: number) {
  const x = nextWorkday(start);
  let left = Math.max(1, n) - 1;
  while (left > 0) { x.setUTCDate(x.getUTCDate() + 1); if (!isWeekend(x)) left--; }
  return x;
}
const daysFromText = (s: string | null) => {
  if (!s) return null;
  const m = s.match(/(\d+(?:\.\d+)?)\s*(working\s*days?|days?|d\b|weeks?|wks?)/i);
  if (!m) return null;
  return Math.round(parseFloat(m[1]) * (/w/i.test(m[2]) ? 5 : 1));
};

export async function GET(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false }, { status: 401 });
  const [trades, bids, project] = await Promise.all([
    prisma.trade.findMany({ where: { sequence: { not: null } }, orderBy: { sequence: "asc" }, select: { id: true, name: true, sequence: true, drawStage: true, expectedStart: true } }),
    prisma.bid.findMany({ where: { tradeId: { not: null }, status: { notIn: ["rejected", "withdrawn"] } }, select: { id: true, tradeId: true, status: true, amount: true, workingDays: true, installEstimate: true, contractor: { select: { companyName: true } } } }),
    prisma.project.findFirst({ where: { status: "active" }, orderBy: { createdAt: "asc" }, select: { startDate: true, endDate: true } }),
  ]);
  let cursor: Date | null = project?.startDate ? new Date(project.startDate) : null;
  const rows = trades.map((t) => {
    const tb = bids.filter((b) => b.tradeId === t.id);
    const awarded = tb.find((b) => b.status === "approved") || null;
    const pick = awarded || [...tb].sort((a, b) => a.amount - b.amount)[0] || null;
    const days = pick ? pick.workingDays ?? daysFromText(pick.installEstimate) : null;
    const planned = parseStart(t.expectedStart);
    const start = planned || cursor;
    const end = start && days ? addWorkdays(start, days) : null;
    if (end) { const n = new Date(end); n.setUTCDate(n.getUTCDate() + 1); cursor = nextWorkday(n); }
    return {
      tradeId: t.id, trade: t.name, sequence: t.sequence, stage: t.drawStage, expectedStart: t.expectedStart,
      source: awarded ? "awarded" : pick ? "low bid (not awarded)" : "no bid yet",
      contractor: pick?.contractor.companyName || null, workingDays: days,
      start: start ? nextWorkday(start).toISOString().slice(0, 10) : null, end: end ? end.toISOString().slice(0, 10) : null,
      bidCount: tb.length,
    };
  });
  const ends = rows.map((r) => r.end).filter(Boolean).sort() as string[];
  return NextResponse.json({ success: true, data: { rows, projectedFinish: ends.at(-1) || null, targetFinish: project?.endDate || null } });
}
