"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "@/lib/toast";
import TradeSelector from "@/app/components/admin/TradeSelector";

// "Your trades" on My Scope / Profile: see current trades and add more without leaving the page.
export default function ContractorTradesCard() {
  const [current, setCurrent] = useState<{ id: string; name: string }[]>([]);
  const [ids, setIds] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = () =>
    fetch("/api/contractor/trades").then((r) => (r.ok ? r.json() : { trades: [] })).then((d) => {
      setCurrent(d.trades || []);
      setIds((d.trades || []).map((t: { id: string }) => t.id));
    });
  useEffect(() => { load(); }, []);

  const save = async () => {
    if (!ids.length) return toast.error("Pick at least one trade", "You need at least one trade to see bid documents.");
    setSaving(true);
    try {
      const r = await fetch("/api/contractor/trades", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tradeIds: ids }) });
      if (!r.ok) throw new Error();
      toast.success("Trades updated", "Your scope now includes the plans and specs for these trades.");
      setEditing(false);
      setTimeout(() => window.location.reload(), 600);
    } catch {
      toast.error("Error", "Could not save your trades");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card" style={{ marginBottom: 22 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div className="card-kicker">Your trades</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {current.map((t) => <span key={t.id} className="tag tag-accent">{t.name}</span>)}
          </div>
        </div>
        {!editing && (
          <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
            <Plus size={15} /> Add or change trades
          </button>
        )}
      </div>
      {editing && (
        <div style={{ marginTop: 16 }}>
          <TradeSelector selectedTradeIds={ids} onTradesChange={setIds} />
          <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
              {saving && <Loader2 size={15} className="animate-spin" />} Save trades
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => { setEditing(false); setIds(current.map((t) => t.id)); }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
