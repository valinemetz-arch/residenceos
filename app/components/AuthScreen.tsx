"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import RequestAccess from "@/app/components/RequestAccess";
import { useRouter } from "next/navigation";

export type AuthRole = "owner" | "contractor" | "lender";

const HERO_BLUR =
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAANABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCrDrGp3W7bNbuqKST5IBP51Xa+vZOQ8ZUnqYgPbtmqxZ3hSZm2jsI8g/mc1n312Z2DSJuMZCgsxJP1Ncy93RG7l3NCa8uSoYeW3OGwowKKyZJQYVkEaqW7Dt3oq+afRmb5ex//2Q==";

const ROLES: { key: AuthRole; label: string; blurb: string }[] = [
  { key: "owner", label: "Owner & Team", blurb: "Plans, budget, selections and schedule" },
  { key: "contractor", label: "Contractor", blurb: "Bid documents for your trade, bids and agreements" },
  { key: "lender", label: "Lender", blurb: "Plans, budget, awarded contracts and loan documents" },
];

const serif = { fontFamily: '"Cormorant Garamond", "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif' };

export default function AuthScreen({ defaultRole = "owner" }: { defaultRole?: AuthRole }) {
  const router = useRouter();
  const [role, setRole] = useState<AuthRole>(defaultRole);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      if (role === "contractor") {
        const res = await fetch("/api/auth/contractor/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const result = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(result.error || "Invalid email or password");
        window.location.href = "/contractor";
        return;
      }
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) throw new Error("Invalid email or password");
      const data = await res.json();
      const userRole: string = data.data.user.role;
      if (role === "lender" && !["lender", "owner", "admin"].includes(userRole)) {
        throw new Error("This login does not have lender access.");
      }
      localStorage.setItem("token", data.data.token);
      localStorage.setItem("user", JSON.stringify(data.data.user));
      router.push(role === "lender" || userRole === "lender" ? "/lender/portal" : "/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
      setLoading(false);
    }
  };

  const active = ROLES.find((r) => r.key === role)!;
  const input =
    "w-full rounded-md border border-[#D9D3C7] bg-white/80 px-4 py-3 text-[15px] text-[#1F1F1F] placeholder-[#A39E94] transition focus:border-[#2D5016] focus:outline-none focus:ring-2 focus:ring-[#2D5016]/20";

  return (
    <main style={{ colorScheme: "light", ["--background" as string]: "#F6F2EA", ["--foreground" as string]: "#1F2A22" } as React.CSSProperties} className="min-h-screen w-full bg-[#F6F2EA] lg:grid lg:grid-cols-[1fr_460px] xl:grid-cols-[1fr_520px]">
      {/* The home */}
      <section className="relative h-[46vh] min-h-[300px] w-full overflow-hidden lg:h-screen">
        <Image
          src="/images/paseo-hero.jpg"
          alt="Rendering of the Nemetz Residence at dusk, 1330 Paseo de Caballo"
          fill
          priority
          sizes="(min-width: 1024px) calc(100vw - 460px), 100vw"
          placeholder="blur"
          blurDataURL={HERO_BLUR}
          className="object-cover object-[50%_60%] motion-safe:animate-[heroIn_1.6s_ease-out_both]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-10 lg:p-14">
          <p style={{ color: "rgba(255,255,255,.82)", margin: "0 0 8px" }} className="text-[11px] font-medium uppercase tracking-[0.32em]">
            1330 Paseo de Caballo · San Luis Obispo
          </p>
          <h1 style={{ ...serif, color: "#fff", margin: 0, fontWeight: 300 }} className="text-4xl font-light leading-none text-white drop-shadow-sm sm:text-5xl lg:text-6xl">
            Nemetz Residence
          </h1>
          <div className="mt-4 h-px w-16 bg-[#C9A86A]" />
        </div>
      </section>

      {/* Sign in */}
      <section className="flex items-start justify-center px-6 py-10 sm:px-10 lg:min-h-screen lg:items-center lg:py-0">
        <div className="w-full max-w-sm">
          <div className="relative mx-auto mb-6 hidden aspect-[1536/1024] w-48 lg:block">
            <Image src="/nemetz-residence-logo.png" alt="Nemetz Residence" fill sizes="192px" style={{ objectFit: "contain", mixBlendMode: "multiply" }} />
          </div>
          <h2 style={{ ...serif, color: "#1F2A22", margin: 0, fontWeight: 400 }} className="text-center text-3xl">Welcome</h2>
          <p style={{ color: "#6B675F", margin: "4px 0 0" }} className="text-center text-sm">Sign in to the project portal</p>

          <div role="tablist" aria-label="Account type" className="mt-8 grid grid-cols-3 rounded-lg border border-[#E2DCD0] bg-white/60 p-1 text-[13px]">
            {ROLES.map((r) => (
              <button
                key={r.key}
                type="button"
                role="tab"
                aria-selected={role === r.key}
                onClick={() => { setRole(r.key); setError(""); }}
                className={`rounded-md px-2 py-2 font-medium transition ${role === r.key ? "bg-[#2D5016] text-white shadow-sm" : "text-[#5A5A5A] hover:text-[#2D5016]"}`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <p style={{ color: "#8B6F47", margin: "12px 0 0" }} className="text-center text-xs">{active.blurb}</p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#4A5A42]">Email</span>
              <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} style={{ background: "#fff", color: "#1F1F1F", borderColor: "#D9D3C7" }} className={input} placeholder={role === "contractor" ? "you@company.com" : role === "lender" ? "you@bank.com" : "you@example.com"} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#4A5A42]">Password</span>
              <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} style={{ background: "#fff", color: "#1F1F1F", borderColor: "#D9D3C7" }} className={input} placeholder="••••••••" />
            </label>
            {error && <p role="alert" style={{ margin: 0 }} className="rounded-md border border-[#8B3A3A]/40 bg-[#8B3A3A]/5 px-3 py-2 text-sm text-[#8B3A3A]">{error}</p>}
            <button type="submit" disabled={loading} className="w-full rounded-md bg-[#2D5016] py-3 text-[15px] font-semibold tracking-wide text-white shadow-sm transition hover:bg-[#1F3810] disabled:cursor-not-allowed disabled:opacity-60">
              {loading ? "Signing in…" : "Sign In"}
            </button>
          </form>

          <div className="mt-6 text-center text-sm text-[#6B675F]">
            {role === "contractor" ? (
              <>New to the project?{" "}<Link href="/contractor/register" className="font-medium text-[#2D5016] hover:underline">Create a contractor account</Link></>
            ) : (
              <RequestAccess role={role} />
            )}
          </div>
          <p style={{ color: "#A39E94", margin: "40px 0 0" }} className="text-center text-[11px] uppercase tracking-[0.25em]">Legacy &amp; Land Group</p>
        </div>
      </section>
    </main>
  );
}
