import { prisma } from "@/lib/prisma";

// Which house documents a bidding contractor may see. A document tagged to a
// trade is shown ONLY to that trade (plus trades given an additive grant on
// the Trade Access page, and general contractors, who hold every trade).
// visibleToAll applies only to untagged, whole-project documents such as the
// approved plan set or the BIM model - it no longer leaks one trade's specs
// (cabinets, appliances, plumbing) to every other trade.
export const OWNER_ONLY_PREFIX = "/uploads/document/owner/";

export async function contractorDocumentWhere(tradeIds: string[], contractorId?: string | null) {
  const grants = tradeIds.length
    ? await prisma.tradeResourceAccess.findMany({ where: { tradeId: { in: tradeIds }, resourceType: "document" }, select: { resourceId: true } })
    : [];
  const grantedIds = [...new Set(grants.map((g) => g.resourceId))];
  return {
    where: {
      NOT: { fileUrl: { contains: OWNER_ONLY_PREFIX } },
      OR: [
        ...(tradeIds.length ? [{ tradeId: { in: tradeIds } }] : []),
        ...(grantedIds.length ? [{ id: { in: grantedIds } }] : []),
        { visibleToAll: true, tradeId: null },
        ...(contractorId ? [{ contractorId }] : []),
      ],
    },
    grantedIds,
  };
}
