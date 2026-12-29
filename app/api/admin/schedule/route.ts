import { NextRequest, NextResponse } from "next/server";
import { hasWriteAccess } from "@/lib/apiAuth";
import { buildSchedule } from "@/lib/schedule";

// Owner: build schedule assembled from the bids (see lib/schedule.ts).
export async function GET(req: NextRequest) {
  if (!(await hasWriteAccess(req))) return NextResponse.json({ success: false }, { status: 401 });
  return NextResponse.json({ success: true, data: await buildSchedule() });
}
