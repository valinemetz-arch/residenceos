"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/authFetch";
import { getAccessibleBlobUrl } from "@/lib/blob-url";

type Flag = { level: "red" | "yellow" | "green"; text: string };
type App = { id: string; number: number; status: string; isRetention: boolean; netAmount: number; workValue: number; retentionAmount: number; verifiedPercent: number | null; claimedPercent: number | null; paidAt: string | null; invoiceUrl: string | null; contractor: { companyName: string }; trade: { name: string } | null; draw: { id: string } | null; waivers: { type: string; status: string; fileUrl: string | null; amount: number }[]; check: { flags: Flag[]; summary: Record<string, number> } };
type Draw = { id: string; number: number; name: string; percent: number; amount: number | null; criteria: string | null; status: string; fundedAmount: number | null; trades: string[] };

const money = (n: number | null | undefined) => (n ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const W: Record<string, string> = { conditional_progress: "Cond. progress", unconditional_progress: "Uncond. progress", conditional_final: "Cond. final", unconditional_final: "Uncond. final" };

// Lender view: release schedule, the sub payment requests in each draw, and the controller checks behind them.
export default function DrawsTab() {
  const [draws, setDraws] = useState<Draw[]>([]);
  const [apps, setApps] = useState<App[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => {
    Promise.all([authFetch("/api/draws").then((r) => r.json()), authFetch("/api/pay-apps").then((r) => r.json())])
      .then(([d, a]) => { setDraws(d.data || []); setApps(a.data || []); })
      .catch(() => setErr("Could not load draws"));
  }, []);
  if (err) return <p className="text-sm text-[#8B3A3A]">{err}</p>;
  return (
    <div className="space-y-5">
      <p className="text-sm text-[#5A5A5A]">Stage-draw release schedule. Each draw lists the subcontractor payment requests it funds, the owner&apos;s on-site verification, retention held, and the California statutory lien releases (conditional with each request; unconditional on file before any further payment).</p>
      {draws.map((d) => {
        const inDraw = apps.filter((a) => a.draw?.id === d.id && a.status !== "rejected");
        const total = inDraw.reduce((s, a) => s + a.netAmount, 0);
        return (
          <div key={d.id} className="bg-white rounded-xl border border-[#E5E1D8] p-5">
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <h3 className="font-semibold text-[#1F2A30]">Draw {d.number} – {d.name}</h3>
                <p className="text-xs text-[#5A5A5A] mt-1">{d.trades.join(" · ")}</p>
                {d.criteria && <p className="text-xs italic text-[#8B6F47] mt-1">Inspection: {d.criteria}</p>}
              </div>
              <div className="text-right text-sm">
                <div className="font-semibold">{d.percent}% {d.amount ? `· ${money(d.amount)}` : ""}</div>
                <div className="text-xs uppercase tracking-wide text-[#8B6F47]">{d.status}</div>
                <div className="text-xs text-[#5A5A5A]">Sub requests {money(total)}</div>
              </div>
            </div>
            {inDraw.length > 0 && (
              <table className="w-full text-xs mt-3">
                <thead><tr className="text-left text-[#5A5A5A]"><th className="py-1">Subcontractor</th><th>Work / retention / net</th><th>Verified</th><th>Lien releases</th><th>Checks</th><th>Status</th></tr></thead>
                <tbody>
                  {inDraw.map((a) => {
                    const red = a.check.flags.filter((f) => f.level === "red").length;
                    const yel = a.check.flags.filter((f) => f.level === "yellow").length;
                    return (
                      <tr key={a.id} className="border-t border-[#EEE]">
                        <td className="py-1.5">{a.contractor.companyName}<div className="text-[#5A5A5A]">{a.trade?.name} · #{a.number}{a.isRetention ? " retention" : ""}{a.invoiceUrl && <> · <a href={getAccessibleBlobUrl(a.invoiceUrl)} target="_blank" rel="noreferrer" className="underline">invoice</a></>}</div></td>
                        <td>{money(a.workValue)} / {money(a.retentionAmount)} / <b>{money(a.netAmount)}</b><div className="text-[#5A5A5A]">{a.check.summary.billedPct}% of {money(a.check.summary.contractSum)} billed</div></td>
                        <td>{a.verifiedPercent != null ? `${a.verifiedPercent}%` : "not yet"}</td>
                        <td>{a.waivers.map((w, i) => <div key={i}>{W[w.type]}: {w.status}{w.fileUrl && <> · <a href={getAccessibleBlobUrl(w.fileUrl)} target="_blank" rel="noreferrer" className="underline">view</a></>}</div>)}</td>
                        <td>{red ? <span className="text-[#a03a2c]">{red} red</span> : <span className="text-[#3a7d44]">clear</span>}{yel ? <span className="text-[#b8742a]"> · {yel} notes</span> : ""}</td>
                        <td>{a.status}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
    </div>
  );
}
