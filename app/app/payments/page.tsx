"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, CheckCircle2, AlertTriangle, XCircle, Landmark, FileCheck2 } from "lucide-react";
import { authFetch } from "@/lib/authFetch";
import { toast } from "@/lib/toast";
import { getAccessibleBlobUrl } from "@/lib/blob-url";

type Flag = { level: "red" | "yellow" | "green"; code: string; text: string };
type Waiver = { id: string; type: string; amount: number; status: string; fileUrl: string | null; fileName: string | null; note: string | null };
type PayApp = {
  id: string; number: number; status: string; isRetention: boolean; isFinal: boolean; invoiceNumber: string | null; invoiceUrl: string | null; invoiceName: string | null;
  description: string | null; claimedPercent: number | null; verifiedPercent: number | null; verifyNote: string | null; workValue: number; retentionPct: number;
  retentionAmount: number; netAmount: number; scheduledPayDate: string | null; paidAt: string | null; paidAmount: number | null; paymentRef: string | null; createdAt: string;
  contractor: { companyName: string; email: string }; trade: { id: string; name: string; sequence: number | null; drawStage: number | null } | null;
  draw: { id: string; number: number; name: string; status: string } | null; waivers: Waiver[];
  check: { flags: Flag[]; summary: Record<string, number> };
};
type Draw = { id: string; number: number; name: string; percent: number; amount: number | null; criteria: string | null; status: string; fundedAmount: number | null; trades: string[]; payApps: { id: string; netAmount: number; status: string; contractor: { companyName: string }; trade: { name: string } | null }[] };

