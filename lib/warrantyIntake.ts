import { get, put } from "@vercel/blob";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { prisma } from "@/lib/prisma";
import { CLAUDE_MODEL, parseJsonResponse } from "@/lib/ai";

// When a product spec sheet / manual is uploaded, find every product in it
// that carries a manufacturer warranty, then:
//  - link the spec to the matching asset (selection) and its space, or create the asset;
//  - research the manufacturer warranty + product registration (web search);
//  - save a copy of the manufacturer's warranty document in Blob (so it is still
//    there in 8+ years even if the manufacturer's link dies);
//  - create a Warranty record that starts when the product is installed.

const SPEC_NAME = /spec|manual|install|brochure|warranty|use\s*(and|&)\s*care|guide|datasheet|data sheet/i;

export function looksLikeProductSpec(doc: { name: string; type: string; fileType?: string | null; fileName?: string }) {
  const isPdf = (doc.fileType || "").includes("pdf") || /\.pdf$/i.test(doc.fileName || "");
  if (!isPdf || doc.type === "plan" || doc.type === "permit") return false;
  return doc.type === "spec_sheet" || SPEC_NAME.test(doc.name) || SPEC_NAME.test(doc.fileName || "");
}

async function readPdfText(url: string, maxPages = 12): Promise<string> {
  const isPrivate = new URL(url).hostname.endsWith(".private.blob.vercel-storage.com");
  let buf: ArrayBuffer;
  if (isPrivate) {
    const r = await get(url, { access: "private" });
    if (!r || r.statusCode !== 200) throw new Error("Could not read file");
    buf = await new Response(r.stream).arrayBuffer();
  } else {
    buf = await (await fetch(url)).arrayBuffer();
  }
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  let text = "";
  for (let i = 1; i <= Math.min(pdf.numPages, maxPages); i++) {
    const page = await pdf.getPage(i);
    const c = await page.getTextContent();
    text += c.items.map((it) => ("str" in it ? it.str : "")).join(" ") + "\n";
  }
  return text.replace(/\s+/g, " ").slice(0, 30000);
}

// Raw Messages API call so we can use the server-side web search tool.
async function claude(prompt: string, webSearch: boolean): Promise<string> {
  const key = process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_TOKEN || process.env.ANTHROPIC_API;
  if (!key) throw new Error("ANTHROPIC_API_KEY not configured");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: CLAUDE_MODEL,
      max_tokens: 2000,
      ...(webSearch ? { tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 6 }] } : {}),
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Claude ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { content: { type: string; text?: string }[] };
  const texts = data.content.filter((b) => b.type === "text").map((b) => b.text || "");
  return texts[texts.length - 1] || "{}";
}

interface Product {
  productName: string;
  manufacturer: string;
  model?: string;
  category?: string;
  hasManufacturerWarranty: boolean;
  warrantyInDocument?: string;
}

interface WarrantyResearch {
  months?: number;
  coverageScope?: string;
  description?: string;
  extendedCoverage?: string;
  phone?: string;
  email?: string;
  website?: string;
  claimProcess?: string;
  registrationUrl?: string;
  registrationRequired?: boolean;
  registrationDeadline?: string;
  warrantyPdfUrl?: string;
  sources?: string[];
}

async function saveWarrantyPdf(url: string, label: string): Promise<{ blobUrl: string; size: number } | null> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh) Chrome/124" }, redirect: "follow", signal: AbortSignal.timeout(20000) });
    if (!r.ok) return null;
    const type = (r.headers.get("content-type") || "").split(";")[0];
    if (!type.includes("pdf")) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 1000 || buf.length > 25 * 1024 * 1024) return null;
    const safe = label.replace(/[^A-Za-z0-9]+/g, "-").slice(0, 60);
    const blob = await put(`uploads/document/warranty/${safe}.pdf`, buf, { access: "private", addRandomSuffix: true, contentType: "application/pdf" });
    return { blobUrl: blob.url, size: buf.length };
  } catch {
    return null;
  }
}

