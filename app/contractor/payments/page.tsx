"use client";

import { useEffect, useState } from "react";
import { upload } from "@vercel/blob/client";
import { Loader2, FileText, Download, Send } from "lucide-react";
import { toast } from "@/lib/toast";
import { PortalShell } from "@/app/components/portal/PortalShell";
import { PortalHeader } from "@/app/components/portal/PortalHeader";
import { useContractorAuth } from "@/app/components/portal/useContractorAuth";

type Award = { bidId: string; trade: string; contractSum: number; grossBilled: number; retentionHeld: number; paid: number; contractStatus: string | null };
type Waiver = { id: string; type: string; amount: number; status: string; fileUrl: string | null; note: string | null };
type App = { id: string; number: number; status: string; isRetention: boolean; netAmount: number; workValue: number; retentionAmount: number; invoiceNumber: string | null; scheduledPayDate: string | null; paidAt: string | null; paymentRef: string | null; rejectNote: string | null; createdAt: string; trade: { name: string } | null; waivers: Waiver[] };
type Contract = { contractId: string; trade: string };
type SW = { id: string; type: string; supplierName: string; supplierEmail: string | null; amount: number | null; status: string; createdAt: string };

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const RET = 10;
const FORMS = [
  { type: "conditional_progress", file: "ConditionalWaiverAndReleaseOnProgressPayment.pdf", name: "Conditional release – progress payment", when: "Before you are paid (signed now, effective once the check clears)", code: "§8132" },
  { type: "unconditional_progress", file: "UnconditionalWaiverAndReleaseOnProgressPayment.pdf", name: "Unconditional release – progress payment", when: "After you have been paid", code: "§8134" },
  { type: "conditional_final", file: "ConditionalWaiverAndReleaseOnFinalPayment.pdf", name: "Conditional release – final payment", when: "Before the final payment", code: "§8136" },
  { type: "unconditional_final", file: "UnconditionalWaiverAndReleaseOnFinalPayment.pdf", name: "Unconditional release – final payment", when: "After the final payment", code: "§8138" },
];
const LABEL: Record<string, string> = Object.fromEntries(FORMS.map((f) => [f.type, `${f.name} (Civil Code ${f.code})`]));
const STATUS: Record<string, string> = { submitted: "Received – owner verifying work", verified: "Work verified – in review", approved: "Approved for payment", paid: "Paid – upload your unconditional release", closed: "Complete", rejected: "Returned" };
const SWSTATUS: Record<string, string> = { sent: "Sent – waiting for signature", completed: "Signed", declined: "Declined", draft: "Draft" };

async function putFile(file: File, folder: string) {
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const blob = await upload(`uploads/document/owner/payapps/${folder}/${Date.now()}-${safe}`, file, { access: "private", handleUploadUrl: "/api/upload/client", contentType: file.type || undefined });
  return { url: blob.url, name: file.name };
}

