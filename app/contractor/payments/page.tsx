"use client";

import { useEffect, useState } from "react";
import { upload } from "@vercel/blob/client";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { PortalShell } from "@/app/components/portal/PortalShell";
import { PortalHeader } from "@/app/components/portal/PortalHeader";
import { useContractorAuth } from "@/app/components/portal/useContractorAuth";

type Award = { bidId: string; trade: string; contractSum: number; grossBilled: number; retentionHeld: number; paid: number; contractStatus: string | null };
type Waiver = { id: string; type: string; amount: number; status: string; fileUrl: string | null; note: string | null };
type App = { id: string; number: number; status: string; isRetention: boolean; netAmount: number; workValue: number; retentionAmount: number; invoiceNumber: string | null; scheduledPayDate: string | null; paidAt: string | null; paymentRef: string | null; rejectNote: string | null; createdAt: string; trade: { name: string } | null; waivers: Waiver[] };

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const RET = 10;
const LABEL: Record<string, string> = {
  conditional_progress: "Conditional Waiver and Release on Progress Payment – Civil Code §8132",
  unconditional_progress: "Unconditional Waiver and Release on Progress Payment – Civil Code §8134",
  conditional_final: "Conditional Waiver and Release on Final Payment – Civil Code §8136",
  unconditional_final: "Unconditional Waiver and Release on Final Payment – Civil Code §8138",
};
const SECTION: Record<string, string> = { conditional_progress: "8132", unconditional_progress: "8134", conditional_final: "8136", unconditional_final: "8138" };
const STATUS: Record<string, string> = { submitted: "Received – owner verifying work", verified: "Work verified – in review", approved: "Approved for payment", paid: "Paid – upload your unconditional release", closed: "Complete", rejected: "Returned" };

async function putFile(file: File, folder: string) {
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const blob = await upload(`uploads/document/owner/payapps/${folder}/${Date.now()}-${safe}`, file, { access: "private", handleUploadUrl: "/api/upload/client", contentType: file.type || undefined });
  return { url: blob.url, name: file.name };
}