export async function processSpecForWarranties(documentId: string) {
  const doc = await prisma.document.findUnique({ where: { id: documentId } });
  if (!doc) throw new Error("Document not found");
  const text = await readPdfText(doc.fileUrl);

  const identify = await claude(
    `This is text from a construction product document titled "${doc.name}" (spec sheet / install guide / manual).
List the distinct physical products it covers that a homeowner would own (appliances, fixtures, equipment, windows, doors, roofing, etc).
Return ONLY JSON: {"products":[{"productName","manufacturer","model","category","hasManufacturerWarranty" (true if this kind of product normally comes with a manufacturer warranty),"warrantyInDocument" (warranty terms quoted/summarized from THIS text, or omit)}]}
Use the most specific model number shown. Max 5 products.

Text:
${text}`,
    false
  );
  const products = (parseJsonResponse<{ products: Product[] }>(identify).products || []).filter((p) => p.hasManufacturerWarranty && p.manufacturer);

  const results = [];
  for (const prod of products) {
    // Link to an existing selection (asset) by model number, else create one.
    const model = (prod.model || "").trim();
    let asset = model
      ? await prisma.asset.findFirst({ where: { OR: [{ model: { equals: model, mode: "insensitive" } }, { sku: { equals: model, mode: "insensitive" } }, { name: { contains: model, mode: "insensitive" } }] } })
      : null;
    // Assets must belong to a room; only create one if the spec is filed under a space.
    if (!asset && doc.spaceId)
      asset = await prisma.asset.create({
        data: { name: `${prod.manufacturer} ${prod.productName}${model ? ` - ${model}` : ""}`, manufacturer: prod.manufacturer, model: model || null, status: "pending", spaceId: doc.spaceId, tradeId: doc.tradeId ?? undefined },
      });
    if (asset && !doc.assetId) await prisma.document.update({ where: { id: doc.id }, data: { assetId: asset.id, spaceId: doc.spaceId || asset.spaceId } });
    const productName = asset?.name || `${prod.manufacturer} ${prod.productName}${model ? ` - ${model}` : ""}`;

    const existing = await prisma.warranty.findFirst({
      where: asset ? { assetId: asset.id, sourceDocumentId: { not: null } } : { sourceDocumentId: doc.id, modelNumber: model || null },
    });
    if (existing) {
      results.push({ asset: productName, warrantyId: existing.id, skipped: true });
      continue;
    }

    let research: WarrantyResearch = {};
    try {
      research = parseJsonResponse<WarrantyResearch>(
        await claude(
          `Find the official manufacturer warranty for: ${prod.manufacturer} ${prod.productName}${model ? `, model ${model}` : ""} (sold in the USA).
${prod.warrantyInDocument ? `The product document says: ${prod.warrantyInDocument}\n` : ""}Search the manufacturer's own website. Return ONLY JSON with:
months (standard full warranty length in months), coverageScope (e.g. "Full parts & labor", "Limited"), description (what's covered, 1-2 sentences),
extendedCoverage (longer component coverage, e.g. "5 yr sealed system parts", or omit), phone, email, website (manufacturer support page),
claimProcess (how to file a claim, 1 sentence), registrationUrl (official product registration page), registrationRequired (true if registration is needed
to get full/extended coverage), registrationDeadline (e.g. "within 60 days of purchase", or omit), warrantyPdfUrl (DIRECT link to the warranty PDF on the
manufacturer's site if one exists, else omit), sources (URLs used). Never invent URLs - only include ones you actually found.`,
          true
        )
      );
    } catch (e) {
      console.error("Warranty research failed:", e);
    }

    const saved = research.warrantyPdfUrl ? await saveWarrantyPdf(research.warrantyPdfUrl, `${prod.manufacturer}-${model || prod.productName}-warranty`) : null;
    const months = research.months || asset?.warrantyMonths || null;
    const start = asset?.installDate || asset?.purchaseDate || null;
    const end = start && months ? new Date(new Date(start).setMonth(new Date(start).getMonth() + months)) : null;

    const warranty = await prisma.warranty.create({
      data: {
        title: `${productName}${months ? ` – ${months % 12 === 0 ? months / 12 + " yr" : months + " mo"} warranty` : " – warranty"}`,
        description: [research.description, research.extendedCoverage].filter(Boolean).join(" ") || prod.warrantyInDocument || null,
        coverageScope: research.coverageScope || null,
        months,
        startDate: start,
        endDate: end,
        assetId: asset?.id ?? null,
        spaceId: asset?.spaceId ?? doc.spaceId ?? null,
        provider: prod.manufacturer,
        phone: research.phone || null,
        email: research.email || null,
        website: research.website || null,
        claimProcess: research.claimProcess || null,
        modelNumber: model || null,
        registrationUrl: research.registrationUrl || null,
        registrationRequired: research.registrationRequired ?? null,
        registrationDeadline: research.registrationDeadline || null,
        warrantyDocUrl: research.warrantyPdfUrl || null,
        sourceDocumentId: doc.id,
        status: start ? "active" : "pending_install",
        notes: start ? null : "Warranty clock starts at install/purchase. Add the install date and serial number on the asset when installed, then register the product.",
        intakeData: JSON.parse(JSON.stringify({ product: prod, research, fromDocument: doc.name })),
      },
    });
    if (saved)
      await prisma.document.create({
        data: { name: `Warranty – ${productName}`, type: "warranty", fileUrl: saved.blobUrl, fileName: `${model || "warranty"}.pdf`, fileSize: saved.size, fileType: "application/pdf",
          description: `Manufacturer warranty saved ${new Date().toLocaleDateString("en-US")} from ${research.warrantyPdfUrl}`, warrantyId: warranty.id, assetId: asset?.id ?? null, spaceId: asset?.spaceId ?? doc.spaceId ?? null },
      });
    if (asset && months && !asset.warrantyMonths) await prisma.asset.update({ where: { id: asset.id }, data: { warrantyMonths: months, manualUrl: asset.manualUrl || doc.fileUrl } });
    else if (asset && !asset.manualUrl) await prisma.asset.update({ where: { id: asset.id }, data: { manualUrl: doc.fileUrl } });
    results.push({ asset: productName, warrantyId: warranty.id, months, registrationUrl: research.registrationUrl || null, manualSaved: !!saved });
  }
  await prisma.document.update({ where: { id: doc.id }, data: { warrantyCheckedAt: new Date() } });
  return { document: doc.name, products: products.length, results };
}

// When an asset gets its install/purchase date, start the clock on its warranties.
export async function startWarrantyClock(assetId: string) {
  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  const start = asset?.installDate || asset?.purchaseDate;
  if (!asset || !start) return;
  const ws = await prisma.warranty.findMany({ where: { assetId, startDate: null } });
  for (const w of ws) {
    const end = w.months ? new Date(new Date(start).setMonth(new Date(start).getMonth() + w.months)) : null;
    await prisma.warranty.update({ where: { id: w.id }, data: { startDate: start, endDate: end, status: "active", serialNumber: w.serialNumber || asset.barcode || null } });
    if (end && !asset.warrantyExpires) await prisma.asset.update({ where: { id: assetId }, data: { warrantyExpires: end } });
  }
}
