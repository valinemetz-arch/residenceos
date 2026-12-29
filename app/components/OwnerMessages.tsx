"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import ProjectMessaging from "@/app/components/ProjectMessaging";

type Msg = { id: string; contractorId: string | null; senderType: string; senderName: string | null; message: string; createdAt: string; contractor: { companyName: string } | null };

// Owner inbox: one private thread per contractor. Replies go only to the selected contractor (and email them).
export default function OwnerMessages({ projectId }: { projectId: string }) {
  const params = useSearchParams();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [sel, setSel] = useState<string | null>(params.get("c"));

  useEffect(() => {
    const load = () => fetch(`/api/messages?projectId=${projectId}`).then((r) => r.json()).then((d) => setMsgs(d.data || [])).catch(() => {});
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [projectId]);

  const threads = useMemo(() => {
    const m = new Map<string, { id: string; name: string; last: Msg }>();
    for (const x of msgs) {
      if (!x.contractorId) continue;
      const name = x.contractor?.companyName || x.senderName || "Contractor";
      m.set(x.contractorId, { id: x.contractorId, name, last: x });
    }
    return [...m.values()].sort((a, b) => +new Date(b.last.createdAt) - +new Date(a.last.createdAt));
  }, [msgs]);

  useEffect(() => { if (!sel && threads.length) setSel(threads[0].id); }, [threads, sel]);

  return (
    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", height: "100%", minHeight: 0 }}>
      <div style={{ flex: "1 1 220px", maxWidth: 300, display: "flex", flexDirection: "column", gap: 6, overflowY: "auto" }}>
        {threads.length === 0 && <p className="card-meta">No contractor messages yet.</p>}
        {threads.map((t) => (
          <button key={t.id} type="button" onClick={() => setSel(t.id)}
            style={{ textAlign: "left", padding: "10px 12px", borderRadius: 10, cursor: "pointer", color: "inherit",
              border: sel === t.id ? "2px solid var(--color-primary, #2D5016)" : "1px solid var(--color-divider)", background: "transparent" }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{t.name}</div>
            <div className="card-meta" style={{ fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {t.last.senderType === "owner" ? "You: " : ""}{t.last.message}
            </div>
            <div className="card-meta" style={{ fontSize: 11 }}>{new Date(t.last.createdAt).toLocaleString()}</div>
          </button>
        ))}
      </div>
      <div style={{ flex: "3 1 340px", minWidth: 0, minHeight: 360 }}>
        {sel ? <ProjectMessaging key={sel} projectId={projectId} viewerType="owner" contractorId={sel} recipientLabel={threads.find((t) => t.id === sel)?.name} /> : <p className="card-meta">Select a conversation.</p>}
      </div>
    </div>
  );
}
