"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, PenSquare, ArrowLeft, Send } from "lucide-react";
import { authFetch } from "@/lib/authFetch";
import { toast } from "@/lib/toast";

type Msg = {
  id: string; contractorId: string | null; senderType: string; senderName: string | null; message: string; createdAt: string;
  subject: string | null; toType: string | null; toTradeId: string | null; toContractorIds: string[]; parentId: string | null;
  contractor: { companyName: string } | null;
};
type Recip = {
  role: "owner" | "contractor"; awarded?: boolean;
  gc?: { id: string; companyName: string }[];
  trades: { id: string; name: string; contractors: { id: string; companyName: string }[] }[];
};

const OWNER = "Vali Nemetz (Owner)";
const when = (s: string) => {
  const d = new Date(s);
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString([], { month: "short", day: "numeric" });
};

// Email-style inbox for the portal: conversations with subjects, a chosen recipient, and replies.
// Every message is stored here and emailed to the people it's addressed to.
export default function Mailbox({ projectId, viewer, myId }: { projectId: string; viewer: "owner" | "contractor"; myId?: string }) {
  const params = useSearchParams();
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [recip, setRecip] = useState<Recip | null>(null);
  const [open, setOpen] = useState<string | null>(params.get("m"));
  const [composing, setComposing] = useState(false);
  const [to, setTo] = useState(viewer === "contractor" ? "owner" : "");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const f = viewer === "owner" ? authFetch : fetch;

  const load = () => f(`/api/messages?projectId=${projectId}`).then((r) => r.json()).then((d) => d.success && setMsgs(d.data)).catch(() => {});
  useEffect(() => {
    load();
    f("/api/messages/recipients").then((r) => r.json()).then((d) => d.success && setRecip(d.data)).catch(() => {});
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const names = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of recip?.trades || []) for (const c of t.contractors) m.set(c.id, c.companyName);
    for (const g of recip?.gc || []) m.set(g.id, g.companyName);
    for (const x of msgs || []) if (x.contractorId && x.contractor) m.set(x.contractorId, x.contractor.companyName);
    return m;
  }, [recip, msgs]);
  const tradeName = (id: string | null) => recip?.trades.find((t) => t.id === id)?.name;

  const toLine = (m: Msg) => {
    if (m.toType === "all") return "All trades";
    if (m.toType === "trade" && tradeName(m.toTradeId)) return `${tradeName(m.toTradeId)}${m.toContractorIds.length ? " – " + m.toContractorIds.map((i) => names.get(i) || "contractor").join(", ") : ""}`;
    const people = m.toContractorIds.filter((i) => i !== m.contractorId).map((i) => names.get(i) || "contractor");
    if (m.senderType === "contractor") return [OWNER, ...people].join(", ");
    if (people.length) return people.join(", ");
    if (m.contractorId) return names.get(m.contractorId) || "Contractor";
    return "Everyone on the project";
  };
  const fromLine = (m: Msg) => (m.senderType === "owner" ? OWNER : m.contractor?.companyName || m.senderName || "Contractor");

  const convos = useMemo(() => {
    const g = new Map<string, Msg[]>();
    for (const m of msgs || []) {
      const key = m.parentId || (m.subject ? m.id : `legacy-${m.senderType === "owner" && !m.contractorId ? "all" : m.contractorId}`);
      (g.get(key) || g.set(key, []).get(key)!).push(m);
    }
    return [...g.entries()]
      .map(([id, list]) => ({ id, list, first: list[0], last: list[list.length - 1] }))
      .sort((a, b) => +new Date(b.last.createdAt) - +new Date(a.last.createdAt));
  }, [msgs]);
  const current = convos.find((c) => c.id === open || c.list.some((m) => m.id === open));

  const post = async (payload: Record<string, unknown>) => {
    setSending(true);
    try {
      const r = await f("/api/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, ...payload }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || "Not sent");
      toast.success("Sent", "Your message was emailed and saved here.");
      await load();
      return d.data as Msg;
    } catch (e) {
      toast.error("Not sent", e instanceof Error ? e.message : "Try again");
      return null;
    } finally {
      setSending(false);
    }
  };

  const sendNew = async () => {
    if (!to) return toast.error("Choose who it's to", "");
    if (!body.trim()) return toast.error("Write a message", "");
    const [kind, id] = to.split(":");
    const payload: Record<string, unknown> = { subject, message: body, toType: kind };
    if (kind === "trade") payload.toTradeId = id;
    if (kind === "contractor") payload.toContractorId = id;
    const m = await post(payload);
    if (m) { setComposing(false); setSubject(""); setBody(""); setOpen(m.id); }
  };
  const sendReply = async () => {
    if (!current || !reply.trim()) return;
    const first = current.first;
    const m = await post(first.subject || first.parentId ? { parentId: first.parentId || first.id, message: reply } : viewer === "owner" ? { toType: "contractor", toContractorId: first.contractorId, subject: "Re: portal message", message: reply } : { toType: "owner", subject: "Re: portal message", message: reply });
    if (m) setReply("");
  };

  const box: React.CSSProperties = { width: "100%", padding: "12px 14px", fontSize: 15, lineHeight: 1.5, border: "1px solid var(--color-divider)", borderRadius: 8, background: "var(--background, #fff)", color: "var(--foreground, #1F1F1F)" };
  const field = (label: string, el: React.ReactNode) => (
    <label style={{ display: "grid", gridTemplateColumns: "80px 1fr", alignItems: "center", gap: 8, borderBottom: "1px solid var(--color-divider)", paddingBottom: 8 }}>
      <span className="card-meta" style={{ fontSize: 14 }}>{label}</span>{el}
    </label>
  );

  const compose = (
    <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button type="button" className="btn btn-secondary" onClick={() => setComposing(false)}><ArrowLeft size={15} /> Back</button>
        <h2 style={{ margin: 0 }}>New message</h2>
      </div>
      {field("To", (
        <select value={to} onChange={(e) => setTo(e.target.value)} style={{ ...box, padding: "10px 12px" }}>
          {viewer === "contractor" ? (
            <>
              <option value="owner">Vali Nemetz – Owner</option>
              {(recip?.gc || []).length > 0 && <option value="gc">General Contractor – {recip!.gc!.map((g) => g.companyName).join(", ")}</option>}
              {recip?.awarded && recip.trades.length > 0 && (
                <optgroup label="Other trades on the job">
                  {recip.trades.map((t) => <option key={t.id} value={`trade:${t.id}`}>{t.name} – {t.contractors.map((c) => c.companyName).join(", ")}</option>)}
                </optgroup>
              )}
            </>
          ) : (
            <>
              <option value="">Choose…</option>
              <option value="all">All trades (everyone registered)</option>
              <optgroup label="Everyone in a trade">
                {(recip?.trades || []).map((t) => <option key={t.id} value={`trade:${t.id}`}>{t.name} ({t.contractors.length})</option>)}
              </optgroup>
              <optgroup label="One contractor">
                {(recip?.trades || []).flatMap((t) => t.contractors.map((c) => ({ c, t }))).filter((x, i, a) => a.findIndex((y) => y.c.id === x.c.id) === i).map(({ c, t }) => <option key={c.id} value={`contractor:${c.id}`}>{c.companyName} – {t.name}</option>)}
              </optgroup>
            </>
          )}
        </select>
      ))}
      {viewer === "contractor" && !recip?.awarded && <p className="card-meta" style={{ margin: 0, fontSize: 13 }}>Once your bid is awarded you can also message the other trades on the job.</p>}
      {field("Subject", <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="What's this about?" style={box} />)}
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={9} placeholder="Write your message…" style={{ ...box, minHeight: 200, resize: "vertical" }} />
      <div><button type="button" className="btn btn-primary" onClick={sendNew} disabled={sending} style={{ minWidth: 160, justifyContent: "center", fontSize: 16, padding: "12px 20px" }}>{sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Send</button></div>
      <p className="card-meta" style={{ margin: 0, fontSize: 12 }}>Sent by email and saved here with the project.</p>
    </div>
  );

  if (!msgs) return <div style={{ display: "flex", justifyContent: "center", padding: 40 }}><Loader2 className="animate-spin" /></div>;
  if (composing) return compose;

  if (current) {
    return (
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-secondary" onClick={() => setOpen(null)}><ArrowLeft size={15} /> Inbox</button>
          <h2 style={{ margin: 0, flex: 1 }}>{current.first.subject || "Earlier messages"}</h2>
        </div>
        {current.list.map((m) => (
          <div key={m.id} style={{ border: "1px solid var(--color-divider)", borderRadius: 10, padding: "12px 14px", background: (viewer === "owner" ? m.senderType === "owner" : m.contractorId === myId) ? "var(--color-accent-100, #EEF2E6)" : "transparent" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
              <div><strong style={{ fontSize: 14 }}>{fromLine(m)}</strong><div className="card-meta">To: {toLine(m)}</div></div>
              <span className="card-meta">{new Date(m.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
            </div>
            <div style={{ marginTop: 10, fontSize: 15, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{m.message}</div>
          </div>
        ))}
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Reply to everyone on this conversation</div>
          <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={5} placeholder="Write your reply…" style={{ ...box, minHeight: 120, resize: "vertical", border: "2px solid var(--color-accent-500, #8BA06A)" }} />
          <button type="button" className="btn btn-primary" onClick={sendReply} disabled={sending || !reply.trim()} style={{ marginTop: 8, minWidth: 140, justifyContent: "center" }}>{sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Send reply</button>
        </div>
      </div>
    );
  }

  return (
    <div className="card" style={{ padding: 0, overflow: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 16px", borderBottom: "1px solid var(--color-divider)", gap: 10, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0 }}>Inbox</h2>
        <button type="button" className="btn btn-primary" onClick={() => setComposing(true)} style={{ fontSize: 15, padding: "10px 16px" }}><PenSquare size={16} /> New message</button>
      </div>
      {convos.length === 0 && <p className="card-meta" style={{ padding: 16 }}>No messages yet. Use “New message” to {viewer === "owner" ? "write to a contractor, a trade, or all trades" : "ask the owner a question"}.</p>}
      {convos.map((c) => (
        <button key={c.id} type="button" onClick={() => setOpen(c.id)}
          style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "2px 12px", width: "100%", textAlign: "left", padding: "12px 16px", border: 0, borderBottom: "1px solid var(--color-divider)", background: "transparent", color: "inherit", cursor: "pointer" }}>
          <span style={{ fontWeight: 700, fontSize: 14 }}>{fromLine(c.last)}{c.list.length > 1 ? ` (${c.list.length})` : ""}</span>
          <span className="card-meta" style={{ fontSize: 12 }}>{when(c.last.createdAt)}</span>
          <span style={{ fontSize: 14, gridColumn: "1 / -1" }}>{c.first.subject || "Earlier messages"}</span>
          <span className="card-meta" style={{ fontSize: 13, gridColumn: "1 / -1", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>To: {toLine(c.first)} — {c.last.message}</span>
        </button>
      ))}
    </div>
  );
}
