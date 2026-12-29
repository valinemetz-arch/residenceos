"use client";

import { useEffect, useState } from "react";
import { Loader2, ShieldCheck, ShieldAlert, ExternalLink, Printer } from "lucide-react";

type Rec = {
  licenseNumber: string; businessName: string; address: string; phone: string; businessType: string; issueDate: string; expirationDate: string;
  status: string; secondaryStatus: string; classifications: string; dataAsOf: string; checkedAt: string; detailUrl: string; notFound?: boolean;
  workersComp: { coverage: string; company: string; policy: string; effective: string; expires: string; cancelled: string; suspended: string };
  bond: { company: string; number: string; effective: string; cancelled: string; amount: string };
};

// License record pulled from the CSLB public master list: status, address, classifications,
// expiration, workers' comp and bond. Printable as the contractor's license copy.
export default function CslbCard({ contractorId }: { contractorId?: string }) {
  const [rec, setRec] = useState<Rec | null>(null);
  const [num, setNum] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = () =>
    fetch("/api/auth/contractor/me").then((r) => r.json()).then((d) => {
      const c = d.data || d.contractor || d;
      setNum(c?.licenseNumber || null);
      setRec(c?.profileData?.cslb || null);
    }).catch(() => {});
  useEffect(() => { load(); }, []);

  const verify = async () => {
    setBusy(true); setErr(null);
    const r = await fetch("/api/contractor/verify-license", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(contractorId ? { contractorId } : {}) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) setErr(d.message || "The CSLB list couldn't be reached – try again in a minute.");
    await load();
    setBusy(false);
  };

  const active = rec && !rec.notFound && rec.status === "CLEAR";
  const row = (k: string, v?: string) => (v ? <tr><td className="card-meta" style={{ width: 190, verticalAlign: "top" }}>{k}</td><td>{v}</td></tr> : null);

  return (
    <div className="card" id="cslb-license">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <h2 style={{ margin: 0, display: "flex", gap: 8, alignItems: "center" }}>
          {active ? <ShieldCheck color="#2D5016" /> : <ShieldAlert color="#B8742A" />} CSLB license verification
        </h2>
        <div style={{ display: "flex", gap: 8 }}>
          {rec && !rec.notFound && <button type="button" className="btn btn-secondary" onClick={() => window.print()}><Printer size={14} /> Print / save PDF</button>}
          <button type="button" className="btn btn-primary" onClick={verify} disabled={busy || !num}>{busy && <Loader2 size={14} className="animate-spin" />} {rec ? "Re-check with CSLB" : "Verify with CSLB"}</button>
        </div>
      </div>
      {!num && <p className="card-meta" style={{ marginTop: 8 }}>Add your CSLB license number below and save, then verify.</p>}
      {busy && <p className="card-meta" style={{ marginTop: 8 }}>Checking the CSLB statewide license list – this can take up to a minute…</p>}
      {err && <p style={{ color: "#8B3A3A", marginTop: 8 }}>{err}</p>}
      {rec?.notFound && <p style={{ color: "#8B3A3A", marginTop: 8 }}>License #{rec.licenseNumber} was not found on the CSLB list of current licenses. Check the number, or the license may be expired or cancelled.</p>}
      {rec && !rec.notFound && (
        <table className="table" style={{ marginTop: 12 }}>
          <tbody>
            {row("License #", rec.licenseNumber)}
            {row("Business name", rec.businessName)}
            {row("Status", rec.status === "CLEAR" ? "Active (clear)" : rec.status + (rec.secondaryStatus ? ` – ${rec.secondaryStatus}` : ""))}
            {row("Address of record", rec.address)}
            {row("Phone", rec.phone)}
            {row("Entity", rec.businessType)}
            {row("Classifications", rec.classifications)}
            {row("Issued", rec.issueDate)}
            {row("Expires", rec.expirationDate)}
            {row("Workers' comp", rec.workersComp.coverage === "Exempt" ? "Exempt (no employees)" : [rec.workersComp.company, rec.workersComp.policy && `policy ${rec.workersComp.policy}`, rec.workersComp.expires && `expires ${rec.workersComp.expires}`].filter(Boolean).join(" · "))}
            {row("Contractor's bond", [rec.bond.company, rec.bond.number && `#${rec.bond.number}`, rec.bond.amount && `$${Number(rec.bond.amount).toLocaleString()}`].filter(Boolean).join(" · "))}
            {row("CSLB data as of", `${rec.dataAsOf} (checked ${new Date(rec.checkedAt).toLocaleDateString()})`)}
          </tbody>
        </table>
      )}
      {num && (
        <a href={`https://www.cslb.ca.gov/${num}`} target="_blank" rel="noreferrer" style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13, marginTop: 10 }}>
          <ExternalLink size={13} /> View this license on the CSLB website
        </a>
      )}
      <p className="card-meta" style={{ fontSize: 12, marginTop: 10 }}>
        CSLB lists workers&apos; comp and bond only. Your general liability certificate of insurance still needs to be uploaded below.
      </p>
    </div>
  );
}
