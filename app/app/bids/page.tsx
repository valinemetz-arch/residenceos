"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Award, ShieldCheck, ShieldAlert, Globe, FileSignature } from "lucide-react";
import { authFetch } from "@/lib/authFetch";
import { toast } from "@/lib/toast";
import { getAccessibleBlobUrl } from "@/lib/blob-url";
import BidReviewPanel, { type BidReviewData } from "@/components/BidReviewPanel";

interface Bid {
  id: string;
  amount: number;
  notes: string | null;
  includesInstallation: boolean | null;
  installEstimate: string | null;
  lineItems?: { label: string; unit?: string; price: number | null; excluded?: boolean; note?: string }[] | null;
  status: string;
  submittedAt: string | null;
  trade: { id: string; name: string; sequence?: number | null; drawStage?: number | null } | null;
  contractor: {
    id: string; companyName: string; contactName: string | null; email: string; phone: string | null; website: string | null;
    logo: string | null; licenseNumber: string | null; insuranceDocument: string | null; licenseDocument: string | null; licenseStatus: string | null; licenseExpiry: string | null; insuranceExpiry: string | null;
  };
  contract: { id: string; status: string; sentAt: string; signedAt: string | null } | null;
  documents?: { id: string; name: string; fileUrl: string; fileName: string }[];
  reviews?: BidReviewData[];
}

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const STATUS: Record<string, string> = { pending: "Pending review", approved: "Awarded", rejected: "Not awarded", withdrawn: "Withdrawn" };

