"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

// Lender sign-in: 1330paseodecaballo.com/lender
export default function LenderLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      const data = await res.json();
      if (!res.ok) throw new Error("Invalid email or password");
      const role = data.data.user.role;
      if (!["lender", "owner", "admin"].includes(role)) throw new Error("This login does not have lender access.");
      localStorage.setItem("token", data.data.token);
      localStorage.setItem("user", JSON.stringify(data.data.user));
      router.push("/lender/portal");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setLoading(false);
    }
  };

  const input = "w-full px-5 py-3 rounded-lg border border-[#D4D9CE] bg-[#FAFAF8] text-[#1F1F1F] focus:outline-none focus:border-[#2D5016] focus:ring-2 focus:ring-[#2D5016]/30";
  return (
    <div className="relative min-h-screen flex items-center justify-center overflow-hidden">
      <Image src="/images/paseo-hero.jpg" alt="Paseo de Caballo" fill priority sizes="100vw" style={{ objectFit: "cover" }} className="brightness-[0.5]" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/30 to-black/10" />
      <div className="relative z-10 w-full max-w-md px-4">
        <div className="bg-[#FAFAF8]/97 backdrop-blur-md rounded-xl shadow-2xl border border-white/20 p-10">
          <div className="flex justify-center mb-2 -mt-2">
            <div className="w-full max-w-[260px] relative aspect-[1536/1024]">
              <Image src="/nemetz-residence-logo.png" alt="Nemetz Residence" fill sizes="260px" priority style={{ objectFit: "contain" }} />
            </div>
          </div>
          <p className="text-center text-xs font-medium text-[#8B6F47] uppercase tracking-widest mb-1">Lender Portal</p>
          <p className="text-center text-xs text-[#5A5A5A] mb-8">Construction loan access – plans, budget, awarded contracts and loan documents</p>
          <form onSubmit={submit} className="space-y-5">
            <div>
              <label className="block text-sm font-semibold text-[#2D5016] mb-2">Email</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} placeholder="you@bank.com" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2D5016] mb-2">Password</label>
              <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
            </div>
            {error && <div className="p-3 bg-[#8B3A3A]/10 border border-[#8B3A3A] text-[#8B3A3A] rounded-lg text-sm">{error}</div>}
            <button type="submit" disabled={loading} className="w-full bg-[#2D5016] hover:bg-[#1F3810] text-white font-semibold py-3 rounded-lg disabled:opacity-50">
              {loading ? "Signing in…" : "Sign In"}
            </button>
          </form>
          <p className="mt-6 text-xs text-center text-[#8A8A8A]">Access is provided by the owner. Need a login? Contact Vali Nemetz.</p>
        </div>
      </div>
    </div>
  );
}
