"use client";

import { useState } from "react";
import { authFetch } from "@/lib/authFetch";
import { toast } from "@/lib/toast";

// Account settings: change your own password.
export default function AccountPage() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirm) {
      toast.error("Passwords don't match", "Type the new password the same way twice.");
      return;
    }
    setSaving(true);
    try {
      const res = await authFetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not change password");
      toast.success("Password changed", "Use the new password next time you sign in.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
    } catch (err) {
      toast.error("Error", err instanceof Error ? err.message : "Could not change password");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: 420 }}>
      <h2 style={{ marginBottom: 16 }}>Account</h2>
      <form onSubmit={submit} className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <h3 style={{ margin: 0 }}>Change password</h3>
        <label style={{ fontSize: 13, fontWeight: 600 }}>
          Current password
          <input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required style={{ width: "100%", marginTop: 6 }} />
        </label>
        <label style={{ fontSize: 13, fontWeight: 600 }}>
          New password (10+ characters)
          <input type="password" autoComplete="new-password" minLength={10} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required style={{ width: "100%", marginTop: 6 }} />
        </label>
        <label style={{ fontSize: 13, fontWeight: 600 }}>
          Confirm new password
          <input type="password" autoComplete="new-password" minLength={10} value={confirm} onChange={(e) => setConfirm(e.target.value)} required style={{ width: "100%", marginTop: 6 }} />
        </label>
        <button type="submit" className="btn btn-primary" disabled={saving} style={{ justifyContent: "center" }}>
          {saving ? "Saving..." : "Change password"}
        </button>
      </form>
    </div>
  );
}