export default function ContractorPayments() {
  const { loading: authLoading, contractor, tradeNames } = useContractorAuth();
  const [awards, setAwards] = useState<Award[]>([]);
  const [apps, setApps] = useState<App[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [sws, setSws] = useState<SW[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({ bidId: "", pct: "", invoiceNumber: "", description: "", retention: false });
  const [invoice, setInvoice] = useState<File | null>(null);
  const [waiver, setWaiver] = useState<File | null>(null);
  const [sendForm, setSendForm] = useState<string | null>(null);
  const [sup, setSup] = useState({ name: "", email: "", amount: "", through: "" });
  const [sendingSw, setSendingSw] = useState(false);

  const load = async () => {
    const [r, c, s] = await Promise.all([fetch("/api/pay-apps"), fetch("/api/contractor/change-orders"), fetch("/api/contractor/supplier-waivers")]);
    if (r.ok) { const d = (await r.json()).data; setAwards(d.awards); setApps(d.apps); if (d.awards.length === 1) setF((x) => ({ ...x, bidId: d.awards[0].bidId })); }
    if (c.ok) setContracts((await c.json()).data || []);
    if (s.ok) setSws((await s.json()).data || []);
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
    if (!invoice) return toast.error("Attach your invoice", "Upload your invoice (PDF or photo)");
    if (!f.retention && !(work > 0)) return toast.error("Error", "Enter your cumulative % complete (higher than what you've already billed)");
    if (!waiver) return toast.error("Error", "Attach the signed conditional lien release for this payment");
    setSaving(true);
    try {
      const inv = await putFile(invoice, "invoices");
      const w = await putFile(waiver, "waivers");
      const r = await fetch("/api/pay-apps", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bidId: award.bidId, claimedPercent: f.retention ? 100 : pctNum, isRetention: f.retention, invoiceNumber: f.invoiceNumber, description: f.description, invoiceUrl: inv.url, invoiceName: inv.name, waiverUrl: w.url, waiverName: w.name }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Not submitted");
      toast.success("Invoice sent to the owner", "Requests received by the 5th are paid on the 20th once the work is verified.");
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

  const sendSupplier = async (type: string) => {
    if (!sup.name || !sup.email) return toast.error("Missing info", "Enter the supplier's name and email");
    setSendingSw(true);
    const r = await fetch("/api/contractor/supplier-waivers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, supplierName: sup.name, supplierEmail: sup.email, amount: sup.amount, throughDate: sup.through || undefined }) });
    const d = await r.json().catch(() => ({}));
    setSendingSw(false);
    if (!r.ok) return toast.error("Not sent", d.message || "Try again");
    toast.success("Sent for signature", `${sup.name} will get an email from DocuSign to sign.`);
    setSup({ name: "", email: "", amount: "", through: "" }); setSendForm(null); load();
  };

  if (authLoading || !contractor || loading) return <div className="flex items-center justify-center min-h-screen"><Loader2 className="h-8 w-8 animate-spin" /></div>;

  const input: React.CSSProperties = { width: "100%", padding: "10px 12px", fontSize: 15 };

  return (
    <PortalShell role="contractor" identityName={contractor.companyName} trade={tradeNames.join(", ")}>
      <PortalHeader projectName="Nemetz Residence" pageTitle="Payments" />

      {/* Subcontract agreement */}
      <div className="card" style={{ marginBottom: 18 }}>
        <h2 style={{ marginBottom: 8 }}>Subcontract Agreement</h2>
        {awards.length === 0 ? (
          <p className="card-meta" style={{ margin: 0 }}>Your subcontract agreement appears here once your bid is awarded.</p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
            {awards.map((a) => {
              const c = contracts.find((x) => x.trade === a.trade);
              const signed = ["signed", "completed"].includes(a.contractStatus || "");
              return (
                <div key={a.bidId} style={{ border: "1px solid var(--color-divider)", borderRadius: 10, padding: 14 }}>
                  <div className="card-kicker">{a.trade}</div>
                  <div style={{ fontSize: 22, fontWeight: 700 }}>{money(a.contractSum)}</div>
                  <div className="card-meta" style={{ fontSize: 13 }}>Billed {money(a.grossBilled)} · paid {money(a.paid)} · retention held {money(a.retentionHeld)}</div>
                  <div style={{ fontSize: 13, marginTop: 6, color: signed ? "#2D5016" : "#b8742a" }}>{signed ? "Signed by both parties" : "Waiting for signatures – check your email from DocuSign"}</div>
                  {c && <a className="btn btn-secondary" style={{ marginTop: 10 }} href={`/api/contractor/my-file?kind=contract&id=${c.contractId}`} target="_blank" rel="noreferrer"><FileText size={15} /> {signed ? "View signed agreement" : "View agreement"}</a>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Invoice */}
      {awards.length > 0 && (
        <div className="card" style={{ marginBottom: 18 }}>
          <h2 style={{ marginBottom: 4 }}>Upload an invoice</h2>
          <p className="card-meta" style={{ marginTop: 0, fontSize: 13 }}>The owner is notified right away. Invoices received by the <strong>5th</strong> are paid on the <strong>20th</strong> after the work is checked on site. {RET}% retention is held until the job is complete.</p>
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {awards.length > 1 && (
              <select value={f.bidId} onChange={(e) => setF({ ...f, bidId: e.target.value })} required style={input}>
                <option value="">Which job?</option>
                {awards.map((a) => <option key={a.bidId} value={a.bidId}>{a.trade} – {money(a.contractSum)}</option>)}
              </select>
            )}
            <label style={{ fontSize: 14, fontWeight: 600 }}>1. Your invoice (PDF or photo)
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setInvoice(e.target.files?.[0] || null)} style={{ ...input, marginTop: 4 }} />
            </label>
            <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
              <input type="text" placeholder="Invoice #" value={f.invoiceNumber} onChange={(e) => setF({ ...f, invoiceNumber: e.target.value })} style={input} />
              {!f.retention && <input type="number" min="0" max="100" step="0.5" placeholder="% of your job done so far" value={f.pct} onChange={(e) => setF({ ...f, pct: e.target.value })} style={input} />}
            </div>
            <label style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" checked={f.retention} onChange={(e) => setF({ ...f, retention: e.target.checked })} style={{ width: 18, height: 18 }} />
              Final invoice – release my retention (job 100% done)
            </label>
            {award && (f.retention || work > 0) && (
              <div style={{ fontSize: 15 }}>{f.retention ? <>Retention release: <strong>{money(net)}</strong></> : <>This invoice: {money(work)} − {RET}% retention {money(ret)} = <strong>{money(net)} paid to you</strong></>}</div>
            )}
            <textarea rows={2} placeholder="What work was done (optional)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} style={input} />
            <label style={{ fontSize: 14, fontWeight: 600 }}>2. Your signed {f.retention ? "conditional final" : "conditional progress"} lien release
              <span className="card-meta" style={{ fontWeight: 400, display: "block", fontSize: 13 }}>Download the form below, fill in {money(net || 0)} as the amount, sign it, and attach it here.</span>
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setWaiver(e.target.files?.[0] || null)} style={{ ...input, marginTop: 4 }} />
            </label>
            <button type="submit" className="btn btn-primary" disabled={saving} style={{ justifyContent: "center", fontSize: 16, padding: "12px 18px" }}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} Send invoice to the owner</button>
            <span className="card-meta" style={{ fontSize: 12 }}>Release needed now: {LABEL[waiverType]}</span>
          </form>
        </div>
      )}

      {/* Lien release forms */}
      <div className="card" style={{ marginBottom: 18 }}>
        <h2 style={{ marginBottom: 4 }}>Lien release forms</h2>
        <p className="card-meta" style={{ marginTop: 0, fontSize: 13 }}>Official California forms (CSLB). Download one to fill out, or send it to your supplier to e-sign – we fill in the job, owner and your company for them.</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {FORMS.map((fm) => (
            <div key={fm.type} style={{ border: "1px solid var(--color-divider)", borderRadius: 10, padding: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <div><div style={{ fontWeight: 700 }}>{fm.name}</div><div className="card-meta" style={{ fontSize: 13 }}>{fm.when} · Civil Code {fm.code}</div></div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a className="btn btn-secondary" href={`/forms/${fm.file}`} target="_blank" rel="noreferrer" download><Download size={15} /> Download</a>
                  <button type="button" className="btn btn-primary" onClick={() => setSendForm(sendForm === fm.type ? null : fm.type)}><Send size={15} /> Send to supplier to sign</button>
                </div>
              </div>
              {sendForm === fm.type && (
                <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", marginTop: 12 }}>
                  <input placeholder="Supplier / company name" value={sup.name} onChange={(e) => setSup({ ...sup, name: e.target.value })} style={input} />
                  <input type="email" placeholder="Supplier email" value={sup.email} onChange={(e) => setSup({ ...sup, email: e.target.value })} style={input} />
                  <input type="number" step="0.01" placeholder="Amount ($)" value={sup.amount} onChange={(e) => setSup({ ...sup, amount: e.target.value })} style={input} />
                  {fm.type.endsWith("progress") && <input type="date" title="Through date" value={sup.through} onChange={(e) => setSup({ ...sup, through: e.target.value })} style={input} />}
                  <button type="button" className="btn btn-primary" disabled={sendingSw} onClick={() => sendSupplier(fm.type)} style={{ justifyContent: "center" }}>{sendingSw ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Send</button>
                </div>
              )}
            </div>
          ))}
        </div>
        {sws.length > 0 && (
          <table className="table" style={{ marginTop: 14 }}>
            <thead><tr><th>Supplier</th><th>Form</th><th style={{ textAlign: "right" }}>Amount</th><th>Status</th></tr></thead>
            <tbody>{sws.map((s) => <tr key={s.id}><td>{s.supplierName}<div className="card-meta" style={{ fontSize: 12 }}>{s.supplierEmail}</div></td><td style={{ fontSize: 13 }}>{FORMS.find((x) => x.type === s.type)?.name}</td><td style={{ textAlign: "right" }}>{s.amount ? money(s.amount) : "—"}</td><td>{SWSTATUS[s.status] || s.status}</td></tr>)}</tbody>
          </table>
        )}
      </div>

      {apps.length > 0 && <h3 style={{ marginBottom: 10 }}>Your invoices</h3>}
      {apps.map((a) => (
        <div key={a.id} className="card" style={{ marginBottom: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <div><strong>{a.trade?.name} · #{a.number}{a.invoiceNumber ? ` (inv ${a.invoiceNumber})` : ""}{a.isRetention ? " – retention" : ""}</strong><div className="card-meta">{STATUS[a.status] || a.status}{a.scheduledPayDate && !a.paidAt ? ` · scheduled ${new Date(a.scheduledPayDate).toLocaleDateString()}` : ""}{a.paidAt ? ` · paid ${new Date(a.paidAt).toLocaleDateString()}${a.paymentRef ? " · ref " + a.paymentRef : ""}` : ""}</div></div>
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
