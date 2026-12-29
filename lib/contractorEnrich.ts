import { put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { CLAUDE_MODEL, getAnthropicClient, parseJsonResponse } from "@/lib/ai";

// Auto-builds a subcontractor's company profile from their website and the
// contractor's license number: logo, address, phone, services, a short
// description, and a link to verify the license on the CSLB site.
// Called in the background after signup and on demand from the profile page.
// Never overwrites a field the contractor already filled in themselves.

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";

export interface LicenseInfo {
  licenseNumber?: string;
  businessName?: string;
  status?: string;
  classifications?: string[];
  issueDate?: string;
  expirationDate?: string;
  address?: string;
  phone?: string;
  entityType?: string;
  workersComp?: string;
  bond?: string;
  source?: string;
}

export interface WebsiteInfo {
  companyName?: string;
  description?: string;
  phone?: string;
  email?: string;
  address?: string;
  licenseNumber?: string;
  services?: string[];
  serviceArea?: string;
  yearsInBusiness?: string;
  social?: Record<string, string>;
  logoUrl?: string;
}

function normalizeUrl(url: string): string {
  const u = url.trim();
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}

async function fetchText(url: string, timeoutMs = 12000): Promise<{ html: string; finalUrl: string } | null> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return { html: await res.text(), finalUrl: res.url || url };
  } catch {
    return null;
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function absolute(src: string, base: string): string | null {
  try {
    return new URL(src, base).toString();
  } catch {
    return null;
  }
}

// Collect likely logo images so the model picks from real URLs, not guesses.
function logoCandidates(html: string, base: string): string[] {
  const out = new Set<string>();
  const add = (s?: string | null) => {
    if (!s || s.startsWith("data:")) return;
    const a = absolute(s, base);
    if (a) out.add(a);
  };
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    if (/logo/i.test(tag)) add(tag.match(/\s(?:src|data-src)=["']([^"']+)["']/i)?.[1]);
  }
  for (const m of html.matchAll(/<meta\b[^>]*(?:og:image|twitter:image)[^>]*>/gi)) add(m[0].match(/content=["']([^"']+)["']/i)?.[1]);
  for (const m of html.matchAll(/<link\b[^>]*rel=["'][^"']*(?:apple-touch-icon|icon)[^"']*["'][^>]*>/gi)) add(m[0].match(/href=["']([^"']+)["']/i)?.[1]);
  return [...out].slice(0, 15);
}

function contactPageLinks(html: string, base: string): string[] {
  const links = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = stripHtml(m[2]).toLowerCase();
    const href = m[1].toLowerCase();
    if (/(about|contact|license|our[- ]story|company)/.test(label + " " + href)) {
      const a = absolute(m[1], base);
      if (a && new URL(a).host === new URL(base).host) links.add(a);
    }
  }
  return [...links].slice(0, 2);
}

export async function scrapeWebsite(website: string): Promise<WebsiteInfo | null> {
  const home = await fetchText(normalizeUrl(website));
  if (!home) return null;
  const base = home.finalUrl;
  const extraPages = await Promise.all(contactPageLinks(home.html, base).map((u) => fetchText(u, 8000)));
  const pagesText = [stripHtml(home.html).slice(0, 9000), ...extraPages.filter(Boolean).map((p) => stripHtml(p!.html).slice(0, 5000))].join("\n\n---\n\n");
  const candidates = logoCandidates(home.html, base);

  // Basic details straight from the page, used if the AI extraction is unavailable.
  const basic = (): WebsiteInfo => {
    const meta = (n: string) => home.html.match(new RegExp(`<meta[^>]+(?:name|property)=["']${n}["'][^>]*content=["']([^"']+)["']`, "i"))?.[1];
    const tel = home.html.match(/href=["']tel:([^"']+)["']/i)?.[1];
    const mail = home.html.match(/href=["']mailto:([^"'?]+)/i)?.[1];
    const lic = pagesText.match(/(?:lic(?:ense)?|cslb)[^0-9]{0,15}(\d{6,8})/i)?.[1];
    return {
      companyName: meta("og:site_name") || home.html.match(/<title[^>]*>([^<|–-]+)/i)?.[1]?.trim(),
      description: meta("description") || meta("og:description"),
      phone: tel ? decodeURIComponent(tel) : undefined,
      email: mail,
      licenseNumber: lic,
      logoUrl: candidates[0],
    };
  };
  let msg;
  try {
    const client = getAnthropicClient();
    msg = await client.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 1200,
    messages: [
      {
        role: "user",
        content: `This is text from a construction contractor's website (${base}). Extract their company profile.
Return ONLY JSON with these keys (omit any you can't find; never invent values):
companyName, description (2 sentences, plain, what they do and for whom), phone, email, address (full street address),
licenseNumber (California CSLB license number, digits only), services (array of short strings), serviceArea,
yearsInBusiness, social (object of platform -> URL), logoUrl (pick the best company logo from the candidate list below, or omit).

Logo candidates:
${candidates.join("\n") || "(none)"}

Website text:
${pagesText}`,
      },
    ],
  });
  } catch (e) {
    console.error("website AI extraction unavailable, using basic details", e instanceof Error ? e.message : e);
    return basic();
  }
  const text = msg.content[0]?.type === "text" ? msg.content[0].text : "{}";
  try {
    const info = parseJsonResponse<WebsiteInfo>(text);
    if (info.logoUrl && !candidates.includes(info.logoUrl)) info.logoUrl = candidates[0];
    if (!info.logoUrl && candidates.length) info.logoUrl = candidates[0];
    if (info.licenseNumber) info.licenseNumber = String(info.licenseNumber).replace(/\D/g, "") || undefined;
    return info;
  } catch {
    return basic();
  }
}

// The CSLB license lookup is protected by reCAPTCHA, so it can't be checked
// automatically. We record the number and link the owner to the official
// lookup page; licenseStatus stays empty until someone verifies it there.
export const CSLB_LOOKUP_URL = "https://www.cslb.ca.gov/OnlineServices/CheckLicenseII/CheckLicense.aspx";

export function lookupCslb(licenseNumber: string): LicenseInfo | null {
  const num = licenseNumber.replace(/\D/g, "");
  return num ? { licenseNumber: num, source: CSLB_LOOKUP_URL } : null;
}

async function storeLogo(contractorId: string, logoUrl: string): Promise<string | null> {
  try {
    const res = await fetch(logoUrl, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") || "").split(";")[0];
    if (!/^image\/(png|jpe?g|webp|svg\+xml|gif|x-icon|vnd\.microsoft\.icon)$/.test(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 200 || buf.length > 3 * 1024 * 1024) return null;
    const ext = type.includes("svg") ? "svg" : type.includes("png") ? "png" : type.includes("webp") ? "webp" : type.includes("icon") ? "ico" : "jpg";
    const blob = await put(`uploads/contractor/${contractorId}/logo.${ext}`, buf, { access: "private", addRandomSuffix: true, contentType: type });
    return blob.url;
  } catch {
    return null;
  }
}

export async function enrichContractor(contractorId: string) {
  const c = await prisma.contractor.findUnique({ where: { id: contractorId } });
  if (!c) throw new Error("Contractor not found");

  const site = c.website ? await scrapeWebsite(c.website).catch(() => null) : null;
  const licenseNumber = c.licenseNumber || site?.licenseNumber || null;
  const license = licenseNumber ? lookupCslb(licenseNumber) : null;
  const logo = !c.logo && site?.logoUrl ? await storeLogo(contractorId, site.logoUrl) : null;

  const expiry = license?.expirationDate && !isNaN(Date.parse(license.expirationDate)) ? new Date(license.expirationDate) : null;
  const prev = (c.profileData as Record<string, unknown> | null) || {};

  const updated = await prisma.contractor.update({
    where: { id: contractorId },
    data: {
      // Only fill blanks - never overwrite what the sub typed in.
      phone: c.phone || site?.phone || license?.phone || undefined,
      address: c.address || site?.address || license?.address || undefined,
      logo: c.logo || logo || undefined,
      licenseNumber: licenseNumber || undefined,
      licenseExpiry: c.licenseExpiry || expiry || undefined,
      description: c.description || site?.description || undefined,
      licenseStatus: license?.status || c.licenseStatus || undefined,
      licenseClassifications: license?.classifications?.join("; ") || c.licenseClassifications || undefined,
      licenseVerifiedAt: license?.status ? new Date() : c.licenseVerifiedAt || undefined,
      enrichedAt: new Date(),
      profileData: JSON.parse(JSON.stringify({ ...prev, website: site || prev.website || null, license: license || prev.license || null })),
    },
  });
  return { contractor: updated, site, license, logoStored: !!logo };
}
