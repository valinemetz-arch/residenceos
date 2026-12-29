"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { authFetch } from "@/lib/authFetch";
import { toast } from "@/lib/toast";

type CO = { id: string; number: number; title: string; description: string | null; adjustmentAmount: number; scheduleImpact: number | null; status: string; requestedAt: string; requestedBy: string | null; notes: string | null; contract: { contractor: { companyName: string }; bid: { amount: number; trade: { name: string } | null } | null } };
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export default function ChangeOrdersPage() {
  const [cos, setCos] = useState<CO[] | null>(null);
  const load = () => authFetch("/api/admin/change-orders").then((r) => r.json()).then((d) => d.success && setCos(d.data));
  useEffect(() => { load(); }, []);
  const act = async (id: string, status: string) => {
    const note = status === "rejected" ? prompt("Reason (sent to the contractor):") || "" : "";
    const r = await authFetch("/api/admin/change-orders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status, note }) });
    if (r.ok) { toast.success(`Change order ${status}`, "The contractor was emailed."); load(); } else toast.error("Error", "Not saved");
  };
  if (!cos) return <div style={{ padding: 40, display: "flex", justifyContent: "center" }}><Loader2 className="animate-spin" /></div>;
  const approved = cos.filter((c) => c.status === "approved").reduce((s, c) => s + c.adjustmentAmount, 0);
  return (
    <div className="classical" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div>
        <h1 style={{ margin: 0 }}>Change Orders</h1>
        <p className="card-meta" style={{ marginTop: 4 }}>Priced by awarded subs from their portal. Approved total: <strong>{money(approved)}</strong></p>
      </div>
      {cos.length === 0 && <p className="card-meta">No change orders yet.</p>}
      {cos.map((c) => (
        <div key={c.id} className="card">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontWeight: 700 }}>CO #{c.number}: {c.title}</div>
              <div className="card-meta">{c.contract.contractor.companyName} · {c.contract.bid?.trade?.name} · {new Date(c.requestedAt).toLocaleDateString()}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{money(c.adjustmentAmount)}</div>
              {c.scheduleImpact ? <div className="card-meta">{c.scheduleImpact > 0 ? "+" : ""}{c.scheduleImpact} working days</div> : null}
            </div>
          </div>
          {c.description && <p style={{ whiteSpace: "pre-wrap", margin: "8px 0" }}>{c.description}</p>}
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="tag tag-outline">{c.status}</span>
            {c.status === "pending" && <>
              <button type="button" className="btn btn-primary" onClick={() => act(c.id, "approved")}>Approve</button>
              <button type="button" className="btn btn-secondary" onClick={() => act(c.id, "rejected")}>Reject</button>
            </>}
            {c.notes && <span className="card-meta">Note: {c.notes}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
