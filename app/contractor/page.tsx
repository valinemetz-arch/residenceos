"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, FileText, MessageSquare, Gavel, X } from "lucide-react";
import { PortalShell } from "@/app/components/portal/PortalShell";
import { PortalHeader } from "@/app/components/portal/PortalHeader";
import { useContractorAuth } from "@/app/components/portal/useContractorAuth";
import TradeOnboarding from "@/app/components/contractor/TradeOnboarding";
import ContractorTradesCard from "@/app/components/contractor/ContractorTradesCard";
import { getAccessibleBlobUrl } from "@/lib/blob-url";

interface Doc { id: string; name: string; type: string; fileUrl: string }
interface Scope {
  trades: { id: string; name: string }[];
  house: { id: string; name: string; address: string | null; phase: string | null; gateCode: string | null } | null;
  assets: { id: string; name: string; manufacturer: string | null; model: string | null; finish: string | null; size: string | null; notes: string | null; manualUrl: string | null; trade: { name: string } | null; space: { name: string } | null; documents: { id: string; name: string; fileUrl: string }[] }[];
  takeoff: { id: string; description: string; quantity: number | null; unit: string | null; trade: { name: string } | null }[];
  plans: Doc[];
  specs: Doc[];
  otherDocs: Doc[];
  inspiration: { id: string; url: string; caption: string | null }[];
}

const cleanCaption = (c: string | null) => (c || "").replace(/^(Inspiration|Pinterest \([^)]*\)|Instagram \([^)]*\))\s*–\s*/, "").replace(/https?:\/\/\S+/g, "").trim();

