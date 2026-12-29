"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { Loader2, Trash2, Upload } from "lucide-react";
import { authFetch } from "@/lib/authFetch";
import { toast } from "@/lib/toast";
import { getAccessibleBlobUrl } from "@/lib/blob-url";

type Trade = { id: string; name: string; expectedStart: string | null; sequence: number | null; drawStage: number | null };
type Img = { id: string; url: string; caption: string | null; tradeRefId: string };
type Proj = { id: string; name: string; address: string | null; description: string | null; bidDueDate: string | null; startDate: string | null; endDate: string | null; timelineNotes: string | null };

// Trades that get reference images by default (others can be added from the picker).
const IMAGE_TRADES = /cabinet|finish carpentry|tile|countertop|stone|landscape|flooring|drywall/i;
const day = (s: string | null) => (s ? s.slice(0, 10) : "");

export default function PortalSetupPage() {
  const [proj, setProj] = useState<Proj | null>(null);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [images, setImages] = useState<Img[]>([]);
  const [saving, setSaving] = useState(false);
  const [extraTrades, setExtraTrades] = useState<string[]>([]);
  const [busyTrade, setBusyTrade] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadFor, setUploadFor] = useState<string | null>(null);

  const load = () =>
    authFetch("/api/admin/portal-settings").then((r) => r.json()).then((d) => {
      if (!d.success) return;
      setProj(d.data.project);
      setTrades(d.data.trades);
      setImages(d.data.images);
    });
  useEffect(() => { load(); }, []);

  const imageTrades = useMemo(() => trades.filter((t) => IMAGE_TRADES.test(t.name) || extraTrades.includes(t.id) || images.some((i) => i.tradeRefId === t.id)), [trades, extraTrades, images]);

  const save = async () => {
    setSaving(true);
    const r = await authFetch("/api/admin/portal-settings", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project: proj, trades: trades.map((t) => ({ id: t.id, expectedStart: t.expectedStart })) }),
    });
    setSaving(false);
    if (r.ok) toast.success("Saved", "Contractors will see the updated project info and trade start dates.");
    else toast.error("Error", "Could not save");
  };

  const onFiles = async (files: FileList | null) => {
    if (!files || !uploadFor) return;
    setBusyTrade(uploadFor);
    try {
      for (const f of Array.from(files)) {
        const safe = f.name.replace(/[^\w.\-]/g, "_");
        const blob = await upload(`uploads/document/trade-refs/${uploadFor}/${Date.now()}-${safe}`, f, { access: "private", handleUploadUrl: "/api/upload/client", contentType: f.type || undefined });
        await authFetch("/api/admin/trade-images", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tradeId: uploadFor, url: blob.url, caption: f.name.replace(/\.[^.]+$/, "") }) });
      }
      toast.success("Uploaded", "Images are now visible to that trade on the contractor portal.");
      await load();
    } catch {
      toast.error("Upload failed", "Try a JPG, PNG or WebP image.");
    } finally {
      setBusyTrade(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const remove = async (id: string) => {
    if (!confirm("Remove this reference image from the contractor portal?")) return;
    await authFetch("/api/admin/trade-images", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    setImages((x) => x.filter((i) => i.id !== id));
  };
  const caption = async (id: string, c: string) => {
    await authFetch("/api/admin/trade-images", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, caption: c }) });
  };

  if (!proj) return <div style={{ padding: 40, display: "flex", justifyContent: "center" }}><Loader2 className="animate-spin" /></div>;
  const set = (k: keyof Proj, v: string) => setProj({ ...proj, [k]: v });

  return (
    <div className="classical" style={{ display: "flex", flexDirection: "column", gap: 22, maxWidth: 1100 }}>
      <div>
        <h1 style={{ margin: 0 }}>Bid Portal Setup</h1>
        <p className="card-meta" style={{ marginTop: 4 }}>What contractors see when they sign in: project summary, location, bid deadline, build timeline, when their trade starts, and reference images for their trade.</p>
      </div>

      <div className="card">
        <h2 style={{ marginBottom: 12 }}>Project &amp; bid deadline</h2>
        <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
          <label style={{ gridColumn: "1 / -1" }}><div className="card-kicker">Address (map pin)</div><input style={{ width: "100%" }} value={proj.address || ""} onChange={(e) => set("address", e.target.value)} /></label>
          <label style={{ gridColumn: "1 / -1" }}><div className="card-kicker">Brief description of the project &amp; location</div><textarea rows={4} style={{ width: "100%" }} value={proj.description || ""} onChange={(e) => set("description", e.target.value)} /></label>
          <label><div className="card-kicker">Bids due</div><input type="date" style={{ width: "100%" }} value={day(proj.bidDueDate)} onChange={(e) => set("bidDueDate", e.target.value)} /></label>
          <label><div className="card-kicker">Construction start</div><input type="date" style={{ width: "100%" }} value={day(proj.startDate)} onChange={(e) => set("startDate", e.target.value)} /></label>
          <label><div className="card-kicker">Target completion</div><input type="date" style={{ width: "100%" }} value={day(proj.endDate)} onChange={(e) => set("endDate", e.target.value)} /></label>
          <label style={{ gridColumn: "1 / -1" }}><div className="card-kicker">Build timeline notes (shown to bidders)</div><textarea rows={3} style={{ width: "100%" }} placeholder="e.g. Grading and septic spring 2027, framing May 2027, dry-in by August, move-in mid-2028." value={proj.timelineNotes || ""} onChange={(e) => set("timelineNotes", e.target.value)} /></label>
        </div>
      </div>

      <div className="card">
        <h2 style={{ marginBottom: 4 }}>Expected start by trade</h2>
        <p className="card-meta" style={{ marginBottom: 12 }}>Shown to each trade on their portal and bid form (e.g. &ldquo;May 2027&rdquo;). Subs quote how many working days they need in their bid; the Build Schedule uses both.</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "6px 20px" }}>
          {trades.filter((t) => t.sequence != null).map((t) => (
            <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 0", borderBottom: "1px solid var(--color-divider)" }}>
              <span style={{ flex: 1, fontSize: 14 }}>{t.sequence}. {t.name}</span>
              <input style={{ width: 130 }} placeholder="May 2027" value={t.expectedStart || ""} onChange={(e) => setTrades((ts) => ts.map((x) => (x.id === t.id ? { ...x, expectedStart: e.target.value } : x)))} />
            </div>
          ))}
        </div>
      </div>

      <div style={{ position: "sticky", bottom: 12, zIndex: 5 }}>
        <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>{saving && <Loader2 size={15} className="animate-spin" />} Save project info &amp; trade starts</button>
      </div>

      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
          <div>
            <h2 style={{ margin: 0 }}>Reference images by trade</h2>
            <p className="card-meta" style={{ margin: "4px 0 0" }}>Only these images (plus the house renderings) are shown to subs – each trade sees only its own.</p>
          </div>
          <select value="" onChange={(e) => e.target.value && setExtraTrades((x) => [...x, e.target.value])}>
            <option value="">+ Add another trade…</option>
            {trades.filter((t) => !imageTrades.includes(t)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => onFiles(e.target.files)} />
        {imageTrades.map((t) => {
          const imgs = images.filter((i) => i.tradeRefId === t.id);
          return (
            <div key={t.id} style={{ borderTop: "1px solid var(--color-divider)", padding: "14px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <strong>{t.name} <span className="card-meta" style={{ fontWeight: 400 }}>· {imgs.length} image{imgs.length === 1 ? "" : "s"}</span></strong>
                <button type="button" className="btn btn-secondary" disabled={busyTrade === t.id} onClick={() => { setUploadFor(t.id); fileRef.current?.click(); }}>
                  {busyTrade === t.id ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload images
                </button>
              </div>
              {imgs.length > 0 && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
                  {imgs.map((i) => (
                    <div key={i.id} style={{ position: "relative" }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={getAccessibleBlobUrl(i.url)} alt={i.caption || ""} style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 6 }} />
                      <input defaultValue={i.caption || ""} onBlur={(e) => caption(i.id, e.target.value)} placeholder="Caption" style={{ width: "100%", fontSize: 12, marginTop: 4 }} />
                      <button type="button" onClick={() => remove(i.id)} aria-label="Remove" style={{ position: "absolute", top: 6, right: 6, background: "rgba(0,0,0,.6)", color: "#fff", border: 0, borderRadius: 6, padding: 5, display: "flex" }}><Trash2 size={14} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