export default function BidsPage() {
  const [bids, setBids] = useState<Bid[]>([]);
  const [loading, setLoading] = useState(true);
  const [awarding, setAwarding] = useState<string | null>(null);
  const [forms, setForms] = useState<Record<string, { label: string; unit?: string }[]>>({});
  useEffect(() => {
    authFetch("/api/bid-forms").then((r) => (r.ok ? r.json() : { data: [] })).then((d) => {
      const m: Record<string, { label: string; unit?: string }[]> = {};
      for (const f of d.data || []) m[f.tradeId] = f.items;
      setForms(m);
    }).catch(() => {});
  }, []);

  const load = async () => {
    try {
      const res = await authFetch("/api/bids");
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to load bids");
      setBids(data.data);
    } catch (e) {
      toast.error("Error", e instanceof Error ? e.message : "Failed to load bids");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const byTrade = useMemo(() => {
    const g: Record<string, Bid[]> = {};
    for (const b of bids) (g[b.trade?.name || "No trade selected"] ||= []).push(b);
    for (const k of Object.keys(g)) g[k].sort((a, b) => a.amount - b.amount);
    const seq = (k: string) => g[k][0]?.trade?.sequence ?? 999;
    return Object.entries(g).sort(([a], [b]) => seq(a) - seq(b) || a.localeCompare(b));
  }, [bids]);

  const award = async (b: Bid) => {
    const ok = window.confirm(
      `Award ${b.trade?.name || "this work"} to ${b.contractor.companyName} for ${money(b.amount)}?\n\n` +
        "This will:\n• send them the subcontract (with this trade's scope) through DocuSign — they sign first, then you\n" +
        "• mark the other bids for this trade as not awarded\n• lock the budget line at this amount as a secured price"
    );
    if (!ok) return;
    try {
      setAwarding(b.id);
      const res = await authFetch(`/api/bids/${b.id}/award`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Award failed");
      toast.success("Awarded", `${data.message} Budget line: ${data.data.budgetLine}.`);
      load();
    } catch (e) {
      toast.error("Error", e instanceof Error ? e.message : "Award failed");
    } finally {
      setAwarding(null);
    }
  };

  if (loading) return <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div>
      <div style={{ marginBottom: 24 }}>
        <h1>Bids</h1>
        <p className="card-meta" style={{ marginTop: 8 }}>
          Bids by trade, lowest first. Every bid is checked automatically against the trade's bid spec, addenda, budget and the other bids – red flags and a draft clarification email appear under each bid. Awarding a bid sends the subcontract for signature and locks the price in the budget.
        </p>
      </div>
      {byTrade.length === 0 && <p className="card-meta">No bids yet. You&apos;ll get an email each time a sub submits one.</p>}
      {byTrade.map(([trade, list]) => {
        const awarded = list.find((b) => b.status === "approved");
        return (
          <div className="card" key={trade} style={{ marginBottom: 20 }}>
            <h2 style={{ marginBottom: 12, display: "flex", gap: 8, alignItems: "center" }}>
              {trade} <span className="card-meta" style={{ fontWeight: 400 }}>({list.length} bid{list.length === 1 ? "" : "s"})</span>
              {awarded && <span className="tag tag-neutral">Secured {money(awarded.amount)}</span>}
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {list.map((b) => (
                <div key={b.id} style={{ display: "flex", gap: 14, alignItems: "flex-start", padding: 12, border: "1px solid var(--color-neutral-200)", borderRadius: 8, opacity: b.status === "rejected" ? 0.6 : 1 }}>
                  {b.contractor.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={getAccessibleBlobUrl(b.contractor.logo)} alt="" style={{ width: 48, height: 48, objectFit: "contain", borderRadius: 6, background: "#fff" }} />
                  ) : (
                    <div style={{ width: 48, height: 48, borderRadius: 6, background: "var(--color-neutral-100)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600 }}>{b.contractor.companyName.slice(0, 1)}</div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                      <strong>{b.contractor.companyName}</strong>
                      <strong style={{ fontSize: 18 }}>{money(b.amount)}</strong>
                    </div>
                    <div className="card-meta" style={{ fontSize: 13, display: "flex", gap: 12, flexWrap: "wrap", marginTop: 2 }}>
                      <span>{STATUS[b.status] || b.status}</span>
                      {b.contractor.contactName && <span>{b.contractor.contactName}</span>}
                      <span>{b.contractor.email}</span>
                      {b.contractor.phone && <span>{b.contractor.phone}</span>}
                      {b.contractor.website && <a href={/^https?:/.test(b.contractor.website) ? b.contractor.website : `https://${b.contractor.website}`} target="_blank" rel="noreferrer" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}><Globe size={12} /> website</a>}
                    </div>
                    <div style={{ fontSize: 13, marginTop: 6, display: "flex", gap: 6, alignItems: "center" }}>
                      {/active/i.test(b.contractor.licenseStatus || "") ? <ShieldCheck size={14} color="#3a7d44" /> : <ShieldAlert size={14} color="#b8742a" />}
                      {b.contractor.licenseNumber ? `CSLB #${b.contractor.licenseNumber}${b.contractor.licenseStatus ? ` – ${b.contractor.licenseStatus}` : " – verify on CSLB"}` : "No license # on file"}
                      {b.contractor.insuranceExpiry ? ` · Insurance exp. ${new Date(b.contractor.insuranceExpiry).toLocaleDateString()}` : ""}
                      {b.contractor.insuranceDocument ? (
                        <a href={getAccessibleBlobUrl(b.contractor.insuranceDocument)} target="_blank" rel="noreferrer">· View insurance certificate</a>
                      ) : " · No insurance on file"}
                      {b.contractor.licenseDocument && <a href={getAccessibleBlobUrl(b.contractor.licenseDocument)} target="_blank" rel="noreferrer">· View license</a>}
                    </div>
                    {(b.notes || b.installEstimate || b.includesInstallation === false) && (
                      <p style={{ fontSize: 13, margin: "6px 0 0" }}>
                        {b.includesInstallation === false && <em>Materials only. </em>}
                        {b.installEstimate && <span>Duration: {b.installEstimate}. </span>}
                        {b.notes}
                      </p>
                    )}
                    {b.documents && b.documents.length > 0 && (
                      <p style={{ fontSize: 13, margin: "6px 0 0", display: "flex", gap: 10, flexWrap: "wrap" }}>
                        {b.documents.map((d) => (
                          <a key={d.id} href={getAccessibleBlobUrl(d.fileUrl)} target="_blank" rel="noreferrer">View bid document: {d.name}</a>
                        ))}
                      </p>
                    )}
                    {(() => {
                      const form = b.trade ? forms[b.trade.id] : undefined;
                      const li = b.lineItems || [];
                      if (!form && !li.length) return null;
                      if (!li.length) return <p style={{ fontSize: 13, margin: "6px 0 0", color: "#b8742a" }}>Bid form not used – the uploaded bid is checked against the {form!.length} bid-form lines in the review below.</p>;
                      const rows = (form || li).map((f) => ({ f, it: li.find((x) => x.label === f.label) }));
                      const red = rows.filter((r) => !r.it || (r.it.price == null && !r.it.excluded)).length;
                      const yel = rows.filter((r) => r.it?.excluded).length;
                      return (
                        <details style={{ marginTop: 8 }}>
                          <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 600 }}>
                            Bid form: {rows.length} lines · {red ? <span style={{ color: "#a03a2c" }}>{red} not priced</span> : "all priced"}{yel ? <span style={{ color: "#b8742a" }}> · {yel} excluded</span> : ""}
                          </summary>
                          <table style={{ width: "100%", fontSize: 12.5, borderCollapse: "collapse", marginTop: 6 }}>
                            <tbody>
                              {rows.map(({ f, it }, i) => {
                                const bad = !it || (it.price == null && !it.excluded);
                                return (
                                  <tr key={i} style={{ borderTop: "1px solid var(--color-divider)", background: bad ? "#fbebeb" : it?.excluded ? "#f9eeda" : undefined }}>
                                    <td style={{ padding: "4px 6px" }}>{f.label}</td>
                                    <td style={{ padding: "4px 6px", width: 70 }} className="card-meta">{f.unit || it?.unit || "LS"}</td>
                                    <td style={{ padding: "4px 6px", width: 120, textAlign: "right", fontWeight: 600 }}>{bad ? "NOT PRICED" : it!.excluded ? "Excluded" : money(it!.price || 0)}</td>
                                    <td style={{ padding: "4px 6px" }} className="card-meta">{it?.note || ""}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </details>
                      );
                    })()}
                    <BidReviewPanel bidId={b.id} contractorEmail={b.contractor.email} initial={b.reviews?.[0] ?? null} />
                    {b.contract && (
                      <p style={{ fontSize: 13, margin: "6px 0 0", display: "flex", gap: 6, alignItems: "center" }}>
                        <FileSignature size={14} /> Subcontract {b.contract.status === "completed" ? "fully signed" : b.contract.status === "signed" ? "signed by sub" : "sent for signature"} {new Date(b.contract.sentAt).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                  {b.status === "pending" && !awarded && (
                    <button className="btn btn-primary" onClick={() => award(b)} disabled={!!awarding}>
                      {awarding === b.id ? <Loader2 size={16} className="animate-spin" /> : <Award size={16} />} Award
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
