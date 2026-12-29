import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasWriteAccess } from "@/lib/apiAuth";

// Owner: reference images shown to one trade on the contractor portal
// (cabinet elevations, tile layouts, stone samples, planting, etc.).
export async function POST(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  if (!b.tradeId || !b.url) return NextResponse.json({ success: false, message: "tradeId and url required" }, { status: 400 });
  const photo = await prisma.photo.create({ data: { url: String(b.url), caption: b.caption ? String(b.caption).slice(0, 300) : null, tradeRefId: String(b.tradeId) } });
  return NextResponse.json({ success: true, data: photo });
}

export async function PATCH(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  if (!b.id) return NextResponse.json({ success: false }, { status: 400 });
  await prisma.photo.update({ where: { id: String(b.id) }, data: { caption: typeof b.caption === "string" ? b.caption.slice(0, 300) : undefined } });
  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  if (!b.id) return NextResponse.json({ success: false }, { status: 400 });
  // Only removes the trade reference itself, never a normal project photo.
  await prisma.photo.deleteMany({ where: { id: String(b.id), tradeRefId: { not: null } } });
  return NextResponse.json({ success: true });
}
