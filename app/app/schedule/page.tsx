"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { authFetch } from "@/lib/authFetch";

type Row = { tradeId: string; trade: string; sequence: number; expectedStart: string | null; source: string; contractor: string | null; workingDays: number | null; start: string | null; end: string | null; bidCount: number };
const fmt = (s: string | null) => (s ? new Date(s + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—");

// Build schedule assembled from bids: trade start (expected month or after the previous trade) + the sub's quoted working days.
export default function SchedulePage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [finish, setFinish] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  useEffect(() => {
    authFetch("/api/admin/schedule").then((r) => r.json()).then((d) => {
      if (!d.success) return;
      setRows(d.data.rows); setFinish(d.data.projectedFinish); setTarget(d.data.targetFinish);
    });
  }, []);
  if (!rows) return <div style={{ padding: 40, display: "flex", justifyContent: "center" }}><Loader2 className="animate-spin" /></div>;

  const dated = rows.filter((r) => r.start && r.end);
  const t0 = dated.length ? Math.min(...dated.map((r) => +new Date(r.start!))) : 0;
  const t1 = dated.length ? Math.max(...dated.map((r) => +new Date(r.end!))) : 1;
  const span = Math.max(1, t1 - t0);
  const color = (s: string) => (s === "awarded" ? "var(--color-primary, #2D5016)" : "#B8A47A");

  return (
    <div className="classical" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div>
        <h1 style={{ margin: 0 }}>Build Schedule</h1>
        <p className="card-meta" style={{ marginTop: 4 }}>
          Built from the bids: each trade starts at its expected start (set on <Link href="/app/portal-setup">Bid Portal Setup</Link>) or right after the trade before it, and runs for the working days the sub quoted. Awarded bids are solid; trades not yet awarded use the low bid until you award.
        </p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
        <div className="card"><div className="card-kicker">Projected finish</div><div className="card-title" style={{ fontSize: 22 }}>{fmt(finish)}</div></div>
        <div className="card"><div className="card-kicker">Target completion</div><div className="card-title" style={{ fontSize: 22 }}>{fmt(target ? target.slice(0, 10) : null)}</div></div>
        <div className="card"><div className="card-kicker">Trades with a duration</div><div className="card-title" style={{ fontSize: 22 }}>{dated.length} / {rows.length}</div></div>
      </div>
      <div className="card" style={{ overflowX: "auto" }}>
        <table className="table" style={{ minWidth: 900 }}>
          <thead><tr><th>#</th><th>Trade</th><th>Contractor</th><th style={{ textAlign: "right" }}>Work days</th><th>Start</th><th>Finish</th><th style={{ width: "34%" }}>Timeline</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.tradeId}>
                <td className="card-meta">{r.sequence}</td>
                <td><div style={{ fontWeight: 600 }}>{r.trade}</div><div className="card-meta" style={{ fontSize: 11 }}>{r.expectedStart ? `Expected ${r.expectedStart}` : "No expected start"}</div></td>
                <td>{r.contractor || <span className="card-meta">{r.bidCount ? "—" : "No bid yet"}</span>}<div className="card-meta" style={{ fontSize: 11 }}>{r.source}</div></td>
                <td style={{ textAlign: "right" }}>{r.workingDays ?? "—"}</td>
                <td style={{ whiteSpace: "nowrap" }}>{fmt(r.start)}</td>
                <td style={{ whiteSpace: "nowrap" }}>{fmt(r.end)}</td>
                <td>
                  {r.start && r.end ? (
                    <div style={{ position: "relative", height: 14, background: "var(--color-neutral-100, #f2efe8)", borderRadius: 4 }}>
                      <div title={`${fmt(r.start)} – ${fmt(r.end)}`} style={{ position: "absolute", top: 0, bottom: 0, borderRadius: 4, background: color(r.source), left: `${((+new Date(r.start) - t0) / span) * 100}%`, width: `${Math.max(1, ((+new Date(r.end) - +new Date(r.start)) / span) * 100)}%` }} />
                    </div>
                  ) : <span className="card-meta" style={{ fontSize: 12 }}>{r.workingDays ? "Needs a start date" : "Needs working days from a bid"}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
