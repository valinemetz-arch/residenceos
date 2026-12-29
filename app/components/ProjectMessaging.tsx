"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { authFetch } from "@/lib/authFetch";

interface Message {
  id: string;
  projectId: string;
  contractorId?: string;
  senderType: "contractor" | "owner";
  senderName?: string;
  message: string;
  createdAt: string;
  contractor?: { companyName: string };
}

interface ProjectMessagingProps {
  projectId: string;
  /** Whose "sent" bubbles render right-aligned. Defaults to "contractor" to
   * match the original contractor bid-page usage. */
  viewerType?: "contractor" | "owner";
  /** Scopes the thread to one contractor's private conversation with the GC. */
  contractorId?: string;
  /** Homeowners can read every thread but not post (per the design handoff). */
  readOnly?: boolean;
  /** Shown above the box so the sender knows who gets the message. */
  recipientLabel?: string;
}

export default function ProjectMessaging({
  projectId,
  viewerType = "contractor",
  contractorId,
  readOnly = false,
  recipientLabel,
}: ProjectMessagingProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [newMessage, setNewMessage] = useState("");

  useEffect(() => {
    loadMessages();
    // Poll for new messages every 3 seconds
    const interval = setInterval(loadMessages, 3000);
    return () => clearInterval(interval);
  }, [projectId, contractorId]);

  const loadMessages = async () => {
    try {
      const params = new URLSearchParams({ projectId });
      if (contractorId) params.set("contractorId", contractorId);
      const response = await fetch(`/api/messages?${params}`);
      if (response.ok) {
        const data = await response.json();
        const all: Message[] = data.data || [];
        // Owner view of one sub's thread: only that sub's messages and replies to them.
        setMessages(viewerType === "owner" && contractorId ? all.filter((m) => m.contractorId === contractorId) : all);
      }
    } catch (error) {
      console.error("Failed to load messages:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim()) return;

    try {
      setSending(true);
      const send = viewerType === "owner" ? authFetch : fetch;
      const response = await send("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          message: newMessage,
          ...(viewerType === "owner" && contractorId ? { contractorId } : {}),
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to send message");
      }

      setNewMessage("");
      await loadMessages();
    } catch (error) {
      toast.error("Error", error instanceof Error ? error.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="classical" style={{ maxWidth: 640, display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ flex: 1, overflow: "auto", display: "flex", flexDirection: "column", gap: 12, marginBottom: 14 }}>
        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", padding: "32px 0" }}>
            <Loader2 className="animate-spin" size={24} />
          </div>
        ) : messages.length === 0 ? (
          <p className="card-meta" style={{ textAlign: "center", padding: "32px 0" }}>
            No messages yet.
          </p>
        ) : (
          messages.map((msg) => {
            const mine = msg.senderType === viewerType;
            return (
              <div key={msg.id} style={{ display: "flex", justifyContent: mine ? "flex-end" : "flex-start" }}>
                <div
                  style={{
                    maxWidth: "78%",
                    border: `1px solid ${mine ? "var(--color-accent-500)" : "var(--color-divider)"}`,
                    borderRadius: "var(--radius-md)",
                    padding: "10px 14px",
                    background: mine ? "var(--color-accent-100)" : "var(--color-neutral-100)",
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 600, color: "var(--color-accent-700)", marginBottom: 3 }}>
                    {msg.senderName || (msg.senderType === "contractor" ? msg.contractor?.companyName : "Owner") || "Unknown"}
                  </div>
                  <div style={{ fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{msg.message}</div>
                  <div style={{ fontSize: 11, color: "var(--color-neutral-600)", marginTop: 4 }}>
                    {new Date(msg.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div style={{ borderTop: "1px solid var(--color-divider)", paddingTop: 14 }}>
        {readOnly ? (
          <p style={{ margin: 0, fontSize: 13, color: "var(--color-neutral-700)" }}>
            You have view-only access to this thread.
          </p>
        ) : (
          <form onSubmit={handleSendMessage} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>
              To: {recipientLabel || (viewerType === "owner" ? "this contractor" : "Vali Nemetz (Owner)")}
              <span className="card-meta" style={{ fontWeight: 400 }}> · private – {viewerType === "owner" ? "only this contractor sees it; they get an email" : "only you and the owner see it; she gets an email and you're emailed when she replies"}</span>
            </div>
            <textarea
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement)?.requestSubmit(); } }}
              placeholder={viewerType === "owner" ? "Write your reply…" : "Type your question for the owner…"}
              rows={4}
              style={{ width: "100%", minHeight: 110, padding: "12px 14px", fontSize: 15, lineHeight: 1.5, border: "2px solid var(--color-accent-500, #8BA06A)", borderRadius: 10, resize: "vertical", background: "var(--background, #fff)", color: "var(--foreground, #1F1F1F)" }}
            />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span className="card-meta" style={{ fontSize: 12 }}>Ctrl/⌘ + Enter to send</span>
              <button type="submit" className="btn btn-primary" disabled={sending || !newMessage.trim()} style={{ minWidth: 120, justifyContent: "center" }}>
                {sending ? <Loader2 size={16} className="animate-spin" /> : "Send message"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
