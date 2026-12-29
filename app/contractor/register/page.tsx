"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import TradeSelector from "@/app/components/admin/TradeSelector";

const serif = { fontFamily: '"Cormorant Garamond", "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif' };
const field: React.CSSProperties = { width: "100%", padding: "11px 14px", borderRadius: 8, border: "1px solid #D9D3C7", background: "#fff", color: "#1F1F1F", fontSize: 15 };
const label: React.CSSProperties = { display: "block", fontSize: 12, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: "#4A5A42", marginBottom: 6 };
const hint: React.CSSProperties = { fontSize: 12, color: "#8A8A8A", margin: "4px 0 0" };

export default function ContractorRegisterPage() {
  const router = useRouter();
  const [f, setF] = useState({ email: "", password: "", passwordConfirm: "", companyName: "", contactName: "", phone: "", website: "", licenseNumber: "" });
  const [trades, setTrades] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!f.email.includes("@")) return setError("Please enter a valid email address");
    if (!f.companyName.trim()) return setError("Company name is required");
    if (trades.length === 0) return setError("Please select at least one trade");
    if (f.password.length < 8) return setError("Password must be at least 8 characters");
    if (f.password !== f.passwordConfirm) return setError("Passwords do not match");
    try {
      setLoading(true);
      const r = await fetch("/api/auth/contractor/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: f.email.toLowerCase(), password: f.password, companyName: f.companyName,
          contactName: f.contactName || undefined, phone: f.phone || undefined, website: f.website || undefined,
          licenseNumber: f.licenseNumber || undefined, trades,
        }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || "Registration failed");
      setSuccess(true);
      setTimeout(() => router.push("/contractor/login"), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  }

  const shell = { colorScheme: "light", ["--background" as string]: "#F6F2EA", ["--foreground" as string]: "#1F2A22" } as React.CSSProperties;

  if (success) {
    return (
      <main style={shell} className="min-h-screen bg-[#F6F2EA] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-xl shadow-lg p-8 text-center">
          <CheckCircle2 size={48} color="#2D5016" style={{ margin: "0 auto 12px" }} />
          <h2 style={{ ...serif, fontSize: 30, margin: "0 0 8px", color: "#1F2A22" }}>You&apos;re registered</h2>
          <p style={{ color: "#5A5A5A", margin: 0 }}>After you sign in, upload your certificate of insurance on your Profile page – it&apos;s required before you can bid. Taking you to sign in…</p>
        </div>
      </main>
    );
  }

  return (
    <main style={shell} className="min-h-screen bg-[#F6F2EA]">
      {/* Banner */}
      <div className="relative h-40 sm:h-52 w-full overflow-hidden">
        <Image src="/images/paseo-hero.jpg" alt="" fill priority sizes="100vw" className="object-cover object-[50%_60%]" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/65 to-black/10" />
        <div className="absolute bottom-0 left-0 right-0 px-5 pb-5 sm:px-10 max-w-6xl mx-auto">
          <p style={{ color: "rgba(255,255,255,.8)", margin: 0 }} className="text-[11px] uppercase tracking-[0.3em]">1330 Paseo de Caballo · San Luis Obispo</p>
          <h1 style={{ ...serif, color: "#fff", margin: "4px 0 0", fontWeight: 300 }} className="text-3xl sm:text-5xl">Contractor registration</h1>
        </div>
      </div>

      <form onSubmit={submit} className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-10">
        <p style={{ color: "#5A5A5A", margin: "0 0 20px" }} className="text-sm sm:text-base">
          Create your account to see the plans and specs for your trade and submit bids for the Nemetz Residence.
        </p>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start">
          {/* Company */}
          <section className="bg-white rounded-xl border border-[#E5E1D8] p-5 sm:p-7 space-y-4">
            <h2 style={{ ...serif, fontSize: 24, margin: 0, color: "#1F2A22" }}>Your company</h2>
            <div><label style={label}>Company name *</label><input style={field} value={f.companyName} onChange={set("companyName")} autoComplete="organization" required disabled={loading} /></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label style={label}>Contact name</label><input style={field} value={f.contactName} onChange={set("contactName")} autoComplete="name" disabled={loading} /></div>
              <div><label style={label}>Phone</label><input style={field} type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" inputMode="tel" disabled={loading} /></div>
            </div>
            <div><label style={label}>Email *</label><input style={field} type="email" value={f.email} onChange={set("email")} autoComplete="email" required disabled={loading} /></div>
            <div><label style={label}>Website</label><input style={field} value={f.website} onChange={set("website")} placeholder="yourcompany.com" inputMode="url" disabled={loading} /><p style={hint}>We pull your logo and company details from your website.</p></div>
            <div><label style={label}>CSLB license #</label><input style={field} value={f.licenseNumber} onChange={set("licenseNumber")} inputMode="numeric" placeholder="e.g. 1012345" disabled={loading} /></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label style={label}>Password *</label><input style={field} type="password" value={f.password} onChange={set("password")} autoComplete="new-password" required disabled={loading} /><p style={hint}>At least 8 characters</p></div>
              <div><label style={label}>Confirm password *</label><input style={field} type="password" value={f.passwordConfirm} onChange={set("passwordConfirm")} autoComplete="new-password" required disabled={loading} /></div>
            </div>
          </section>

          {/* Trades */}
          <section className="bg-white rounded-xl border border-[#E5E1D8] p-5 sm:p-7">
            <h2 style={{ ...serif, fontSize: 24, margin: "0 0 4px", color: "#1F2A22" }}>Trades you bid *</h2>
            <p style={{ ...hint, fontSize: 13, margin: "0 0 14px" }}>Pick every trade you want to bid. You&apos;ll see the plans, specs and bid form for each one. You can add more later from your portal.</p>
            <TradeSelector selectedTradeIds={trades} onTradesChange={setTrades} />
          </section>
        </div>

        {/* Submit bar – sticks to the bottom on phones */}
        <div className="sticky bottom-0 mt-6 -mx-4 sm:mx-0 bg-[#F6F2EA]/95 backdrop-blur px-4 sm:px-0 py-4 border-t border-[#E5E1D8] sm:border-0">
          {error && (
            <div className="mb-3 flex gap-2 items-start rounded-lg border border-[#8B3A3A]/40 bg-[#8B3A3A]/5 p-3">
              <AlertCircle size={18} color="#8B3A3A" style={{ flexShrink: 0, marginTop: 1 }} />
              <p style={{ color: "#8B3A3A", margin: 0, fontSize: 14 }}>{error}</p>
            </div>
          )}
          <div className="flex flex-col-reverse sm:flex-row gap-3 sm:items-center sm:justify-between">
            <p style={{ color: "#5A5A5A", margin: 0, fontSize: 14 }}>
              Already registered? <Link href="/contractor/login" className="font-medium text-[#2D5016] hover:underline">Sign in</Link>
            </p>
            <button type="submit" disabled={loading} className="w-full sm:w-auto rounded-lg bg-[#2D5016] hover:bg-[#1F3810] disabled:opacity-60 text-white font-semibold px-8 py-3">
              {loading ? "Creating account…" : `Create account${trades.length ? ` · ${trades.length} trade${trades.length > 1 ? "s" : ""}` : ""}`}
            </button>
          </div>
        </div>
      </form>
    </main>
  );
}
