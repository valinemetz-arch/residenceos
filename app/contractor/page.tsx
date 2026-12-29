"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Loader2, FileText, MessageSquare, Gavel, X, MapPin, CalendarClock, CheckCircle2, Circle, ShieldCheck } from "lucide-react";
import { PortalShell } from "@/app/components/portal/PortalShell";
import { useContractorAuth } from "@/app/components/portal/useContractorAuth";
import TradeOnboarding from "@/app/components/contractor/TradeOnboarding";
import ContractorTradesCard from "@/app/components/contractor/ContractorTradesCard";
import { getAccessibleBlobUrl } from "@/lib/blob-url";

interface Doc { id: string; name: string; type: string; fileUrl: string }
interface Scope {
  trades: { id: string; name: string; expectedStart: string | null }[];
  isGeneralContractor: boolean;
  house: { id: string; name: string; address: string | null; phase: string | null; gateCode: string | null; description: string | null; bidDueDate: string | null; startDate: string | null; endDate: string | null; timelineNotes: string | null } | null;
  assets: { id: string; name: string; manufacturer: string | null; model: string | null; finish: string | null; size: string | null; notes: string | null; manualUrl: string | null; trade: { name: string } | null; space: { name: string } | null; documents: { id: string; name: string; fileUrl: string }[] }[];
  takeoff: { id: string; description: string; quantity: number | null; unit: string | null; trade: { name: string } | null }[];
  docsByTrade: { tradeId: string; trade: string; docs: Doc[] }[];
  generalPlans: Doc[];
  generalDocs: Doc[];
  referenceImages: { id: string; url: string; caption: string | null; tradeRefId: string }[];
  checklist: {
    license: { number: string | null; status: string | null; verifiedAt: string | null; expiry: string | null };
    insurance: { onFile: boolean; expiry: string | null };
    bids: { id: string; tradeId: string | null; status: string; amount: number; workingDays: number | null }[];
  };
}

const longDate = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : null);
const monthYear = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-US", { month: "long", year: "numeric" }) : null);

