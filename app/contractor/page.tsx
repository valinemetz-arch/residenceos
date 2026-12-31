"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Loader2, FileText, MessageSquare, X, MapPin, CheckCircle2, Circle, KeyRound, CalendarDays, FileSignature, Gavel, Receipt, PlusCircle } from "lucide-react";
import { PortalShell } from "@/app/components/portal/PortalShell";
import { useContractorAuth } from "@/app/components/portal/useContractorAuth";
import TradeOnboarding from "@/app/components/contractor/TradeOnboarding";
import ContractorTradesCard from "@/app/components/contractor/ContractorTradesCard";
import { getAccessibleBlobUrl } from "@/lib/blob-url";
import { toast } from "@/lib/toast";

interface Doc { id: string; name: string; type: string; fileUrl: string }
interface Award { bidId: string; tradeId: string | null; trade: string; amount: number; workingDays: number | null; documents: { id: string; name: string }[]; contract: { id: string; status: string; signedAt: string | null } | null; start: string | null; end: string | null }
interface Scope {
  trades: { id: string; name: string; expectedStart: string | null }[];
  isGeneralContractor: boolean;
  house: { id: string; name: string; address: string | null; phase: string | null; gateCode: string | null; description: string | null; bidDueDate: string | null; startDate: string | null; endDate: string | null; timelineNotes: string | null } | null;
  assets: { id: string; name: string; manufacturer: string | null; model: string | null; finish: string | null; size: string | null; manualUrl: string | null; space: { name: string } | null; documents: { id: string; name: string; fileUrl: string }[] }[];
  takeoff: { id: string; description: string; quantity: number | null; unit: string | null }[];
  docsByTrade: { tradeId: string; trade: string; docs: Doc[] }[];
  generalPlans: Doc[];
  generalDocs: Doc[];
  referenceImages: { id: string; url: string; caption: string | null }[];
  checklist: { license: { number: string | null; status: string | null; verifiedAt: string | null }; insurance: { onFile: boolean; expiry: string | null }; bids: { id: string; tradeId: string | null; status: string }[] };
  awards: Award[];
  scheduleAsOf: string;
}
type CO = { id: string; number: number; title: string; adjustmentAmount: number; scheduleImpact: number | null; status: string };

const longDate = (s: string | null) => (s ? new Date(s.length === 10 ? s + "T12:00:00Z" : s).toLocaleDateString("en-US", { weekday: "short", month: "long", day: "numeric", year: "numeric", timeZone: s.length === 10 ? "UTC" : undefined }) : null);
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const big: React.CSSProperties = { display: "flex", alignItems: "center", gap: 14, padding: "16px 18px", borderRadius: 12, border: "1px solid var(--color-divider)", textDecoration: "none", color: "inherit", background: "var(--color-surface, #fff)", fontSize: 17 };
const bigBtn: React.CSSProperties = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "14px 20px", borderRadius: 10, background: "#2D5016", color: "#fff", fontSize: 16, fontWeight: 600, textDecoration: "none", border: 0, cursor: "pointer" };

