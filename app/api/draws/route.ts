import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";
import { getLenderViewer } from "@/lib/lenderAuth";

// Default stage-draw schedule for a custom-home construction loan (replace with the lender's).
const DEFAULT_DRAWS = [
  { number: 0, name: "Site work – grading, underground utilities, retaining walls, septic tank & laterals", percent: 10, criteria: "Pad certified by the soils engineer, retaining walls complete, utilities and septic tank/lines installed and inspected." },
  { number: 1, name: "Foundation & slab", percent: 12, criteria: "Footings, stem walls and slab poured; foundation inspection signed off; hold-downs set." },
  { number: 2, name: "Framing & dry-in – framing, steel, roof, windows & exterior doors", percent: 23, criteria: "Frame inspection signed, roof on, windows/doors installed, building weather-tight." },
  { number: 3, name: "Rough-ins – plumbing, fire sprinklers, HVAC, electrical, low voltage", percent: 15, criteria: "All rough-in inspections signed off (plumbing, mechanical, electrical, fire sprinkler)." },
  { number: 4, name: "Close-in & interiors – insulation, drywall/plaster, exterior stone, cabinets, tile, counters, pool shell", percent: 18, criteria: "Insulation inspection signed, drywall/plaster complete, cabinets set, exterior finish complete." },
  { number: 5, name: "Finishes – flooring, doors & trim, fixtures, appliances, decks, garage doors, exterior metal", percent: 14, criteria: "Finishes installed, fixtures and appliances set, decks and railings complete." },
  { number: 6, name: "Completion – landscape, irrigation, final cleaning, final inspection, Notice of Completion, retention", percent: 8, criteria: "Final building inspection / certificate of occupancy, Notice of Completion recorded, all final lien releases in." },
];

export async function GET(req: NextRequest) {
  const owner = await hasWriteAccess(req);
  if (!owner && !(await getLenderViewer(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (owner && (await prisma.loanDraw.count()) === 0) {
    for (const d of DEFAULT_DRAWS) await prisma.loanDraw.create({ data: { ...d, status: d.number === 0 ? "open" : "upcoming" } });
  }
  const draws = await prisma.loanDraw.findMany({
    orderBy: { number: "asc" },
    include: { payApps: { where: { status: { not: "rejected" } }, select: { id: true, number: true, netAmount: true, status: true, paidAmount: true, contractor: { select: { companyName: true } }, trade: { select: { name: true } } } } },
  });
  const trades = await prisma.trade.findMany({ where: { drawStage: { not: null } }, select: { name: true, drawStage: true, sequence: true }, orderBy: { sequence: "asc" } });
  return NextResponse.json({ data: draws.map((d) => ({ ...d, trades: trades.filter((t) => t.drawStage === d.number).map((t) => t.name) })) });
}

// PATCH /api/draws  { id, name?, percent?, amount?, criteria?, status?, inspectionDate?, fundedAmount?, notes? }
export async function PATCH(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const b = await req.json();
  const data: Record<string, unknown> = {};
  for (const k of ["name", "criteria", "notes"]) if (typeof b[k] === "string") data[k] = b[k].slice(0, 2000);
  for (const k of ["percent", "amount", "fundedAmount"]) if (b[k] !== undefined) data[k] = b[k] === null || b[k] === "" ? null : Number(b[k]);
  if (b.inspectionDate !== undefined) data.inspectionDate = b.inspectionDate ? new Date(b.inspectionDate) : null;
  if (typeof b.status === "string" && ["upcoming", "open", "requested", "inspected", "funded"].includes(b.status)) {
    data.status = b.status;
    if (b.status === "requested") data.requestedAt = new Date();
    if (b.status === "funded") data.fundedAt = new Date();
  }
  const d = await prisma.loanDraw.update({ where: { id: String(b.id) }, data });
  return NextResponse.json({ data: d });
}
