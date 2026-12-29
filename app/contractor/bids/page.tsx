"use client";

import { useEffect, useState } from "react";
import { Loader2, AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { PortalShell } from "@/app/components/portal/PortalShell";
import { PortalHeader } from "@/app/components/portal/PortalHeader";
import { useContractorAuth } from "@/app/components/portal/useContractorAuth";
import BidWorkspace from "@/app/components/contractor/BidWorkspace";

interface Flag { severity: "red" | "yellow"; item: string; bidSays: string; specRequires: string; reference: string; question: string }
interface Bid {
  id: string;
  projectId: string;
  amount: number;
  status: string;
  submittedAt: string;
  workingDays: number | null;
  trade: { id: string; name: string } | null;
  documents: { id: string; name: string }[];
  review: { status: string; checkedAt: string; ready: boolean; items: Flag[] } | null;
}

const STATUS: Record<string, string> = { pending: "Under review", approved: "Awarded", rejected: "Not selected", withdrawn: "Withdrawn" };

export default function BidsPage() {
  const { loading: authLoading, contractor, tradeNames } = useContractorAuth();
  const [bids, setBids] = useState<Bid[]>([]);
  const [houseId, setHouseId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    const [b, s] = await Promise.all([fetch("/api/bids/my-bids").then((r) => r.json()), houseId ? null : fetch("/api/contractor/my-scope").then((r) => r.json())]);
    if (b.success) setBids(b.data || []);
    if (s?.success) setHouseId(s.data.house?.id || null);
    setLoading(false);
  };
  useEffect(() => {
    if (authLoading || !contractor) return;
    load();
    // re-check for plan/spec review results while one is running
    const t = setInterval(() => fetch("/api/bids/my-bids").then((r) => r.json()).then((b) => b.success && setBids(b.data || [])), 30000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, contractor]);

  if (authLoading || !contractor) return <div className="flex items-center justify-center min-h-screen"><Loader2 className="h-8 w-8 animate-spin" /></div>;

  return (
    <PortalShell role="contractor" identityName={contractor.companyName} trade={tradeNames.join(", ")}>
      <PortalHeader projectName="Nemetz Residence" pageTitle="Bids" />

      {loading ? (
        <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          {bids.length > 0 && (
            <div className="card">
              <h2 style={{ marginBottom: 12 }}>Your bids</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {bids.map((bid) => (
                  <div key={bid.id} style={{ border: "1px solid var(--color-divider)", borderRadius: 10, padding: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                      <div>
                        <div style={{ fontWeight: 700 }}>{bid.trade?.name || "Bid"} – ${bid.amount.toLocaleString()}</div>
                        <div className="card-meta" style={{ fontSize: 13 }}>
                          Submitted {new Date(bid.submittedAt).toLocaleDateString()} · {bid.workingDays ? `${bid.workingDays} working days` : "working days not stated"} · {bid.documents.length ? `${bid.documents.length} file${bid.documents.length > 1 ? "s" : ""} attached` : "no file attached"}
                        </div>
                      </div>
                      <span className="tag tag-outline">{STATUS[bid.status] || bid.status}</span>
                    </div>

                    <div style={{ marginTop: 10 }}>
                      {!bid.review || bid.review.status === "running" ? (
                        <div className="card-meta" style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}><Clock size={14} /> Checking your bid against the plans, specs and Title 24… results appear here and by email.</div>
                      ) : bid.review.status === "error" ? (
                        <div className="card-meta" style={{ fontSize: 13 }}>Plan/spec check pending – the owner will review your bid.</div>
                      ) : bid.review.items.length === 0 ? (
                        <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, color: "#2D5016" }}><CheckCircle2 size={15} /> Checked against the plans &amp; specs – nothing missing found.</div>
                      ) : (
                        <div>
                          <div style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: 600, fontSize: 14, color: "#8B3A3A", marginBottom: 6 }}>
                            <AlertTriangle size={15} /> {bid.review.items.length} item{bid.review.items.length > 1 ? "s" : ""} to confirm or add (checked {new Date(bid.review.checkedAt).toLocaleDateString()})
                          </div>
                          <ol style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
                            {bid.review.items.map((f, i) => (
                              <li key={i}>
                                <strong style={{ color: f.severity === "red" ? "#8B3A3A" : "#8A6A1F" }}>{f.item}</strong>
                                <div className="card-meta">Your bid: {f.bidSays}</div>
                                <div className="card-meta">Plans/spec: {f.specRequires}{f.reference ? ` (${f.reference})` : ""}</div>
                                {f.question && <div style={{ fontStyle: "italic" }}>{f.question}</div>}
                              </li>
                            ))}
                          </ol>
                          <p className="card-meta" style={{ fontSize: 13, marginTop: 8 }}>Intentionally excluded? Say so in Messages. Otherwise submit a revised bid below.</p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {houseId ? <BidWorkspace projectId={houseId} bidOnly onSubmitted={load} /> : <p className="card-meta">Bidding isn&apos;t open yet.</p>}
        </div>
      )}
    </PortalShell>
  );
}
