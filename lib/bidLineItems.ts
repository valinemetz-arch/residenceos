// Structured bid forms: the owner's "Bid Form" line items for a trade (from the
// read-before-bidding spec) and the sub's priced answers on a bid.

export type BidFormItem = { label: string; unit?: string };
export type BidLineItem = { label: string; unit?: string; price: number | null; excluded?: boolean; note?: string };

const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function cleanFormItems(raw: unknown): BidFormItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((r) => ({ label: str((r as BidFormItem)?.label), unit: str((r as BidFormItem)?.unit, 40) || undefined }))
    .filter((r) => r.label)
    .slice(0, 80);
}

export function cleanLineItems(raw: unknown): BidLineItem[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out = raw
    .map((r) => {
      const o = (r || {}) as Record<string, unknown>;
      const n = typeof o.price === "number" ? o.price : o.price === "" || o.price == null ? null : Number(o.price);
      return {
        label: str(o.label),
        unit: str(o.unit, 40) || undefined,
        price: n != null && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null,
        excluded: o.excluded === true,
        note: str(o.note, 1000) || undefined,
      };
    })
    .filter((r) => r.label)
    .slice(0, 80);
  return out.length ? out : null;
}

export const lineTotal = (items: BidLineItem[]) =>
  items.reduce((s, i) => s + (!i.excluded && i.price ? i.price : 0), 0);

// Deterministic completeness check against the owner's bid form (no AI needed).
export function checkLineItems(form: BidFormItem[], items: BidLineItem[] | null) {
  const flags: { level: "red" | "yellow"; text: string }[] = [];
  if (!items) return flags;
  for (const f of form) {
    const it = items.find((i) => i.label === f.label);
    if (!it || (it.price == null && !it.excluded)) flags.push({ level: "red", text: `Not priced: ${f.label}` });
    else if (it.excluded) flags.push({ level: "yellow", text: `Excluded by bidder: ${f.label}${it.note ? ` – ${it.note}` : ""}` });
  }
  return flags;
}
