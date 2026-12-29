import { prisma } from "@/lib/prisma";

// CSLB license verification from the board's free public "Master List of
// California Licensed Contractors" (Data Portal, refreshed daily, no CAPTCHA).
// The instant License Check page is reCAPTCHA-protected, so we never script it;
// instead we stream the master CSV and pick out the license numbers we need.
const PORTAL = "https://www.cslb.ca.gov/OnlineServices/DataPortal/ContractorList";
const MASTER = "https://www.cslb.ca.gov/OnlineServices/DataPortal/DownLoadFile.ashx?fName=MasterLicenseData&type=C";
export const CSLB_DETAIL_URL = (n: string) => `https://www.cslb.ca.gov/${n}`;
const UA = "Mozilla/5.0 (compatible; NemetzResidenceBidPortal/1.0; +https://1330paseodecaballo.com)";

export interface CslbRecord {
  licenseNumber: string;
  businessName: string;
  address: string;
  phone: string;
  businessType: string;
  issueDate: string;
  expirationDate: string;
  status: string;
  secondaryStatus: string;
  classifications: string;
  workersComp: { coverage: string; company: string; policy: string; effective: string; expires: string; cancelled: string; suspended: string };
  bond: { company: string; number: string; effective: string; cancelled: string; amount: string };
  dataAsOf: string;
}

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const toRecord = (h: string[], v: string[]): CslbRecord => {
  const g = (k: string) => v[h.indexOf(k)] || "";
  const name = g("FullBusinessName") || [g("BusinessName"), g("BUS-NAME-2")].filter(Boolean).join(" ");
  return {
    licenseNumber: g("LicenseNo"),
    businessName: name,
    address: [g("MailingAddress"), [g("City"), g("State")].filter(Boolean).join(", "), g("ZIPCode")].filter(Boolean).join(", ").replace(/, (\d{5})/, " $1"),
    phone: g("BusinessPhone"),
    businessType: g("BusinessType"),
    issueDate: g("IssueDate"),
    expirationDate: g("ExpirationDate"),
    status: g("PrimaryStatus"),
    secondaryStatus: g("SecondaryStatus"),
    classifications: g("Classifications(s)"),
    workersComp: { coverage: g("WorkersCompCoverageType"), company: g("WCInsuranceCompany"), policy: g("WCPolicyNumber"), effective: g("WCEffectiveDate"), expires: g("WCExpirationDate"), cancelled: g("WCCancellationDate"), suspended: g("WCSuspendDate") },
    bond: { company: g("CBSuretyCompany"), number: g("CBNumber"), effective: g("CBEffectiveDate"), cancelled: g("CBCancellationDate"), amount: g("CBAmount") },
    dataAsOf: g("LastUpdate"),
  };
};

/** Stream the CSLB master file and return records for the requested license numbers. */
export async function fetchCslbRecords(numbers: string[]): Promise<Map<string, CslbRecord>> {
  const want = new Set(numbers.map((n) => n.replace(/\D/g, "")).filter(Boolean));
  const found = new Map<string, CslbRecord>();
  if (!want.size) return found;

  // The download handler expects the portal's session cookie.
  const first = await fetch(PORTAL, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
  const cookie = (first.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  const res = await fetch(MASTER, { headers: { "User-Agent": UA, ...(cookie ? { Cookie: cookie } : {}) }, signal: AbortSignal.timeout(240000) });
  if (!res.ok || !res.body || !/csv|octet/i.test(res.headers.get("content-type") || "")) throw new Error(`CSLB download failed (${res.status})`);

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "", header: string[] | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).replace(/\r$/, "");
      buf = buf.slice(nl + 1);
      if (!header) { header = splitCsv(line); continue; }
      const lic = line.slice(0, line.indexOf(",")).replace(/\D/g, "");
      if (!want.has(lic)) continue;
      found.set(lic, toRecord(header, splitCsv(line)));
      if (found.size === want.size) { await reader.cancel().catch(() => {}); return found; }
    }
    if (done) break;
  }
  return found;
}

const parseDate = (s: string) => {
  const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? new Date(`${m[3]}-${m[1]}-${m[2]}T12:00:00Z`) : null;
};

/** Verify one or more contractors' licenses and save the CSLB data to their profiles. */
export async function verifyContractorLicenses(contractorIds?: string[]) {
  const subs = await prisma.contractor.findMany({
    where: { licenseNumber: { not: null }, ...(contractorIds ? { id: { in: contractorIds } } : {}) },
    select: { id: true, licenseNumber: true, address: true, phone: true, profileData: true },
  });
  const records = await fetchCslbRecords(subs.map((s) => s.licenseNumber!));
  const results: { id: string; licenseNumber: string; found: boolean; status?: string }[] = [];
  for (const s of subs) {
    const num = s.licenseNumber!.replace(/\D/g, "");
    const r = records.get(num);
    const prev = (s.profileData as Record<string, unknown> | null) || {};
    if (!r) {
      await prisma.contractor.update({
        where: { id: s.id },
        data: { licenseStatus: "Not found on CSLB list", licenseVerifiedAt: new Date(), profileData: JSON.parse(JSON.stringify({ ...prev, cslb: { licenseNumber: num, notFound: true, checkedAt: new Date().toISOString() } })) },
      });
      results.push({ id: s.id, licenseNumber: num, found: false });
      continue;
    }
    await prisma.contractor.update({
      where: { id: s.id },
      data: {
        licenseStatus: r.status === "CLEAR" ? "Active" : r.status || "Unknown",
        licenseExpiry: parseDate(r.expirationDate) || undefined,
        licenseClassifications: r.classifications || undefined,
        licenseVerifiedAt: new Date(),
        address: s.address || r.address || undefined,
        phone: s.phone || r.phone || undefined,
        profileData: JSON.parse(JSON.stringify({ ...prev, cslb: { ...r, checkedAt: new Date().toISOString(), detailUrl: CSLB_DETAIL_URL(num) } })),
      },
    });
    results.push({ id: s.id, licenseNumber: num, found: true, status: r.status });
  }
  return results;
}