const money = (n: number | null | undefined) => (n ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
const WAIVER_SHORT: Record<string, string> = { conditional_progress: "Conditional progress (§8132)", unconditional_progress: "Unconditional progress (§8134)", conditional_final: "Conditional final (§8136)", unconditional_final: "Unconditional final (§8138)" };
const STATUS: Record<string, string> = { submitted: "Submitted – verify work", verified: "Work verified", approved: "Approved – ready to pay", paid: "Paid – awaiting unconditional release", closed: "Closed", rejected: "Rejected" };
const DRAW_STATUS = ["upcoming", "open", "requested", "inspected", "funded"];
const Icon = ({ l }: { l: Flag["level"] }) => l === "red" ? <XCircle size={14} color="#a03a2c" /> : l === "yellow" ? <AlertTriangle size={14} color="#b8742a" /> : <CheckCircle2 size={14} color="#3a7d44" />;

export default function PaymentsPage() {
  const [apps, setApps] = useState<PayApp[]>([]);
  const [draws, setDraws] = useState<Draw[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    try {
      const [a, d] = await Promise.all([authFetch("/api/pay-apps").then((r) => r.json()), authFetch("/api/draws").then((r) => r.json())]);
      setApps(a.data || []);
      setDraws(d.data || []);
    } catch { toast.error("Error", "Could not load payments"); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const act = async (id: string, body: Record<string, unknown>) => {
    setBusy(id);
    try {
      const r = await authFetch(`/api/pay-apps/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Action failed");
      await load();
    } catch (e) { toast.error("Not done", e instanceof Error ? e.message : "Action failed"); } finally { setBusy(null); }
  };
  const updateDraw = async (id: string, body: Record<string, unknown>) => {
    const r = await authFetch("/api/draws", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) });
    if (!r.ok) toast.error("Error", "Draw not updated"); else load();
  };

  const queue = useMemo(() => apps.filter((a) => !["closed", "rejected"].includes(a.status)), [apps]);
  const done = useMemo(() => apps.filter((a) => ["closed", "rejected"].includes(a.status)), [apps]);

  if (loading) return <div style={{ display: "flex", justifyContent: "center", padding: 60 }}><Loader2 className="animate-spin" /></div>;

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: "24px 16px" }}>
      <h1 style={{ fontSize: 30, marginBottom: 6 }}>Payments &amp; Loan Draws</h1>
      <p className="card-meta" style={{ marginBottom: 22 }}>
        Every sub payment is checked like a construction lender and controller would: awarded contract and signed subcontract, billing vs. contract (+ approved change orders),
        work verified on site, 10% retention, the California statutory lien releases (conditional with the request, unconditional before the next payment), insurance, and the loan draw it belongs to.
        Requests in by the 5th are paid the 20th.
      </p>

      <h2 style={{ fontSize: 20, display: "flex", gap: 8, alignItems: "center" }}><Landmark size={18} /> Construction loan draw schedule</h2>
      <p className="card-meta" style={{ marginTop: -6 }}>Default stage schedule – replace the % and $ with your lender&apos;s release schedule.</p>
      <div className="card" style={{ overflowX: "auto", marginBottom: 28 }}>
        <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
          <thead><tr style={{ textAlign: "left" }}><th style={{ padding: 6 }}>#</th><th style={{ padding: 6 }}>Stage &amp; trades</th><th style={{ padding: 6 }}>% of loan</th><th style={{ padding: 6 }}>Lender $</th><th style={{ padding: 6 }}>Sub requests</th><th style={{ padding: 6 }}>Status</th></tr></thead>
          <tbody>
            {draws.map((d) => {
              const req = d.payApps.reduce((s, p) => s + p.netAmount, 0);
              return (
                <tr key={d.id} style={{ borderTop: "1px solid var(--color-divider)", verticalAlign: "top" }}>
                  <td style={{ padding: 6, fontWeight: 700 }}>{d.number}</td>
                  <td style={{ padding: 6 }}><div style={{ fontWeight: 600 }}>{d.name}</div><div className="card-meta">{d.trades.join(" · ")}</div>{d.criteria && <div className="card-meta" style={{ fontStyle: "italic" }}>Lender inspection: {d.criteria}</div>}</td>
                  <td style={{ padding: 6, width: 80 }}><input type="number" defaultValue={d.percent} style={{ width: 70, padding: "4px 6px" }} onBlur={(e) => Number(e.target.value) !== d.percent && updateDraw(d.id, { percent: e.target.value })} /></td>
                  <td style={{ padding: 6, width: 120 }}><input type="number" defaultValue={d.amount ?? ""} placeholder="$" style={{ width: 110, padding: "4px 6px" }} onBlur={(e) => updateDraw(d.id, { amount: e.target.value })} /></td>
                  <td style={{ padding: 6, width: 160 }}>{money(req)}<div className="card-meta">{d.payApps.length} request(s){d.amount && req > d.amount ? <span style={{ color: "#a03a2c" }}> · over draw</span> : null}</div></td>
                  <td style={{ padding: 6, width: 130 }}>
                    <select value={d.status} onChange={(e) => updateDraw(d.id, { status: e.target.value })} style={{ padding: "4px 6px" }}>
                      {DRAW_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr><td /><td style={{ padding: 6, fontWeight: 700 }}>Total</td><td style={{ padding: 6, fontWeight: 700 }}>{draws.reduce((s, d) => s + d.percent, 0)}%</td><td style={{ padding: 6, fontWeight: 700 }}>{money(draws.reduce((s, d) => s + (d.amount || 0), 0))}</td><td colSpan={2} /></tr></tfoot>
        </table>
      </div>

      <h2 style={{ fontSize: 20, display: "flex", gap: 8, alignItems: "center" }}><FileCheck2 size={18} /> Payment requests ({queue.length} open)</h2>
      {queue.length === 0 && <p className="card-meta">No open payment requests. Subs request payment from their portal once their bid is awarded and the subcontract is signed.</p>}
      {queue.map((a) => {
        const reds = a.check.flags.filter((f) => f.level === "red").length;
        const s = a.check.summary;
        return (
          <div key={a.id} className="card" style={{ marginBottom: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <strong>{a.contractor.companyName}</strong> · {a.trade?.name} · Pay app #{a.number}{a.isRetention ? " – RETENTION" : ""}{a.invoiceNumber ? ` · Inv ${a.invoiceNumber}` : ""}
                <div className="card-meta">{STATUS[a.status] || a.status} · submitted {new Date(a.createdAt).toLocaleDateString()}{a.scheduledPayDate ? ` · pay date ${new Date(a.scheduledPayDate).toLocaleDateString()}` : ""}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 20, fontWeight: 700 }}>{money(a.netAmount)}</div>
                {!a.isRetention && <div className="card-meta">{money(a.workValue)} work − {money(a.retentionAmount)} retention ({a.retentionPct}%)</div>}
              </div>
            </div>
            <div className="card-meta" style={{ marginTop: 6 }}>
              Contract {money(s.contractSum)} · billed to date {money(s.grossToDate)} ({s.billedPct}%) · balance to finish {money(s.balanceToFinish)} · retention held {money(s.retentionHeld)}
              {a.claimedPercent != null && ` · sub says ${a.claimedPercent}% complete`}{a.verifiedPercent != null && ` · verified ${a.verifiedPercent}%`}
            </div>
            {a.description && <p style={{ fontSize: 13, margin: "6px 0" }}>{a.description}</p>}
            {a.invoiceUrl && <a href={getAccessibleBlobUrl(a.invoiceUrl)} target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>View invoice{a.invoiceName ? `: ${a.invoiceName}` : ""}</a>}

            <ul style={{ listStyle: "none", padding: 0, margin: "10px 0", fontSize: 13 }}>
              {a.check.flags.map((f, i) => <li key={i} style={{ display: "flex", gap: 6, alignItems: "flex-start", padding: "2px 0" }}><Icon l={f.level} /> <span>{f.text}</span></li>)}
            </ul>

            <div style={{ fontSize: 13, marginBottom: 10 }}>
              <strong>Lien releases:</strong>
              {a.waivers.map((w) => (
                <div key={w.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
                  <span>{WAIVER_SHORT[w.type]} – {money(w.amount)} – <em>{w.status}</em></span>
                  {w.fileUrl && <a href={getAccessibleBlobUrl(w.fileUrl)} target="_blank" rel="noreferrer">view</a>}
                  {w.status === "submitted" && <>
                    <button className="btn btn-secondary" style={{ padding: "2px 8px", fontSize: 12 }} disabled={busy === a.id} onClick={() => act(a.id, { action: "accept_waiver", waiverId: w.id })}>Accept</button>
                    <button className="btn btn-secondary" style={{ padding: "2px 8px", fontSize: 12 }} disabled={busy === a.id} onClick={() => { const note = prompt("Why is this release rejected? (sent back to the sub)"); if (note) act(a.id, { action: "reject_waiver", waiverId: w.id, note }); }}>Reject</button>
                  </>}
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {["submitted", "verified"].includes(a.status) && (
                <button className="btn btn-secondary" disabled={busy === a.id} onClick={() => { const p = prompt("Verified cumulative % complete (from your site walk, photos or the lender inspection):", String(a.verifiedPercent ?? a.claimedPercent ?? "")); if (p == null) return; const note = prompt("Verification note (optional):", a.verifyNote || "") || ""; act(a.id, { action: "verify", percent: Number(p), note }); }}>Verify work</button>
              )}
              <select value={a.draw?.id || ""} onChange={(e) => act(a.id, { action: "assign_draw", drawId: e.target.value })} style={{ padding: "6px 8px" }}>
                <option value="">Assign to loan draw…</option>
                {draws.map((d) => <option key={d.id} value={d.id}>Draw {d.number} – {d.name.split(" – ")[0]}</option>)}
              </select>
              {["submitted", "verified"].includes(a.status) && (
                <button className="btn btn-primary" disabled={busy === a.id} onClick={() => {
                  if (reds) { const why = prompt(`${reds} red flag(s). To approve anyway, type the reason (kept on record):`); if (!why) return; act(a.id, { action: "approve", override: true, note: why }); }
                  else act(a.id, { action: "approve" });
                }}>Approve payment</button>
              )}
              {a.status === "approved" && (
                <button className="btn btn-primary" disabled={busy === a.id} onClick={() => { const ref = prompt(`Paid ${money(a.netAmount)} – check # / ACH reference:`); if (ref == null) return; const joint = prompt("Joint check payee (leave blank if none):") || ""; act(a.id, { action: "mark_paid", amount: a.netAmount, ref, payableTo: joint }); }}>Mark paid</button>
              )}
              {!["paid", "closed"].includes(a.status) && (
                <button className="btn btn-secondary" disabled={busy === a.id} onClick={() => { const note = prompt("Reason for rejecting (sent to the sub):"); if (note) act(a.id, { action: "reject", note }); }}>Reject</button>
              )}
              {busy === a.id && <Loader2 size={16} className="animate-spin" />}
            </div>
          </div>
        );
      })}

      {done.length > 0 && (
        <details style={{ marginTop: 20 }}>
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>Closed / rejected ({done.length})</summary>
          {done.map((a) => <div key={a.id} className="card-meta" style={{ padding: "4px 0" }}>{a.contractor.companyName} · {a.trade?.name} · #{a.number} · {money(a.paidAmount ?? a.netAmount)} · {a.status}{a.paymentRef ? ` · ref ${a.paymentRef}` : ""}</div>)}
        </details>
      )}
    </div>
  );
}
