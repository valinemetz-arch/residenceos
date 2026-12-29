import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jwtVerify } from "jose";
import { sendMessageNotification, notifyOwners } from "@/lib/email";
import { hasWriteAccess } from "@/lib/apiAuth";
import { CONTRACTOR_JWT_SECRET } from "@/lib/secrets";

const JWT_SECRET = CONTRACTOR_JWT_SECRET;

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get("projectId");
    const contractorId = searchParams.get("contractorId");

    if (!projectId) {
      return NextResponse.json(
        { success: false, message: "projectId is required" },
        { status: 400 }
      );
    }

    // A contractor's thread is private: their own messages plus the
    // owner/GC's replies (contractorId null), excluding other trades'
    // conversations. Omitting contractorId (the homeowner view) returns
    // every thread on the project, read-only.
    const messages = await prisma.message.findMany({
      where: contractorId
        ? { projectId, OR: [{ contractorId: null }, { contractorId }] }
        : { projectId },
      include: { contractor: { select: { companyName: true, email: true } } },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({
      success: true,
      data: messages,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch messages" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    // Get token from cookie to identify sender
    const token = req.cookies.get("token")?.value;
    const body = await req.json();
    const { projectId, message } = body;
    const recipientId: string | null = typeof body.contractorId === "string" ? body.contractorId : null;

    if (!projectId || !message) {
      return NextResponse.json(
        { success: false, message: "projectId and message are required" },
        { status: 400 }
      );
    }

    let senderType = "owner";
    let contractorId = null;
    let senderName = "Project Owner";

    // If token exists, this is a contractor message
    if (token) {
      try {
        const verified = await jwtVerify(token, JWT_SECRET);
        const contractorIdFromToken = verified.payload.sub;

        if (contractorIdFromToken) {
          const contractor = await prisma.contractor.findUnique({
            where: { id: contractorIdFromToken as string },
          });

          if (contractor) {
            senderType = "contractor";
            contractorId = contractor.id;
            senderName = contractor.companyName;
          }
        }
      } catch (e) {
        // Token verification failed, treat as owner
      }
    }

    if (senderType === "owner") {
      // Only the signed-in owner/admin may post as the owner.
      if (!(await hasWriteAccess(req))) {
        return NextResponse.json({ success: false, message: "Please sign in" }, { status: 401 });
      }
      contractorId = recipientId; // reply goes to this contractor's private thread
      senderName = "Vali Nemetz (Owner)";
    }

    const newMessage = await prisma.message.create({
      data: {
        projectId,
        contractorId,
        senderType,
        senderName,
        message,
      },
      include: { contractor: { select: { companyName: true, email: true } } },
    });

    // Send email notification to recipient
    (async () => {
      try {
        const project = await prisma.project.findUnique({
          where: { id: projectId },
        });

        if (senderType === "contractor" && project) {
          const site = process.env.SITE_URL || req.nextUrl.origin;
          const safe = String(message).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string)).replace(/\n/g, "<br>");
          await notifyOwners(
            `Portal message from ${senderName}`,
            `<h2>New message in the contractor portal</h2><p><strong>${senderName}</strong> wrote:</p><blockquote style="background:#f4f1ea;padding:10px 14px;border-left:4px solid #2D5016;">${safe}</blockquote><p><a href="${site}/app/messages?c=${contractorId}" style="background:#2D5016;color:#fff;padding:10px 18px;text-decoration:none;border-radius:6px;display:inline-block;">Reply in the portal</a></p>`
          );
        } else if (senderType === "owner" && newMessage.contractor?.email) {
          // Send email to contractor
          await sendMessageNotification(
            newMessage.contractor.email,
            senderName || "Project Owner",
            project?.name || "Your Project",
            message,
            projectId
          );
        }
      } catch (error) {
        console.error("Error sending notification email:", error);
      }
    })();

    return NextResponse.json(
      {
        success: true,
        data: newMessage,
        message: "Message sent successfully",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { success: false, message: "Failed to send message" },
      { status: 500 }
    );
  }
}