export default function ContractorScopePage() {
  const { loading: authLoading, contractor, tradeNames } = useContractorAuth();
  const [scope, setScope] = useState<Scope | null>(null);
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState<{ url: string; caption: string } | null>(null);
  const [reviewed, setReviewed] = useState(false);

  useEffect(() => {
    if (authLoading || !contractor || tradeNames.length === 0) return;
    try { setReviewed(localStorage.getItem(`reviewed-plans-${contractor.id}`) === "1"); } catch {}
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
  const markReviewed = () => { setReviewed(true); try { localStorage.setItem(`reviewed-plans-${contractor.id}`, "1"); } catch {} };
  const docLink = (d: Doc) => (
    <a key={d.id} href={getAccessibleBlobUrl(d.fileUrl)} target="_blank" rel="noreferrer" onClick={markReviewed}
      style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, padding: "8px 10px", border: "1px solid var(--color-divider)", borderRadius: 8, textDecoration: "none" }}>
      <FileText size={15} style={{ flexShrink: 0 }} /> <span>{d.name}</span>
    </a>
  );

  const h = scope?.house;
  const address = h?.address || "1330 Paseo de Caballo, San Luis Obispo, CA";
  const ck = scope?.checklist;
  const bidTrades = scope?.trades || [];
  const bidsIn = bidTrades.filter((t) => ck?.bids.some((b) => b.tradeId === t.id && b.status !== "withdrawn")).length;
  const steps = ck
    ? [
        { done: !!ck.license.verifiedAt && /active/i.test(ck.license.status || ""), label: "License verified with CSLB", detail: ck.license.number ? `#${ck.license.number} – ${ck.license.status || "not checked yet"}` : "Add your CSLB license # on your Profile", href: "/contractor/profile" },
        { done: reviewed, label: "Review the plans & specs for your trade", detail: "Open each document below", href: "#plans" },
        { done: ck.insurance.onFile, label: "Upload your certificate of insurance", detail: ck.insurance.onFile ? `On file${ck.insurance.expiry ? " – expires " + longDate(ck.insurance.expiry) : ""}` : "General liability COI naming the owner – required to bid", href: "/contractor/profile" },
        { done: bidTrades.length > 0 && bidsIn === bidTrades.length, label: "Upload your bid", detail: `${bidsIn} of ${bidTrades.length} trade${bidTrades.length === 1 ? "" : "s"} submitted – include working days needed`, href: "/contractor/bids" },
      ]
    : [];

  return (
    <PortalShell role="contractor" identityName={contractor.companyName} trade={tradeLabel}>
      {/* Hero – house rendering */}
      <div style={{ position: "relative", height: 260, borderRadius: 14, overflow: "hidden", marginBottom: 22 }}>
        <Image src="/images/paseo-hero.jpg" alt="Rendering of the Nemetz Residence" fill priority sizes="(max-width: 900px) 100vw, 1100px" style={{ objectFit: "cover", objectPosition: "50% 60%" }} />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,.7), rgba(0,0,0,.05))" }} />
        <div style={{ position: "absolute", left: 22, right: 22, bottom: 18, color: "#fff" }}>
          <div style={{ fontSize: 11, letterSpacing: "0.28em", textTransform: "uppercase", opacity: 0.85 }}>{address}</div>
          <div style={{ fontFamily: "var(--font-heading)", fontSize: 34, lineHeight: 1.1, marginTop: 4, color: "#fff" }}>{h?.name || "Nemetz Residence"}</div>
          <div style={{ fontSize: 14, opacity: 0.9, marginTop: 4 }}>Bidding: {scope?.isGeneralContractor ? "General contractor – whole project" : tradeLabel}</div>
        </div>
      </div>

      {loading || !scope ? (
        <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          {/* Key dates */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
            <div className="card" style={{ borderLeft: "4px solid var(--color-primary, #2D5016)" }}>
              <div className="card-kicker">Bids due</div>
              <div className="card-title" style={{ fontSize: 22, marginTop: 4 }}>{longDate(h?.bidDueDate || null) || "To be announced"}</div>
            </div>
            {scope.trades.map((t) => (
              <div key={t.id} className="card">
                <div className="card-kicker">{t.name} – expected start</div>
                <div className="card-title" style={{ fontSize: 22, marginTop: 4 }}>{t.expectedStart || "TBD"}</div>
                <div className="card-meta" style={{ fontSize: 12 }}>Quote the working days you need in your bid</div>
              </div>
            ))}
            <div className="card">
              <div className="card-kicker">Build timeline</div>
              <div className="card-title" style={{ fontSize: 18, marginTop: 4 }}>
                {monthYear(h?.startDate || null) || "Start TBD"} → {monthYear(h?.endDate || null) || "Completion TBD"}
              </div>
            </div>
          </div>

          {/* Bid checklist */}
          <div className="card">
            <h2 style={{ marginBottom: 4 }}>Your bid checklist</h2>
            <p className="card-meta" style={{ marginBottom: 12 }}>Complete each step to submit a bid for the Nemetz Residence.</p>
            <div style={{ display: "grid", gap: 8 }}>
              {steps.map((s, i) => (
                <a key={i} href={s.href} style={{ display: "flex", gap: 12, alignItems: "center", padding: "10px 12px", border: "1px solid var(--color-divider)", borderRadius: 10, textDecoration: "none", background: s.done ? "var(--color-accent-100, #EEF2E6)" : "transparent" }}>
                  {s.done ? <CheckCircle2 size={22} color="#2D5016" /> : <Circle size={22} style={{ opacity: 0.5 }} />}
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{i + 1}. {s.label}</div>
                    <div className="card-meta" style={{ fontSize: 13 }}>{s.detail}</div>
                  </div>
                </a>
              ))}
            </div>
          </div>

          {/* Project & location */}
          <div className="card">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 20 }}>
              <div>
                <h2 style={{ marginBottom: 8 }}>The project</h2>
                <p style={{ margin: "0 0 12px", lineHeight: 1.6 }}>{h?.description || "New custom residence and detached ADU in San Luis Obispo."}</p>
                {h?.timelineNotes && (<><div className="card-kicker" style={{ display: "flex", gap: 6, alignItems: "center" }}><CalendarClock size={14} /> Timeline</div><p style={{ margin: "4px 0 12px", whiteSpace: "pre-wrap" }}>{h.timelineNotes}</p></>)}
                <div className="card-kicker" style={{ display: "flex", gap: 6, alignItems: "center" }}><MapPin size={14} /> Location</div>
                <p style={{ margin: "4px 0 0" }}>{address}</p>
                <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer" style={{ fontSize: 14 }}>Get directions</a>
                {h?.gateCode && <p className="card-meta" style={{ marginTop: 8 }}>Gate code: <strong>{h.gateCode}</strong></p>}
              </div>
              <iframe title="Project location map" src={`https://maps.google.com/maps?q=${encodeURIComponent(address)}&z=14&output=embed`}
                style={{ width: "100%", minHeight: 260, border: 0, borderRadius: 10 }} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
            </div>
          </div>

          <ContractorTradesCard />

          {/* Quick actions */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
            <Link href="/contractor/bids" className="card" style={{ display: "flex", gap: 12, alignItems: "center", textDecoration: "none" }}>
              <Gavel size={22} />
              <div><div className="card-title" style={{ fontSize: 16 }}>Upload / submit a bid</div><div className="card-meta">One bid per trade</div></div>
            </Link>
            <Link href="/contractor/messages" className="card" style={{ display: "flex", gap: 12, alignItems: "center", textDecoration: "none" }}>
              <MessageSquare size={22} />
              <div><div className="card-title" style={{ fontSize: 16 }}>Ask a question</div><div className="card-meta">Private message to Vali Nemetz (owner)</div></div>
            </Link>
            <Link href="/contractor/profile" className="card" style={{ display: "flex", gap: 12, alignItems: "center", textDecoration: "none" }}>
              <ShieldCheck size={22} />
              <div><div className="card-title" style={{ fontSize: 16 }}>License &amp; insurance</div><div className="card-meta">CSLB check and COI upload</div></div>
            </Link>
          </div>

          {/* Plans & specs for your trade */}
          <div className="card" id="plans">
            <h2 style={{ marginBottom: 4 }}>Plans &amp; specs for your trade</h2>
            <p className="card-meta" style={{ marginBottom: 14 }}>Only the documents for the trade(s) you&apos;re bidding. Bid from these – your bid is checked against them.</p>
            {scope.docsByTrade.map((g) => (
              <div key={g.tradeId} style={{ marginBottom: 18 }}>
                <div style={{ fontWeight: 700, marginBottom: 8 }}>{g.trade}</div>
                {g.docs.length ? <div style={{ display: "grid", gap: 6, gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>{g.docs.map(docLink)}</div>
                  : <p className="card-meta">No trade-specific documents posted yet – use the approved plan set below and message the owner with questions.</p>}
              </div>
            ))}
            {(scope.generalPlans.length > 0 || scope.generalDocs.length > 0) && (
              <div>
                <div style={{ fontWeight: 700, marginBottom: 8 }}>Approved plan set (all trades)</div>
                <div style={{ display: "grid", gap: 6, gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>{[...scope.generalPlans, ...scope.generalDocs].map(docLink)}</div>
              </div>
            )}
          </div>

          {/* Owner reference images for this trade */}
          {scope.referenceImages.length > 0 && (
            <div className="card">
              <h2 style={{ marginBottom: 4 }}>Reference images for your trade</h2>
              <p className="card-meta" style={{ marginBottom: 14 }}>Posted by the owner for {tradeLabel}.</p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 10 }}>
                {scope.referenceImages.map((p) => (
                  <button key={p.id} onClick={() => setZoom({ url: getAccessibleBlobUrl(p.url), caption: p.caption || "" })} style={{ padding: 0, border: 0, background: "none", cursor: "zoom-in", textAlign: "left" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={getAccessibleBlobUrl(p.url)} alt={p.caption || ""} loading="lazy" style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 6 }} />
                    {p.caption && <div className="card-meta" style={{ fontSize: 12, marginTop: 4 }}>{p.caption}</div>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Selections / specs */}
          <div className="card">
            <h2 style={{ marginBottom: 4 }}>Selections &amp; specs for your trade</h2>
            <p className="card-meta" style={{ marginBottom: 14 }}>The products and finishes the owner picked for {tradeLabel}, by room.</p>
            {byRoom.length === 0 ? (
              <p className="card-meta">No selections posted for your trade yet. Check the plans above and message the owner with questions.</p>
            ) : (
              byRoom.map(([room, items]) => (
                <div key={room} style={{ marginBottom: 16, overflowX: "auto" }}>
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
        </div>
      )}

      {zoom && (
        <div onClick={() => setZoom(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 80, padding: 24, flexDirection: "column", gap: 10 }}>
          <button onClick={() => setZoom(null)} style={{ position: "absolute", top: 16, right: 16, color: "#fff", background: "none", border: 0 }} aria-label="Close"><X size={28} /></button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom.url} alt={zoom.caption} style={{ maxWidth: "92vw", maxHeight: "82vh", objectFit: "contain" }} />
          {zoom.caption && <div style={{ color: "#fff", fontSize: 14, maxWidth: 800, textAlign: "center" }}>{zoom.caption}</div>}
        </div>
      )}
    </PortalShell>
  );
}
