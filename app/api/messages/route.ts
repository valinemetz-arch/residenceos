import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notifyOwners, sendPlainEmail } from "@/lib/email";
import { hasWriteAccess } from "@/lib/apiAuth";
import { getContractorId } from "@/lib/contractorSession";
import { visibleToContractor, isAwarded, awardedGcs, contractorsForTrade, emailHtml } from "@/lib/messaging";

const OWNER_NAME = "Vali Nemetz (Owner)";

export async function GET(req: NextRequest) {
  try {
    const projectId = req.nextUrl.searchParams.get("projectId");
    if (!projectId) return NextResponse.json({ success: false, message: "projectId is required" }, { status: 400 });
    // proxy.ts forces contractorId to the signed-in contractor for contractor reads
    const contractorId = req.nextUrl.searchParams.get("contractorId");
    const messages = await prisma.message.findMany({
      where: contractorId ? visibleToContractor(projectId, contractorId) : { projectId },
      include: { contractor: { select: { companyName: true } } },
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({ success: true, data: messages });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ success: false, message: "Failed to fetch messages" }, { status: 500 });
  }
}

type Target = { id: string; companyName: string; email: string };

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { projectId } = body;
    const message = String(body.message || "").trim();
    if (!projectId || !message) return NextResponse.json({ success: false, message: "projectId and message are required" }, { status: 400 });

    const contractorId = await getContractorId(req);
    const isOwner = !contractorId && (await hasWriteAccess(req));
    if (!contractorId && !isOwner) return NextResponse.json({ success: false, message: "Please sign in" }, { status: 401 });

    const sender = contractorId ? await prisma.contractor.findUnique({ where: { id: contractorId }, select: { id: true, companyName: true } }) : null;
    const senderName = sender?.companyName || OWNER_NAME;

    // Replies inherit the conversation's audience.
    const parent = body.parentId ? await prisma.message.findUnique({ where: { id: String(body.parentId) } }) : null;
    const root = parent?.parentId ? await prisma.message.findUnique({ where: { id: parent.parentId } }) : parent;
    if (root && contractorId) {
      const canSee = root.contractorId === contractorId || root.toContractorIds.includes(contractorId) || root.toType === "all" || (root.contractorId === null && root.toType === null);
      if (!canSee) return NextResponse.json({ success: false, message: "Not allowed" }, { status: 403 });
    }

    let toType: string = root?.toType || String(body.toType || "owner");
    let toTradeId: string | null = root?.toTradeId || (body.toTradeId ? String(body.toTradeId) : null);
    let targets: Target[] = [];
    let toLabel = OWNER_NAME;

    if (root) {
      const ids = new Set<string>([...root.toContractorIds, ...(root.contractorId ? [root.contractorId] : [])]);
      if (contractorId) ids.delete(contractorId);
      targets = root.toType === "all" && !contractorId
        ? await prisma.contractor.findMany({ select: { id: true, companyName: true, email: true } })
        : await prisma.contractor.findMany({ where: { id: { in: [...ids] } }, select: { id: true, companyName: true, email: true } });
      toLabel = [contractorId ? OWNER_NAME : null, ...targets.map((t) => t.companyName)].filter(Boolean).join(", ") || OWNER_NAME;
    } else if (contractorId) {
      // Subs write to the owner, the GC, or (once awarded) another trade on the job.
      if (toType === "gc") {
        targets = (await awardedGcs()).filter((g) => g.id !== contractorId);
        toLabel = targets.length ? `General Contractor – ${targets.map((t) => t.companyName).join(", ")}` : OWNER_NAME;
      } else if (toType === "trade" || toType === "contractor") {
        if (!(await isAwarded(contractorId))) return NextResponse.json({ success: false, message: "You can message other trades once your bid is awarded." }, { status: 403 });
        if (toType === "trade" && toTradeId) {
          targets = (await contractorsForTrade(toTradeId, true)).filter((c) => c.id !== contractorId);
          const t = await prisma.trade.findUnique({ where: { id: toTradeId }, select: { name: true } });
          toLabel = `${t?.name || "Trade"} – ${targets.map((x) => x.companyName).join(", ") || "no awarded sub yet"}`;
        } else if (body.toContractorId) {
          const awardedIds = new Set((await prisma.bid.findMany({ where: { status: "approved" }, select: { contractorId: true } })).map((b) => b.contractorId));
          if (!awardedIds.has(String(body.toContractorId))) return NextResponse.json({ success: false, message: "That contractor isn't on the job" }, { status: 403 });
          targets = await prisma.contractor.findMany({ where: { id: String(body.toContractorId) }, select: { id: true, companyName: true, email: true } });
          toLabel = targets[0]?.companyName || "Contractor";
        }
        if (!targets.length) return NextResponse.json({ success: false, message: "No contractor on the job for that trade yet" }, { status: 400 });
      } else {
        toType = "owner";
      }
    } else {
      // Owner: one contractor, everyone bidding/working a trade, or all trades.
      if (toType === "all") {
        targets = await prisma.contractor.findMany({ select: { id: true, companyName: true, email: true } });
        toLabel = "All trades";
      } else if (toType === "trade" && toTradeId) {
        targets = await contractorsForTrade(toTradeId, !!body.awardedOnly);
        const t = await prisma.trade.findUnique({ where: { id: toTradeId }, select: { name: true } });
        toLabel = `${t?.name || "Trade"} (${targets.length} contractor${targets.length === 1 ? "" : "s"})`;
      } else {
        const id = String(body.toContractorId || body.contractorId || "");
        targets = id ? await prisma.contractor.findMany({ where: { id }, select: { id: true, companyName: true, email: true } }) : [];
        toType = "contractor";
        toLabel = targets[0]?.companyName || "";
      }
      if (!targets.length) return NextResponse.json({ success: false, message: "Choose who to send it to" }, { status: 400 });
    }

    const subject = String(body.subject || "").trim() || (root?.subject ? (root.subject.startsWith("Re:") ? root.subject : `Re: ${root.subject}`) : "(no subject)");
    const created = await prisma.message.create({
      data: {
        projectId,
        contractorId: contractorId || null,
        senderType: contractorId ? "contractor" : "owner",
        senderName,
        message,
        subject,
        toType,
        toTradeId,
        toContractorIds: toType === "all" && !root ? [] : targets.map((t) => t.id),
        parentId: root?.id || null,
      },
      include: { contractor: { select: { companyName: true } } },
    });

    // Email everyone on it (the owner always gets subs' messages).
    const site = process.env.SITE_URL || req.nextUrl.origin;
    const send = async () => {
      const convo = root?.id || created.id;
      if (contractorId) {
        await notifyOwners(`[Portal] ${subject} – from ${senderName}`, emailHtml({ from: senderName, to: toLabel, subject, body: message, link: `${site}/app/messages?m=${convo}`, linkLabel: "Open in the portal" }));
      }
      for (const t of targets) {
        if (!t.email) continue;
        await sendPlainEmail(t.email, `[Nemetz Residence] ${subject}`, emailHtml({ from: senderName, to: toLabel, subject, body: message, link: `${site}/contractor/messages?m=${convo}`, linkLabel: "Reply in the portal" }));
      }
    };
    send().catch((e) => console.error("message email failed", e));

    return NextResponse.json({ success: true, data: created, message: "Message sent" }, { status: 201 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ success: false, message: "Failed to send message" }, { status: 500 });
  }
}
