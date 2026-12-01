import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getContractorId } from "@/lib/contractorSession";
import { effectiveTradeIds } from "@/lib/contractorTrades";

// Everything a subcontractor needs for their trade(s), and nothing else:
// selections/specs, confirmed takeoff quantities, plans & spec documents,
// and inspiration photos for their trade or the rooms they're working in.

// Inspiration topics per trade (matched against photo captions / room names).
const TOPICS: [RegExp, string[]][] = [
  [/appliance/i, ["kitchen", "pantry", "laundry", "outdoor kitchen", "bbq"]],
  [/cabinet/i, ["cabinet", "kitchen", "pantry", "laundry", "mud room", "bath", "closet", "office"]],
  [/countertop/i, ["kitchen", "island", "bath", "pantry", "laundry", "wet bar"]],
  [/tile|waterproof/i, ["bath", "shower", "backsplash", "laundry", "kitchen", "tile"]],
  [/plumbing/i, ["bath", "shower", "kitchen", "laundry", "outdoor shower"]],
  [/flooring/i, ["living", "kitchen", "dining", "bedroom", "entry", "floor"]],
  [/finish carpentry|interior door|drywall|painting/i, ["doors & trim", "wood ceiling", "entry", "hall", "closet", "stairs", "office", "living", "beam", "paneling"]],
  [/fireplace|stone|masonry/i, ["fireplace", "stone", "exterior"]],
  [/roof|stucco|exterior|window|garage door|gutter|metalwork|structural/i, ["exterior", "garage", "front entry", "windows", "glass doors", "siding", "color board"]],
  [/landscape|irrigation|fenc|flatwork|retaining|grading|underground/i, ["landscape", "pool & yard", "gravel", "terrace", "path", "garden", "rocks", "outdoor"]],
  [/pool|spa/i, ["pool", "hot tub", "spa", "lounge", "terrace"]],
  [/deck|railing|patio cover|pergola|outdoor kitchen/i, ["outdoor living", "covered deck", "deck", "pergola", "bbq", "lounge"]],
  [/electrical|low voltage|audio|security|solar|lighting|hvac|insulation|sprinkler|framing|foundation/i, ["exterior", "great room", "living", "kitchen"]],
  [/glass|mirror|shower door/i, ["bath", "shower", "mirror"]],
  [/window covering/i, ["living", "bedroom", "great room", "windows"]],
];

export async function GET(req: NextRequest) {
  const contractorId = await getContractorId(req);
  if (!contractorId) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  // A general contractor sees every trade's scope (see lib/contractorTrades.ts).
  const { tradeIds, myTrades, isGeneralContractor } = await effectiveTradeIds(contractorId);
  const tradeNames = isGeneralContractor
    ? (await prisma.trade.findMany({ select: { name: true } })).map((t) => t.name)
    : myTrades.map((t) => t.name);
  const grants = tradeIds.length ? await prisma.tradeResourceAccess.findMany({ where: { tradeId: { in: tradeIds } } }) : [];
  const granted = (type: string) => grants.filter((g) => g.resourceType === type).map((g) => g.resourceId);

  const [assets, takeoff, documents, photos, house] = await Promise.all([
    prisma.asset.findMany({
      where: { OR: [{ tradeId: { in: tradeIds } }, { id: { in: granted("asset") } }] },
      select: { id: true, name: true, manufacturer: true, model: true, finish: true, size: true, notes: true, manualUrl: true, trade: { select: { name: true } }, space: { select: { id: true, name: true } }, documents: { select: { id: true, name: true, fileUrl: true } } },
      orderBy: [{ space: { name: "asc" } }, { name: "asc" }],
    }),
    prisma.takeoffItem.findMany({ where: { tradeId: { in: tradeIds }, status: "confirmed" }, select: { id: true, description: true, quantity: true, unit: true, trade: { select: { name: true } } } }),
    prisma.document.findMany({
      where: {
        NOT: { fileUrl: { contains: "/uploads/document/owner/" } },
        OR: [{ tradeId: { in: tradeIds } }, { id: { in: granted("document") } }, { visibleToAll: true }, { contractorId }],
      },
      select: { id: true, name: true, type: true, fileUrl: true, tradeId: true },
      orderBy: { name: "asc" },
    }),
    prisma.photo.findMany({ where: { OR: [{ caption: { startsWith: "Inspiration" } }, { caption: { startsWith: "Pinterest" } }, { caption: { startsWith: "Instagram" } }] }, select: { id: true, url: true, caption: true, space: { select: { name: true } } } }),
    prisma.project.findFirst({ where: { status: "active" }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, address: true, phase: true, gateCode: true } }),
  ]);

  const words = new Set<string>();
  for (const n of tradeNames) for (const [re, ws] of TOPICS) if (re.test(n)) ws.forEach((w) => words.add(w));
  const rooms = new Set(assets.map((a) => a.space?.name?.toLowerCase()).filter(Boolean) as string[]);
  const inspiration = photos
    .filter((p) => {
      const c = (p.caption || "").toLowerCase();
      const room = p.space?.name?.toLowerCase();
      return [...words].some((w) => c.includes(w)) || (room && rooms.has(room) && [...words].some((w) => room.includes(w)));
    })
    .slice(0, 80);

  return NextResponse.json({
    success: true,
    data: {
      trades: myTrades.map((t) => ({ id: t.id, name: t.name })),
      isGeneralContractor,
      house,
      assets,
      takeoff,
      plans: documents.filter((d) => d.type === "plan"),
      specs: documents.filter((d) => d.type !== "plan" && ((d.tradeId && tradeIds.includes(d.tradeId)) || granted("document").includes(d.id))),
      otherDocs: documents.filter((d) => d.type !== "plan" && !d.tradeId),
      inspiration,
    },
  });
}