export default function ContractorPayments() {
  const { loading: authLoading, contractor, tradeNames } = useContractorAuth();
  const [awards, setAwards] = useState<Award[]>([]);
  const [apps, setApps] = useState<App[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({ bidId: "", pct: "", invoiceNumber: "", description: "", retention: false });
  const [invoice, setInvoice] = useState<File | null>(null);
  const [waiver, setWaiver] = useState<File | null>(null);

  const load = async () => {
    const r = await fetch("/api/pay-apps");
    if (r.ok) { const d = (await r.json()).data; setAwards(d.awards); setApps(d.apps); if (d.awards.length === 1) setF((x) => ({ ...x, bidId: d.awards[0].bidId })); }
    setLoading(false);
  };
  useEffect(() => { if (!authLoading && contractor) load(); }, [authLoading, contractor]);

  const award = awards.find((a) => a.bidId === f.bidId);
  const pctNum = Number(f.pct);
  const work = award && !f.retention && f.pct ? Math.max(0, Math.round(((pctNum / 100) * award.contractSum - award.grossBilled) * 100) / 100) : 0;
  const ret = Math.round(work * RET) / 100;
  const net = f.retention ? award?.retentionHeld || 0 : work - ret;
  const waiverType = f.retention ? "conditional_final" : "conditional_progress";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!award) return toast.error("Error", "Choose the contract");
    if (!f.retention && !(work > 0)) return toast.error("Error", "Enter your cumulative % complete (higher than what you've already billed)");
    if (!waiver) return toast.error("Error", "Attach the signed conditional lien release for this payment");
    setSaving(true);
    try {
      const inv = invoice ? await putFile(invoice, "invoices") : null;
      const w = await putFile(waiver, "waivers");
      const r = await fetch("/api/pay-apps", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bidId: award.bidId, claimedPercent: f.retention ? 100 : pctNum, isRetention: f.retention, invoiceNumber: f.invoiceNumber, description: f.description, invoiceUrl: inv?.url, invoiceName: inv?.name, waiverUrl: w.url, waiverName: w.name }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Not submitted");
      toast.success("Payment request submitted", "Requests received by the 5th are paid on the 20th once the work is verified.");
      setF((x) => ({ ...x, pct: "", invoiceNumber: "", description: "", retention: false })); setInvoice(null); setWaiver(null);
      load();
    } catch (err) { toast.error("Error", err instanceof Error ? err.message : "Not submitted"); } finally { setSaving(false); }
  };

  const uploadWaiver = async (app: App, w: Waiver, file: File) => {
    try {
      const up = await putFile(file, "waivers");
      const r = await fetch(`/api/pay-apps/${app.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "attach_waiver", type: w.type, fileUrl: up.url, fileName: up.name }) });
      if (!r.ok) throw new Error();
      toast.success("Release uploaded", "The owner will review it.");
      load();
    } catch { toast.error("Error", "Upload failed"); }
  };

  if (authLoading || !contractor || loading) return <div className="flex items-center justify-center min-h-screen"><Loader2 className="h-8 w-8 animate-spin" /></div>;

  return (
    <PortalShell role="contractor" identityName={contractor.companyName} trade={tradeNames.join(", ")}>
      <PortalHeader projectName="Nemetz Residence" pageTitle="Payments" />
      <div className="card" style={{ marginBottom: 20, fontSize: 14 }}>
        <strong>How payment works</strong>
        <ol style={{ margin: "8px 0 0 18px", padding: 0, lineHeight: 1.6 }}>
          <li>Request payment for work completed (cumulative % complete) and attach your invoice and a signed <em>conditional</em> lien release for the net amount.</li>
          <li>Requests received by the <strong>5th</strong> are paid on the <strong>20th</strong> after the owner verifies the work on site. Only completed work is paid.</li>
          <li>{RET}% retention is held from each payment and released with your final payment after the work is complete and accepted.</li>
          <li>After each payment, upload the signed <em>unconditional</em> release for the amount received – it is required before your next payment is released.</li>
        </ol>
      </div>

      {awards.length === 0 ? (
        <p className="card-meta">Payment requests open here once a bid is awarded to you and the subcontract is signed.</p>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, marginBottom: 20 }}>
            {awards.map((a) => (
              <div key={a.bidId} className="card">
                <div className="card-kicker">{a.trade}</div>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{money(a.contractSum)}</div>
                <div className="card-meta">Billed {money(a.grossBilled)} · paid {money(a.paid)} · retention held {money(a.retentionHeld)}</div>
                {!["signed", "completed"].includes(a.contractStatus || "") && <div className="card-meta" style={{ color: "#b8742a" }}>Subcontract not fully signed yet</div>}
              </div>
            ))}
          </div>

          <div className="card" style={{ marginBottom: 24 }}>
            <h3 style={{ marginBottom: 12 }}>Request payment</h3>
            <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <select value={f.bidId} onChange={(e) => setF({ ...f, bidId: e.target.value })} required>
                <option value="">Choose the contract</option>
                {awards.map((a) => <option key={a.bidId} value={a.bidId}>{a.trade} – {money(a.contractSum)}</option>)}
              </select>
              <label style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" checked={f.retention} onChange={(e) => setF({ ...f, retention: e.target.checked })} style={{ width: 16, height: 16 }} />
                This is my final retention request (work 100% complete and accepted)
              </label>
              {!f.retention && (
                <label style={{ fontSize: 13, fontWeight: 600 }}>Cumulative % complete (all work to date)
                  <input type="number" min="0" max="100" step="0.5" value={f.pct} onChange={(e) => setF({ ...f, pct: e.target.value })} style={{ width: "100%", marginTop: 4 }} />
                </label>
              )}
              {award && (
                <div className="card-meta" style={{ fontSize: 13 }}>
                  {f.retention ? <>Retention release: <strong>{money(net)}</strong></> : <>Work this period {money(work)} − {RET}% retention {money(ret)} = <strong>{money(net)} due</strong></>}
                </div>
              )}
              <input type="text" placeholder="Your invoice #" value={f.invoiceNumber} onChange={(e) => setF({ ...f, invoiceNumber: e.target.value })} />
              <textarea rows={3} placeholder="Work completed this period" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
              <label style={{ fontSize: 13, fontWeight: 600 }}>Invoice (PDF)
                <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setInvoice(e.target.files?.[0] || null)} style={{ width: "100%", marginTop: 4 }} />
              </label>
              <div style={{ fontSize: 13, background: "var(--color-neutral-100, #f4f1ea)", padding: 10, borderRadius: 8 }}>
                <strong>Signed lien release required:</strong> {LABEL[waiverType]} (<a href={`https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CIV&sectionNum=${SECTION[waiverType]}`} target="_blank" rel="noreferrer">statutory form</a>). Fill it in with:
                <div style={{ marginTop: 6, lineHeight: 1.5 }}>
                  Name of Claimant: <b>{contractor.companyName}</b> · Name of Customer / Owner: <b>Vali Nemetz</b> · Job Location: <b>1330 Paseo de Caballo, San Luis Obispo, CA 93405 (APN 073-333-011)</b> ·
                  Maker of Check: <b>Vali Nemetz</b> · Amount of Check: <b>{money(net)}</b> · Check Payable to: <b>{contractor.companyName}</b>
                </div>
                <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setWaiver(e.target.files?.[0] || null)} style={{ width: "100%", marginTop: 8 }} required />
              </div>
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ justifyContent: "center" }}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} Submit payment request</button>
            </form>
          </div>
        </>
      )}

      {apps.length > 0 && <h3 style={{ marginBottom: 10 }}>Your payment requests</h3>}
      {apps.map((a) => (
        <div key={a.id} className="card" style={{ marginBottom: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <div><strong>{a.trade?.name} · #{a.number}{a.isRetention ? " – retention" : ""}</strong><div className="card-meta">{STATUS[a.status] || a.status}{a.scheduledPayDate && !a.paidAt ? ` · scheduled ${new Date(a.scheduledPayDate).toLocaleDateString()}` : ""}{a.paidAt ? ` · paid ${new Date(a.paidAt).toLocaleDateString()}${a.paymentRef ? " · ref " + a.paymentRef : ""}` : ""}</div></div>
            <strong>{money(a.netAmount)}</strong>
          </div>
          {a.rejectNote && <p style={{ color: "#a03a2c", fontSize: 13, margin: "6px 0 0" }}>Owner note: {a.rejectNote}</p>}
          {a.waivers.map((w) => (
            <div key={w.id} style={{ fontSize: 13, marginTop: 6 }}>
              {LABEL[w.type]} – {money(w.amount)} – <em>{w.status}</em>{w.note ? ` (${w.note})` : ""}
              {(w.status === "requested" || w.status === "rejected") && (
                <input type="file" accept=".pdf,.jpg,.jpeg,.png" style={{ display: "block", marginTop: 4 }} onChange={(e) => { const file = e.target.files?.[0]; if (file) uploadWaiver(a, w, file); }} />
              )}
            </div>
          ))}
        </div>
      ))}
    </PortalShell>
  );
}
