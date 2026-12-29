import { NextRequest, NextResponse } from "next/server";
import { verifyContractorLicenses } from "@/lib/cslb";

export const maxDuration = 300;

// Daily (vercel.json): re-check every registered contractor's license, workers' comp and bond against CSLB.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ ok: false }, { status: 401 });
  const results = await verifyContractorLicenses();
  return NextResponse.json({ ok: true, checked: results.length, notFound: results.filter((r) => !r.found).length });
}
