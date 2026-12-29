"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Circle, Search } from "lucide-react";

interface Trade {
  id: string;
  name: string;
  sequence?: number | null;
  drawStage?: number | null;
}

interface TradeSelectorProps {
  selectedTradeIds: string[];
  onTradesChange: (tradeIds: string[]) => void;
}

// Construction phases (same stages as the loan draw schedule) so subs find their trade fast.
const PHASES: Record<number, string> = {
  0: "Site work",
  1: "Foundation",
  2: "Framing & dry-in",
  3: "Rough-ins",
  4: "Close-in & interiors",
  5: "Finishes & exterior",
  6: "Landscape & completion",
};

export default function TradeSelector({ selectedTradeIds, onTradesChange }: TradeSelectorProps) {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    fetch("/api/trades")
      .then((r) => {
        if (!r.ok) throw new Error("Failed to load trades");
        return r.json();
      })
      .then((d) => setTrades(d.trades || []))
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load trades"))
      .finally(() => setLoading(false));
  }, []);

  const groups = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = trades.filter((t) => !term || t.name.toLowerCase().includes(term));
    const g = new Map<string, Trade[]>();
    for (const t of list) {
      const key = t.name === "General Contractor" ? "General contractor (whole project)" : t.drawStage != null ? PHASES[t.drawStage] || "Other" : "Other";
      if (!g.has(key)) g.set(key, []);
      g.get(key)!.push(t);
    }
    return [...g.entries()];
  }, [trades, q]);

  const toggle = (id: string) =>
    onTradesChange(selectedTradeIds.includes(id) ? selectedTradeIds.filter((x) => x !== id) : [...selectedTradeIds, id]);

  if (loading) return <div style={{ color: "#5A5A5A", fontSize: 14 }}>Loading trades…</div>;
  if (error) return <div style={{ color: "#8B3A3A", fontSize: 14 }}>{error}</div>;

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <div style={{ position: "relative", flex: "1 1 240px", maxWidth: 420 }}>
          <Search size={16} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#8A8A8A" }} />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search trades (e.g. plumbing, tile, roofing)"
            aria-label="Search trades"
            style={{ width: "100%", padding: "10px 12px 10px 36px", borderRadius: 8, border: "1px solid #D9D3C7", background: "#fff", color: "#1F1F1F", fontSize: 15 }}
          />
        </div>
        <span style={{ fontSize: 13, color: "#8B6F47", fontWeight: 600 }}>
          {selectedTradeIds.length} selected
        </span>
      </div>

      {groups.length === 0 && <p style={{ fontSize: 14, color: "#5A5A5A" }}>No trades match “{q}”.</p>}

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {groups.map(([label, list]) => (
          <section key={label}>
            <div style={{ fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase", color: "#8B6F47", fontWeight: 600, marginBottom: 8 }}>{label}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 8 }}>
              {list.map((t) => {
                const on = selectedTradeIds.includes(t.id);
                return (
                  <button
                    type="button"
                    key={t.id}
                    onClick={() => toggle(t.id)}
                    aria-pressed={on}
                    style={{
                      display: "flex", alignItems: "center", gap: 10, textAlign: "left", minHeight: 48,
                      padding: "10px 12px", borderRadius: 10, cursor: "pointer", fontSize: 14, fontWeight: 500,
                      border: on ? "2px solid #2D5016" : "1px solid #D9D3C7",
                      background: on ? "#EEF3E8" : "#fff", color: "#1F2A22",
                    }}
                  >
                    {on ? <CheckCircle2 size={20} color="#2D5016" style={{ flexShrink: 0 }} /> : <Circle size={20} color="#A39E94" style={{ flexShrink: 0 }} />}
                    <span>{t.name}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
