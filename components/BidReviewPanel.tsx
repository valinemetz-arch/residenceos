"use client";

import { useState } from "react";
import { Loader2, RefreshCw, Copy, Mail, AlertTriangle, CheckCircle2 } from "lucide-react";
import { authFetch } from "@/lib/authFetch";
import { toast } from "@/lib/toast";

export interface BidReviewData {
  id: string;
  status: string;
  verdict: string | null;
  summary: string | null;
  flags: { severity: "red" | "yellow"; category: string; item: string; bidSays: string; specRequires: string; reference: string; question: string }[] | null;
  priceNote: string | null;
  emailSubject: string | null;
  emailBody: string | null;
  error: string | null;
  createdAt: string;
}

const VERDICT: Record<string, { label: string; color: string }> = {
  ready: { label: "Ready to award", color: "#3a7d44" },
  clarify: { label: "Clarify before award", color: "#b8742a" },
  serious: { label: "Serious gaps", color: "#b3261e" },
};

export default function BidReviewPanel({ bidId, contractorEmail, initial }: { bidId: string; contractorEmail: string; initial?: BidReviewData | null }) {
  const [review, setReview] = useState<BidReviewData | null | undefined>(initial);
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState(false);

  const run = async () => {
    setRunning(true);
    try {
      const res = await authFetch(`/api/bids/${bidId}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notify: false }) });
      const data = await res.json();
      setReview(data.data);
      setOpen(true);
      if (!data.success) toast.error("Review failed", data.message);
    } catch (e) {
      toast.error("Review failed", e instanceof Error ? e.message : "");
    } finally {
      setRunning(false);
    }
  };

  const copy = async () => {
    if (!review) return;
    await navigator.clipboard.writeText(`Subject: ${review.emailSubject}\n\n${review.emailBody}`);
    toast.success("Copied", "Clarification email copied – paste it into your email.");
  };
  const offline = /@bids\.1330paseodecaballo\.com$/i.test(contractorEmail);
  const mailto = review ? `mailto:${offline ? "" : contractorEmail}?subject=${encodeURIComponent(review.emailSubject || "")}&body=${encodeURIComponent(review.emailBody || "")}` : "#";

  if (!review || review.status === "running") {
    return (
      <div style={{ marginTop: 8, fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}>
        {review?.status === "running" || running ? <><Loader2 size={14} className="animate-spin" /> Checking this bid against the spec…</> : <span className="card-meta">Not reviewed yet.</span>}
        {!running && review?.status !== "running" && <button className="btn btn-secondary" style={{ padding: "2px 10px", fontSize: 12 }} onClick={run}><RefreshCw size={12} /> Review against spec</button>}
      </div>
    );
  }
  if (review.status === "error") {
    return (
      <div style={{ marginTop: 8, fontSize: 13, color: "#b3261e", display: "flex", gap: 8, alignItems: "center" }}>
        Review failed: {review.error}
        <button className="btn btn-secondary" style={{ padding: "2px 10px", fontSize: 12 }} onClick={run} disabled={running}>{running ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} Retry</button>
      </div>
    );
  }
  const flags = review.flags || [];
  const reds = flags.filter((f) => f.severity === "red").length;
  const v = VERDICT[review.verdict || "clarify"] || VERDICT.clarify;
  return (
    <div style={{ marginTop: 10, borderTop: "1px solid var(--color-neutral-200)", paddingTop: 8 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
        <span style={{ color: v.color, fontWeight: 700, display: "inline-flex", gap: 4, alignItems: "center" }}>
          {review.verdict === "ready" ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />} {v.label}
        </span>
        <span>{reds} red · {flags.length - reds} yellow</span>
        <button className="btn btn-secondary" style={{ padding: "2px 10px", fontSize: 12 }} onClick={() => setOpen(!open)}>{open ? "Hide review" : "Show review"}</button>
        <button className="btn btn-secondary" style={{ padding: "2px 10px", fontSize: 12 }} onClick={run} disabled={running}>{running ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} Re-run</button>
        <span className="card-meta">Reviewed {new Date(review.createdAt).toLocaleString()}</span>
      </div>
      {open && (
        <div style={{ marginTop: 8, fontSize: 13 }}>
          <p style={{ margin: "4px 0" }}>{review.summary}</p>
          {review.priceNote && <p className="card-meta" style={{ margin: "4px 0" }}>{review.priceNote}</p>}
          {flags.length > 0 && (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginTop: 6 }}>
                <thead><tr style={{ textAlign: "left", background: "var(--color-neutral-100)" }}><th style={{ padding: 4 }}></th><th style={{ padding: 4 }}>Item</th><th style={{ padding: 4 }}>Bid says</th><th style={{ padding: 4 }}>Spec requires</th><th style={{ padding: 4 }}>Reference</th></tr></thead>
                <tbody>
                  {flags.map((f, i) => (
                    <tr key={i} style={{ borderBottom: "1px solid var(--color-neutral-200)", verticalAlign: "top" }}>
                      <td style={{ padding: 4, fontWeight: 700, color: f.severity === "red" ? "#b3261e" : "#b8742a" }}>{f.severity === "red" ? "RED" : "YELLOW"}</td>
                      <td style={{ padding: 4 }}><strong>{f.item}</strong><div className="card-meta">{f.category}</div></td>
                      <td style={{ padding: 4 }}>{f.bidSays}</td>
                      <td style={{ padding: 4 }}>{f.specRequires}</td>
                      <td style={{ padding: 4 }}>{f.reference}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {review.emailBody && (
            <div style={{ marginTop: 10 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <strong>Clarification email to the sub</strong>
                <button className="btn btn-secondary" style={{ padding: "2px 10px", fontSize: 12 }} onClick={copy}><Copy size={12} /> Copy</button>
                <a className="btn btn-secondary" style={{ padding: "2px 10px", fontSize: 12 }} href={mailto}><Mail size={12} /> Open in email</a>
              </div>
              <p className="card-meta" style={{ margin: "4px 0" }}>Not sent – review it, edit as needed, and send it yourself.{offline ? " This sub was entered offline; add their email address." : ""}</p>
              <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", background: "var(--color-neutral-100)", padding: 10, borderRadius: 6, margin: 0 }}>
                <strong>Subject: {review.emailSubject}</strong>{"\n\n"}{review.emailBody}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
