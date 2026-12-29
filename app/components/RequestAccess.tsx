"use client";

import { useState } from "react";

// "Contact Vali Nemetz for access" – sends the request to the owner by email without exposing her address.
export default function RequestAccess({ role }: { role: string }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", email: "", phone: "", company: "", message: "" });
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const input: React.CSSProperties = { width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #D9D3C7", background: "#fff", color: "#1F1F1F", fontSize: 14 };

  if (!open)
    return (
      <>Need access?{" "}
        <button type="button" onClick={() => setOpen(true)} className="font-medium text-[#2D5016] hover:underline" style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }}>
          Contact Vali Nemetz
        </button>
      </>
    );
  if (state === "sent") return <span style={{ color: "#2D5016" }}>Thanks – your request was sent to Vali Nemetz. You&apos;ll get an email invitation once access is set up.</span>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    const r = await fetch("/api/access-request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, role }) }).catch(() => null);
    setState(r?.ok ? "sent" : "error");
  };
  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 8, textAlign: "left", marginTop: 4 }}>
      <div style={{ fontWeight: 600, color: "#1F2A22" }}>Request access from Vali Nemetz</div>
      <input style={input} placeholder="Your name *" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <input style={input} type="email" placeholder="Email *" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <input style={input} type="tel" placeholder="Phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
      <input style={input} placeholder="Company / role (e.g. lender, designer, family)" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} />
      <textarea style={{ ...input, minHeight: 70 }} placeholder="What do you need access for?" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
      {state === "error" && <span style={{ color: "#8B3A3A" }}>Couldn&apos;t send – please try again.</span>}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="submit" disabled={state === "sending"} className="rounded-md bg-[#2D5016] px-4 py-2 text-white font-semibold">{state === "sending" ? "Sending…" : "Send request"}</button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-md border border-[#D9D3C7] px-4 py-2" style={{ color: "#1F2A22", background: "#fff" }}>Cancel</button>
      </div>
    </form>
  );
}