export default function ContractorScopePage() {
  const { loading: authLoading, contractor, tradeNames } = useContractorAuth();
  const [scope, setScope] = useState<Scope | null>(null);
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState<{ url: string; caption: string } | null>(null);

  useEffect(() => {
    if (authLoading || !contractor || tradeNames.length === 0) return;
    fetch("/api/contractor/my-scope")
      .then((r) => r.json())
      .then((d) => d.success && setScope(d.data))
      .finally(() => setLoading(false));
  }, [authLoading, contractor, tradeNames]);

  const byRoom = useMemo(() => {
    const g: Record<string, Scope["assets"]> = {};
    for (const a of scope?.assets || []) (g[a.space?.name || "General"] ||= []).push(a);
    return Object.entries(g).sort(([a], [b]) => a.localeCompare(b));
  }, [scope]);

  if (authLoading || !contractor) return <div className="flex items-center justify-center min-h-screen"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  if (tradeNames.length === 0) return <TradeOnboarding companyName={contractor.companyName} onDone={() => window.location.reload()} />;

  const tradeLabel = tradeNames.join(", ");
  const docLink = (d: { id: string; name: string; fileUrl: string }) => (
    <a key={d.id} href={getAccessibleBlobUrl(d.fileUrl)} target="_blank" rel="noreferrer" style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 14 }}>
      <FileText size={14} /> {d.name}
    </a>
  );

  return (
    <PortalShell role="contractor" identityName={contractor.companyName} trade={tradeLabel}>
      <PortalHeader projectName={scope?.house?.name ?? "1330 Paseo de Caballo"} pageTitle={`My Scope – ${tradeLabel}`} phase={scope?.house?.phase} />

      {loading || !scope ? (
        <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <ContractorTradesCard />
          {/* Quick actions */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
            <Link href="/contractor/messages" className="card" style={{ display: "flex", gap: 12, alignItems: "center", textDecoration: "none" }}>
              <MessageSquare size={22} />
              <div><div className="card-title" style={{ fontSize: 16 }}>Ask a question</div><div className="card-meta">Message the owner / GC</div></div>
            </Link>
            {scope.house && (
              <Link href={`/contractor/projects/${scope.house.id}`} className="card" style={{ display: "flex", gap: 12, alignItems: "center", textDecoration: "none" }}>
                <Gavel size={22} />
                <div><div className="card-title" style={{ fontSize: 16 }}>Submit a bid</div><div className="card-meta">One bid per trade</div></div>
              </Link>
            )}
            {scope.house?.gateCode && (
              <div className="card"><div className="card-kicker">Gate code</div><div className="card-title" style={{ fontSize: 22, marginTop: 4 }}>{scope.house.gateCode}</div></div>
            )}
          </div>

          {/* Selections / specs */}
          <div className="card">
            <h2 style={{ marginBottom: 4 }}>Selections &amp; specs for your trade</h2>
            <p className="card-meta" style={{ marginBottom: 14 }}>The products and finishes the owner picked for {tradeLabel}, by room.</p>
            {byRoom.length === 0 ? (
              <p className="card-meta">No selections posted for your trade yet. Check the plans below and message the owner with questions.</p>
            ) : (
              byRoom.map(([room, items]) => (
                <div key={room} style={{ marginBottom: 16 }}>
                  <div style={{ fontWeight: 600, marginBottom: 6 }}>{room}</div>
                  <table className="table">
                    <tbody>
                      {items.map((a) => (
                        <tr key={a.id}>
                          <td style={{ width: "40%" }}>{a.name}</td>
                          <td className="card-meta">{[a.manufacturer && !a.name.includes(a.manufacturer) ? a.manufacturer : null, a.model, a.finish, a.size].filter(Boolean).join(" · ")}</td>
                          <td style={{ textAlign: "right" }}>
                            {a.manualUrl && <a href={getAccessibleBlobUrl(a.manualUrl)} target="_blank" rel="noreferrer">Spec</a>}
                            {a.documents.map((d) => <a key={d.id} href={getAccessibleBlobUrl(d.fileUrl)} target="_blank" rel="noreferrer" style={{ marginLeft: 10 }}>{d.name.length > 30 ? "Doc" : d.name}</a>)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))
            )}
          </div>

          {/* Takeoff */}
          {scope.takeoff.length > 0 && (
            <div className="card">
              <h2 style={{ marginBottom: 12 }}>Quantities (confirmed takeoff)</h2>
              <table className="table">
                <tbody>
                  {scope.takeoff.map((t) => (
                    <tr key={t.id}><td>{t.description}</td><td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{t.quantity != null ? `${t.quantity} ${t.unit || ""}` : ""}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Plans & documents */}
          <div className="card">
            <h2 style={{ marginBottom: 12 }}>Plans &amp; documents</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 18 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div className="card-kicker">Plans</div>
                {scope.plans.map(docLink)}
              </div>
              {scope.specs.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div className="card-kicker">Specs for your trade</div>
                  {scope.specs.map(docLink)}
                </div>
              )}
              {scope.otherDocs.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div className="card-kicker">Project reports</div>
                  {scope.otherDocs.map(docLink)}
                </div>
              )}
            </div>
          </div>

          {/* Inspiration */}
          {scope.inspiration.length > 0 && (
            <div className="card">
              <h2 style={{ marginBottom: 4 }}>Inspiration</h2>
              <p className="card-meta" style={{ marginBottom: 14 }}>The look the owner is going for in your areas.</p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 10 }}>
                {scope.inspiration.map((p) => (
                  <button key={p.id} onClick={() => setZoom({ url: getAccessibleBlobUrl(p.url), caption: cleanCaption(p.caption) })} style={{ padding: 0, border: 0, background: "none", cursor: "zoom-in" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={getAccessibleBlobUrl(p.url)} alt={cleanCaption(p.caption)} loading="lazy" style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 6 }} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {zoom && (
        <div onClick={() => setZoom(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 24, flexDirection: "column", gap: 10 }}>
          <button onClick={() => setZoom(null)} style={{ position: "absolute", top: 16, right: 16, color: "#fff", background: "none", border: 0 }} aria-label="Close"><X size={28} /></button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom.url} alt={zoom.caption} style={{ maxWidth: "92vw", maxHeight: "82vh", objectFit: "contain" }} />
          {zoom.caption && <div style={{ color: "#fff", fontSize: 14, maxWidth: 800, textAlign: "center" }}>{zoom.caption}</div>}
        </div>
      )}
    </PortalShell>
  );
}
