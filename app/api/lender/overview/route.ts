import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getLenderViewer, isManager } from "@/lib/lenderAuth";
import { LENDER_CHECKLIST } from "@/lib/lenderChecklist";

const OWNER_ONLY_PREFIX = "/uploads/document/owner/";

// GET /api/lender/overview - everything the lender portal shows (read-only).
export async function GET(req: NextRequest) {
  const viewer = await getLenderViewer(req);
  if (!viewer) return NextResponse.json({ success: false, message: "Not authorized" }, { status: 401 });

  const project = await prisma.project.findFirst({
    orderBy: { createdAt: "asc" },
    include: {
      timelineSteps: { orderBy: { order: "asc" } },
      contacts: { orderBy: { order: "asc" } },
    },
  });

  const [budgetItems, awardedBids, changeOrders, docs, photos] = await Promise.all([
    prisma.budgetItem.findMany({
      orderBy: [{ category: "asc" }, { description: "asc" }],
      select: {
        id: true, category: true, description: true, budgetedAmount: true, actualAmount: true, status: true,
        vendor: true, securedAmount: true, lockedAt: true, paidDate: true, tradeId: true, trade: { select: { name: true } },
      },
    }),
    prisma.bid.findMany({
      where: { status: "approved" },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true, amount: true, submittedAt: true, updatedAt: true,
        trade: { select: { name: true } },
        contractor: {
          select: {
            companyName: true, contactName: true, email: true, phone: true, licenseNumber: true, licenseStatus: true,
            licenseClassifications: true, licenseExpiry: true, insuranceExpiry: true, insuranceDocument: true,
          },
        },
        contract: { select: { status: true, sentAt: true, signedAt: true, completedAt: true, documentUrl: true } },
      },
    }),
    prisma.changeOrder.findMany({
      orderBy: { number: "asc" },
      select: {
        id: true, number: true, title: true, adjustmentAmount: true, scheduleImpact: true, status: true, reason: true, approvedAt: true,
        contract: { select: { contractor: { select: { companyName: true } } } },
      },
    }),
    prisma.document.findMany({
      where: {
        OR: [
          { lenderCategory: { not: null } },
          {
            AND: [
              { NOT: { fileUrl: { contains: OWNER_ONLY_PREFIX } } },
              { OR: [{ type: { in: ["plan", "permit", "report"] } }, { name: { contains: "Bid Schedules", mode: "insensitive" } }] },
            ],
          },
        ],
      },
      orderBy: { revisionDate: "desc" },
      select: { id: true, name: true, type: true, fileUrl: true, fileName: true, fileType: true, description: true, revisionDate: true, versionNumber: true, lenderCategory: true },
    }),
    prisma.photo.findMany({
      where: { NOT: { url: { contains: "/inspiration/" } } },
      orderBy: { takeDate: "desc" },
      take: 48,
      select: { id: true, url: true, caption: true, takeDate: true, constructionPhase: true },
    }),
  ]);

  // Bids received (not yet awarded), matched to budget lines by trade
  const pendingBids = await prisma.bid.findMany({ where: { status: "pending" }, select: { amount: true, tradeId: true, trade: { select: { name: true } } } });
  const budgetWithBids = budgetItems.map((b) => {
    const tName = b.trade?.name?.toLowerCase();
    const matches = pendingBids.filter((x) => {
      const n = x.trade?.name?.toLowerCase();
      if (!n) return false;
      if (n === tName || (x.tradeId && x.tradeId === b.tradeId)) return true;
      const d = b.description.toLowerCase();
      // "Pool & Spa" bids match "Pool / Spa"; "Plumbing Labor" matches "Plumbing".
      return d.includes(n) || d.split(/[^a-z]+/)[0] === n.split(/[^a-z]+/)[0];
    });
    return { ...b, bidsReceived: matches.length, lowBid: matches.length ? Math.min(...matches.map((m) => m.amount)) : null };
  });

  // Budget totals
  const totals = budgetItems.reduce(
    (t, b) => {
      t.budgeted += b.budgetedAmount || 0;
      t.secured += b.securedAmount || 0;
      t.actual += b.actualAmount || 0;
      if (b.status === "paid") t.paid += b.actualAmount || b.securedAmount || b.budgetedAmount || 0;
      t.current += b.securedAmount ?? b.budgetedAmount ?? 0;
      return t;
    },
    { budgeted: 0, secured: 0, actual: 0, paid: 0, current: 0 }
  );
  const approvedCO = changeOrders.filter((c) => c.status === "approved" || c.status === "completed").reduce((s, c) => s + (c.adjustmentAmount || 0), 0);

  // Checklist status
  const re = (r: RegExp) => docs.some((d) => r.test(d.name) || r.test(d.fileName));
  const autoStatus: Record<string, boolean> = {
    plans: docs.some((d) => d.type === "plan"),
    permits: docs.some((d) => d.type === "permit"),
    title24: re(/title\s*24|cf1r|manual\s*j|acca/i),
    soils: re(/soil|geotech|percolation|perc\b|\bSER\b/i),
    specs: re(/bid schedules|specification/i),
    budget: budgetItems.length > 0,
    schedule: (project?.timelineSteps.length || 0) > 0,
    subs: awardedBids.length > 0,
    subInsurance: awardedBids.length > 0 && awardedBids.every((b) => !!b.contractor.insuranceDocument),
    changeOrders: changeOrders.length > 0,
  };
  const checklist = LENDER_CHECKLIST.map((item) => {
    const tagged = docs.filter((d) => d.lenderCategory === item.key);
    const done = tagged.length > 0 || (item.auto ? autoStatus[item.auto] : false);
    return { ...item, done, documents: tagged.map((d) => d.id) };
  });

  return NextResponse.json({
    success: true,
    data: {
      viewer: { role: viewer.role, name: viewer.name, canManage: isManager(viewer.role) },
      project: project && {
        name: project.name, address: project.address, description: project.description, budget: project.budget,
        startDate: project.startDate, endDate: project.endDate, phase: project.phase, status: project.status,
        timeline: project.timelineSteps.map((s) => ({ label: s.label, dateLabel: s.dateLabel })),
        contacts: project.contacts.map((c) => ({ name: c.name, role: c.role, phone: c.phone })),
      },
      budget: { items: budgetWithBids, totals: { ...totals, approvedChangeOrders: approvedCO } },
      awardedBids,
      changeOrders,
      documents: docs,
      photos,
      checklist,
    },
  });
}