export default function ContractorHome() {
  const { loading: authLoading, contractor, tradeNames } = useContractorAuth();
  const [scope, setScope] = useState<Scope | null>(null);
  const [cos, setCos] = useState<{ contractId: string; trade: string; changeOrders: CO[] }[]>([]);
  const [zoom, setZoom] = useState<{ url: string; caption: string } | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [coForm, setCoForm] = useState(false);
  const [co, setCo] = useState({ contractId: "", title: "", description: "", amount: "", days: "" });
  const [coSaving, setCoSaving] = useState(false);

  const load = () => {
    fetch("/api/contractor/my-scope").then((r) => r.json()).then((d) => d.success && setScope(d.data));
    fetch("/api/contractor/change-orders").then((r) => r.json()).then((d) => { if (d.success) { setCos(d.data); if (d.data.length === 1) setCo((x) => ({ ...x, contractId: d.data[0].contractId })); } }).catch(() => {});
  };
  useEffect(() => {
    if (authLoading || !contractor || tradeNames.length === 0) return;
    try { setReviewed(localStorage.getItem(`reviewed-plans-${contractor.id}`) === "1"); } catch {}
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  const h = scope?.house;
  const address = h?.address || "1330 Paseo de Caballo, San Luis Obispo, CA";
  const onJob = (scope?.awards.length || 0) > 0;

  const docRow = (d: Doc) => (
    <a key={d.id} href={getAccessibleBlobUrl(d.fileUrl)} target="_blank" rel="noreferrer" onClick={markReviewed} style={{ ...big, padding: "12px 14px", fontSize: 15 }}>
      <FileText size={20} style={{ flexShrink: 0 }} /> <span style={{ flex: 1 }}>{d.name}</span> <span className="card-meta" style={{ fontSize: 13 }}>Open</span>
    </a>
  );

  // Sort a trade's documents into the four things a sub looks for.
  const isSchedule = (d: Doc) => /schedule/i.test(d.name);
  const isPlan = (d: Doc) => !isSchedule(d) && d.type === "plan";
  const groupDocs = (docs: Doc[]) => ({
    plans: docs.filter(isPlan),
    specs: docs.filter((d) => !isSchedule(d) && !isPlan(d)),
    schedules: docs.filter(isSchedule),
  });
  const sectionHead = (id: string, title: string, sub: string) => (
    <div id={id} style={{ scrollMarginTop: 80 }}>
      <h3 style={{ margin: "14px 0 2px", fontSize: 17 }}>{title}</h3>
      <p className="card-meta" style={{ margin: "0 0 8px", fontSize: 13 }}>{sub}</p>
    </div>
  );
  const navLink: React.CSSProperties = { padding: "8px 14px", borderRadius: 999, border: "1px solid #2D5016", color: "#2D5016", textDecoration: "none", fontSize: 14, fontWeight: 600 };
  const all = scope ? scope.docsByTrade.flatMap((g) => g.docs) : [];
  const uniq = (docs: Doc[]) => docs.filter((d, i) => docs.findIndex((x) => x.id === d.id) === i);
  const grouped = groupDocs(uniq(all));
  const plans = scope && (
    <div className="card" id="plans">
      <h2 style={{ marginBottom: 4 }}>Your trade&apos;s documents</h2>
      <p className="card-meta" style={{ marginTop: 0, marginBottom: 10 }}>Tap to open. Only what applies to your work.</p>
      <nav style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
        <a href="#doc-plans" style={navLink}>Plans ({grouped.plans.length})</a>
        <a href="#doc-specs" style={navLink}>Specs ({grouped.specs.length})</a>
        <a href="#doc-schedules" style={navLink}>Schedules ({grouped.schedules.length})</a>
        <a href="#doc-renderings" style={navLink}>Renderings ({scope.referenceImages.length + 1})</a>
      </nav>
      {sectionHead("doc-plans", "Plans", "Plan sheets for your trade")}
      <div style={{ display: "grid", gap: 8 }}>{grouped.plans.length ? grouped.plans.map(docRow) : <p className="card-meta" style={{ margin: 0 }}>Nothing trade-specific yet – use the full plan set below.</p>}</div>
      {sectionHead("doc-specs", "Specs", "Bid specs, addenda and trade summaries – what to price")}
      <div style={{ display: "grid", gap: 8 }}>{grouped.specs.length ? grouped.specs.map(docRow) : <p className="card-meta" style={{ margin: 0 }}>No specs posted for your trade yet.</p>}</div>
      {sectionHead("doc-schedules", "Schedules", "Door, window, appliance, finish and other schedules that apply to you")}
      <div style={{ display: "grid", gap: 8 }}>{grouped.schedules.length ? grouped.schedules.map(docRow) : <p className="card-meta" style={{ margin: 0 }}>No schedules for your trade.</p>}</div>
      {sectionHead("doc-renderings", "Renderings", "The house and the owner\u2019s renderings / reference pictures for your work – tap to enlarge")}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
        <button onClick={() => setZoom({ url: "/images/paseo-hero.jpg", caption: "Nemetz Residence – exterior rendering" })} style={{ padding: 0, border: 0, background: "none", cursor: "zoom-in", textAlign: "left" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/paseo-hero.jpg" alt="Exterior rendering" loading="lazy" style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 8 }} />
          <div className="card-meta" style={{ fontSize: 13, marginTop: 4 }}>Exterior rendering</div>
        </button>
        {scope.referenceImages.map((p) => (
          <button key={p.id} onClick={() => setZoom({ url: getAccessibleBlobUrl(p.url), caption: p.caption || "" })} style={{ padding: 0, border: 0, background: "none", cursor: "zoom-in", textAlign: "left" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={getAccessibleBlobUrl(p.url)} alt={p.caption || ""} loading="lazy" style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 8 }} />
            {p.caption && <div className="card-meta" style={{ fontSize: 13, marginTop: 4 }}>{p.caption}</div>}
          </button>
        ))}
      </div>
      {(scope.generalPlans.length > 0 || scope.generalDocs.length > 0) && (
        <details style={{ marginTop: 14 }}>
          <summary style={{ cursor: "pointer", fontWeight: 600, padding: "6px 0" }}>Full approved plan set (all trades)</summary>
          <div style={{ display: "grid", gap: 8, marginTop: 8 }}>{[...scope.generalPlans, ...scope.generalDocs].map(docRow)}</div>
        </details>
      )}
    </div>
  );

  const extras = scope && (
    <>
      {(byRoom.length > 0 || scope.takeoff.length > 0) && (
        <details className="card">
          <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 17 }}>Products, finishes &amp; quantities</summary>
          {byRoom.map(([room, items]) => (
            <div key={room} style={{ marginTop: 12 }}>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>{room}</div>
              {items.map((a) => (
                <div key={a.id} style={{ fontSize: 15, padding: "6px 0", borderBottom: "1px solid var(--color-divider)" }}>
                  {a.name} <span className="card-meta">{[a.manufacturer && !a.name.includes(a.manufacturer) ? a.manufacturer : null, a.model, a.finish, a.size].filter(Boolean).join(" · ")}</span>
                  {a.manualUrl && <a href={getAccessibleBlobUrl(a.manualUrl)} target="_blank" rel="noreferrer" style={{ marginLeft: 8 }}>Spec sheet</a>}
                </div>
              ))}
            </div>
          ))}
          {scope.takeoff.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>Quantities</div>
              {scope.takeoff.map((t) => <div key={t.id} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 15 }}><span>{t.description}</span><span>{t.quantity != null ? `${t.quantity} ${t.unit || ""}` : ""}</span></div>)}
            </div>
          )}
        </details>
      )}
    </>
  );

  // Right under the rendering: what the job is and where.
  const jobDescription = (
    <div className="card" style={{ marginBottom: 18 }}>
      <h2 style={{ marginBottom: 8 }}>Job description</h2>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 17, fontWeight: 600, marginBottom: 8 }}><MapPin size={20} style={{ flexShrink: 0, marginTop: 2 }} /> {address}</div>
      <p style={{ margin: 0, fontSize: 16, lineHeight: 1.6 }}>{h?.description || "New custom home and detached guest house (ADU) in San Luis Obispo."}</p>
      {h?.timelineNotes && <p className="card-meta" style={{ margin: "10px 0 0", whiteSpace: "pre-wrap", fontSize: 15 }}>{h.timelineNotes}</p>}
    </div>
  );

  const location = (
    <div className="card">
      <h2 style={{ marginBottom: 8 }}>Map &amp; directions</h2>
      <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer" style={{ ...bigBtn, background: "transparent", color: "#2D5016", border: "2px solid #2D5016", padding: "10px 16px", marginBottom: 12 }}>Get directions</a>
      <iframe title="Map" src={`https://maps.google.com/maps?q=${encodeURIComponent(address)}&z=14&output=embed`} style={{ width: "100%", height: 280, border: 0, borderRadius: 10 }} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
    </div>
  );

  const submitCo = async () => {
    if (!co.contractId || !co.title || !co.amount) return toast.error("Missing info", "Describe the change and enter your price");
    setCoSaving(true);
    const r = await fetch("/api/contractor/change-orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contractId: co.contractId, title: co.title, description: co.description, amount: co.amount, days: co.days }) });
    setCoSaving(false);
    if (!r.ok) return toast.error("Not sent", (await r.json().catch(() => ({}))).message || "Try again");
    toast.success("Change order sent", "The owner will approve or reject it – you'll get an email.");
    setCo((x) => ({ ...x, title: "", description: "", amount: "", days: "" })); setCoForm(false); load();
  };

  return (
    <PortalShell role="contractor" identityName={contractor.companyName} trade={tradeLabel}>
      {/* House rendering */}
      <div style={{ position: "relative", height: 230, borderRadius: 14, overflow: "hidden", marginBottom: 18 }}>
        <Image src="/images/paseo-hero.jpg" alt="Rendering of the house" fill priority sizes="(max-width: 900px) 100vw, 1100px" style={{ objectFit: "cover", objectPosition: "50% 60%" }} />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,.72), rgba(0,0,0,.05))" }} />
        <div style={{ position: "absolute", left: 20, right: 20, bottom: 16, color: "#fff" }}>
          <div style={{ fontSize: 15, opacity: 0.9 }}>Welcome, {contractor.companyName}</div>
          <div style={{ fontFamily: "var(--font-heading)", fontSize: 30, lineHeight: 1.1, color: "#fff" }}>{onJob ? `You're on the job – ${scope!.awards.map((a) => a.trade).join(", ")}` : `Nemetz Residence – ${tradeLabel}`}</div>
        </div>
      </div>

      {jobDescription}

      {!scope ? (
        <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : onJob ? (
        /* ───────────── ON THE JOB ───────────── */
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {scope.awards.map((a) => (
            <div key={a.bidId} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12 }}>
              <div style={{ ...big, flexDirection: "column", alignItems: "flex-start", borderLeft: "5px solid #2D5016" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}><CalendarDays size={20} /> <strong>Your start date</strong></div>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{longDate(a.start) || "Not scheduled yet"}</div>
                <div className="card-meta" style={{ fontSize: 13 }}>{a.workingDays ? `${a.workingDays} working days${a.end ? ` · done by ${longDate(a.end)}` : ""}` : ""} · updated {new Date(scope.scheduleAsOf).toLocaleDateString()}</div>
              </div>
              <div style={{ ...big, flexDirection: "column", alignItems: "flex-start" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}><KeyRound size={20} /> <strong>Gate code</strong></div>
                <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: 2 }}>{h?.gateCode || "Ask the owner"}</div>
              </div>
              <div style={{ ...big, flexDirection: "column", alignItems: "flex-start" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}><FileSignature size={20} /> <strong>Your contract – {a.trade}</strong></div>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{money(a.amount)}</div>
                {a.contract ? (
                  <a href={`/api/contractor/my-file?kind=contract&id=${a.contract.id}`} target="_blank" rel="noreferrer" style={{ fontSize: 15 }}>
                    {["signed", "completed"].includes(a.contract.status) ? "View signed subcontract agreement" : "Subcontract agreement – waiting for signatures"}
                  </a>
                ) : <span className="card-meta">Agreement coming by email</span>}
              </div>
              <div style={{ ...big, flexDirection: "column", alignItems: "flex-start" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}><Gavel size={20} /> <strong>Your approved bid</strong></div>
                <div style={{ fontSize: 15 }}>{money(a.amount)}{a.workingDays ? ` · ${a.workingDays} working days` : ""}</div>
                {a.documents.map((d) => <a key={d.id} href={`/api/contractor/my-file?kind=bidDoc&id=${d.id}`} target="_blank" rel="noreferrer" style={{ fontSize: 14 }}>{d.name.replace(/^Bid – [^–]+ – /, "")}</a>)}
              </div>
            </div>
          ))}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <Link href="/contractor/messages" style={big}><MessageSquare size={24} /> <span><strong>Send a message</strong><br /><span className="card-meta" style={{ fontSize: 14 }}>Owner, GC or another trade</span></span></Link>
            <button type="button" onClick={() => setCoForm(!coForm)} style={{ ...big, cursor: "pointer", textAlign: "left" }}><PlusCircle size={24} /> <span><strong>Price a change order</strong><br /><span className="card-meta" style={{ fontSize: 14 }}>Extra work or changes</span></span></button>
            <Link href="/contractor/payments" style={big}><Receipt size={24} /> <span><strong>Send an invoice</strong><br /><span className="card-meta" style={{ fontSize: 14 }}>Get paid &amp; lien releases</span></span></Link>
          </div>

          {coForm && (
            <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <h2 style={{ margin: 0 }}>Price a change order</h2>
              {cos.length > 1 && (
                <select value={co.contractId} onChange={(e) => setCo({ ...co, contractId: e.target.value })} style={{ padding: 12, fontSize: 16 }}>
                  <option value="">Which job?</option>{cos.map((c) => <option key={c.contractId} value={c.contractId}>{c.trade}</option>)}
                </select>
              )}
              {cos.length === 0 && <p className="card-meta" style={{ margin: 0 }}>Change orders open once your subcontract agreement is sent.</p>}
              <input placeholder="What's the change? (e.g. add hose bib at garage)" value={co.title} onChange={(e) => setCo({ ...co, title: e.target.value })} style={{ padding: 12, fontSize: 16 }} />
              <textarea rows={4} placeholder="Details – what's included" value={co.description} onChange={(e) => setCo({ ...co, description: e.target.value })} style={{ padding: 12, fontSize: 16 }} />
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <input type="number" step="0.01" placeholder="Your price $" value={co.amount} onChange={(e) => setCo({ ...co, amount: e.target.value })} style={{ padding: 12, fontSize: 16, flex: 1, minWidth: 160 }} />
                <input type="number" placeholder="Extra working days (if any)" value={co.days} onChange={(e) => setCo({ ...co, days: e.target.value })} style={{ padding: 12, fontSize: 16, flex: 1, minWidth: 160 }} />
              </div>
              <button type="button" onClick={submitCo} disabled={coSaving || cos.length === 0} style={bigBtn}>{coSaving && <Loader2 size={16} className="animate-spin" />} Send to the owner</button>
            </div>
          )}
          {cos.some((c) => c.changeOrders.length) && (
            <div className="card">
              <h2 style={{ marginBottom: 8 }}>Your change orders</h2>
              {cos.flatMap((c) => c.changeOrders).map((x) => (
                <div key={x.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--color-divider)", fontSize: 15 }}>
                  <span>#{x.number} {x.title}</span><span><strong>{money(x.adjustmentAmount)}</strong> · {x.status === "pending" ? "waiting for owner" : x.status}</span>
                </div>
              ))}
            </div>
          )}

          {plans}
          {extras}
          {location}
        </div>
      ) : (
        /* ───────────── BIDDING ───────────── */
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ ...big, justifyContent: "space-between", flexWrap: "wrap", borderLeft: "5px solid #2D5016" }}>
            <span><span className="card-meta" style={{ fontSize: 14 }}>Bids due</span><br /><strong style={{ fontSize: 22 }}>{longDate(h?.bidDueDate || null) || "Date coming soon"}</strong></span>
            <span>{scope.trades.map((t) => <span key={t.id} style={{ display: "block", fontSize: 15 }}>{t.name} starts: <strong>{t.expectedStart || "TBD"}</strong></span>)}</span>
          </div>

          <div className="card">
            <h2 style={{ marginBottom: 12 }}>How to bid – 3 steps</h2>
            {(() => {
              const ck = scope.checklist;
              const papers = !!ck.insurance.onFile && !!ck.license.number;
              const bidsIn = scope.trades.filter((t) => ck.bids.some((b) => b.tradeId === t.id && b.status !== "withdrawn")).length;
              const steps = [
                { done: reviewed, n: 1, title: "Look at the plans", text: "Open the plans for your trade below.", href: "#plans", btn: "See plans" },
                { done: papers, n: 2, title: "Add your license & insurance", text: ck.license.number ? `License #${ck.license.number}${ck.license.status ? " – " + ck.license.status : ""}. ${ck.insurance.onFile ? "Insurance on file." : "Upload your insurance certificate."}` : "Enter your license # and upload your insurance certificate.", href: "/contractor/profile", btn: "Go to profile" },
                { done: scope.trades.length > 0 && bidsIn === scope.trades.length, n: 3, title: "Upload your bid", text: "Your price and how many working days you need.", href: "/contractor/bids", btn: "Upload bid" },
              ];
              return (
                <div style={{ display: "grid", gap: 10 }}>
                  {steps.map((s) => (
                    <div key={s.n} style={{ ...big, flexWrap: "wrap", background: s.done ? "var(--color-accent-100, #EEF2E6)" : "var(--color-surface, #fff)" }}>
                      {s.done ? <CheckCircle2 size={30} color="#2D5016" /> : <Circle size={30} style={{ opacity: 0.4 }} />}
                      <div style={{ flex: 1, minWidth: 180 }}><strong style={{ fontSize: 18 }}>{s.n}. {s.title}</strong><div className="card-meta" style={{ fontSize: 14 }}>{s.text}</div></div>
                      <a href={s.href} style={bigBtn}>{s.btn}</a>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          <Link href="/contractor/messages" style={big}><MessageSquare size={24} /> <span><strong>Have a question?</strong> <span className="card-meta" style={{ fontSize: 15 }}>Send the owner a message</span></span></Link>

          {plans}
          {extras}
          <details className="card"><summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 17 }}>Bid another trade</summary><div style={{ marginTop: 10 }}><ContractorTradesCard /></div></details>
          {location}
        </div>
      )}

      {zoom && (
        <div onClick={() => setZoom(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 80, padding: 24, flexDirection: "column", gap: 10 }}>
          <button onClick={() => setZoom(null)} style={{ position: "absolute", top: 16, right: 16, color: "#fff", background: "none", border: 0 }} aria-label="Close"><X size={30} /></button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom.url} alt={zoom.caption} style={{ maxWidth: "92vw", maxHeight: "82vh", objectFit: "contain" }} />
          {zoom.caption && <div style={{ color: "#fff", fontSize: 15 }}>{zoom.caption}</div>}
        </div>
      )}
    </PortalShell>
  );
}
