"use client";

import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { upload } from "@vercel/blob/client";
import {
  Loader2, LogOut, FileText, CheckCircle2, Circle, Upload, Building2, Wallet, Award, Camera, ClipboardList, KeyRound, ShieldCheck, ShieldAlert, ExternalLink,
} from "lucide-react";
import { authFetch } from "@/lib/authFetch";
import DrawsTab from "./DrawsTab";
import { getAccessibleBlobUrl } from "@/lib/blob-url";

type Doc = { id: string; name: string; type: string; fileUrl: string; fileName: string; description: string | null; revisionDate: string; versionNumber: number; lenderCategory: string | null };
type Item = { key: string; group: string; label: string; help: string; auto?: string; done: boolean; documents: string[] };
type Budget = { id: string; category: string; description: string; budgetedAmount: number; actualAmount: number | null; status: string; vendor: string | null; securedAmount: number | null; lockedAt: string | null; trade: { name: string } | null; bidsReceived?: number; lowBid?: number | null; highBid?: number | null; currentAmount?: number; currentBasis?: string };
type BidRow = {
  id: string; amount: number; updatedAt: string; trade: { name: string } | null;
  contractor: { companyName: string; contactName: string | null; email: string; phone: string | null; licenseNumber: string | null; licenseStatus: string | null; licenseClassifications: string | null; licenseExpiry: string | null; insuranceExpiry: string | null; insuranceDocument: string | null };
  contract: { status: string; sentAt: string; signedAt: string | null; completedAt: string | null; documentUrl: string | null } | null;
};
type Overview = {
  viewer: { role: string; name: string | null; canManage: boolean };
  project: { name: string; address: string | null; description: string | null; budget: number | null; startDate: string | null; endDate: string | null; phase: string | null; status: string; timeline: { label: string; dateLabel: string }[]; contacts: { name: string; role: string; phone: string }[] } | null;
  budget: { items: Budget[]; totals: { budgeted: number; secured: number; actual: number; paid: number; current: number; approvedChangeOrders: number } };
  awardedBids: BidRow[];
  changeOrders: { id: string; number: number; title: string; adjustmentAmount: number; scheduleImpact: number | null; status: string; contract: { contractor: { companyName: string } } }[];
  documents: Doc[];
  photos: { id: string; url: string; caption: string | null; takeDate: string; constructionPhase: string | null }[];
  checklist: Item[];
};
type LenderUser = { id: string; email: string; name: string | null; company: string | null; isActive: boolean; lastLoginAt: string | null };

const money = (n: number | null | undefined) => (n ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const date = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("en-US") : "—");
const TABS = [
  { id: "overview", label: "Overview", icon: Building2 },
  { id: "budget", label: "Budget", icon: Wallet },
  { id: "bids", label: "Awarded Contracts", icon: Award },
  { id: "draws", label: "Draws & Payments", icon: Wallet },
  { id: "documents", label: "Plans & Documents", icon: FileText },
  { id: "checklist", label: "Loan Checklist", icon: ClipboardList },
  { id: "photos", label: "Progress Photos", icon: Camera },
] as const;

export default function LenderPortal() {
  const router = useRouter();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<string>("overview");

  const load = useCallback(async () => {
    const res = await authFetch("/api/lender/overview");
    if (res.status === 401) { router.replace("/lender"); return; }
    const j = await res.json();
    if (!res.ok) { setError(j.message || "Could not load"); return; }
    setData(j.data);
  }, [router]);
  useEffect(() => { load(); }, [load]);

  const signOut = async () => { localStorage.removeItem("token"); localStorage.removeItem("user"); await fetch("/api/auth/logout", { method: "POST" }).catch(() => {}); router.replace("/lender"); };

  if (error) return <div className="p-10 text-[#8B3A3A]">{error}</div>;
  if (!data) return <div className="min-h-screen flex items-center justify-center text-[#5A5A5A]"><Loader2 className="animate-spin mr-2" /> Loading lender portal…</div>;

  const tabs = data.viewer.canManage ? [...TABS, { id: "access", label: "Lender Access", icon: KeyRound } as const] : TABS;
  const done = data.checklist.filter((c) => c.done).length;

  return (
    <div className="min-h-screen bg-[#F5F3EE]">
      <header className="bg-white border-b border-[#E5E1D8]">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <div className="relative w-28 aspect-[1536/1024]"><Image src="/nemetz-residence-logo.png" alt="Nemetz Residence" fill sizes="112px" style={{ objectFit: "contain" }} /></div>
          <div className="flex-1">
            <p className="text-xs uppercase tracking-widest text-[#8B6F47]">Lender Portal</p>
            <h1 className="text-lg font-semibold text-[#1F2A30]">{data.project?.name || "Nemetz Residence"} · {data.project?.address || "1330 Paseo de Caballo, San Luis Obispo, CA"}</h1>
          </div>
          {data.viewer.canManage && <span className="text-xs px-2 py-1 rounded bg-[#8B6F47]/10 text-[#8B6F47]">Owner view – you can upload loan documents</span>}
          <button onClick={signOut} className="flex items-center gap-1 text-sm text-[#5A5A5A] hover:text-[#1F2A30]"><LogOut size={16} /> Sign out</button>
        </div>
        <nav className="max-w-7xl mx-auto px-6 flex gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={`flex items-center gap-2 px-4 py-2 text-sm border-b-2 whitespace-nowrap ${tab === t.id ? "border-[#2D5016] text-[#2D5016] font-semibold" : "border-transparent text-[#5A5A5A] hover:text-[#1F2A30]"}`}>
              <t.icon size={16} /> {t.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {tab === "overview" && <OverviewTab d={data} checklistDone={done} goto={setTab} />}
        {tab === "budget" && <BudgetTab d={data} />}
        {tab === "bids" && <BidsTab d={data} />}
        {tab === "draws" && <DrawsTab />}
        {tab === "documents" && <DocsTab docs={data.documents} />}
        {tab === "checklist" && <ChecklistTab d={data} reload={load} />}
        {tab === "photos" && <PhotosTab d={data} />}
        {tab === "access" && data.viewer.canManage && <AccessTab />}
      </main>
    </div>
  );
}

const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`bg-white rounded-xl border border-[#E5E1D8] p-5 ${className}`}>{children}</div>;
const Stat = ({ label, value, sub }: { label: string; value: string; sub?: string }) => (
  <Card><p className="text-xs uppercase tracking-wide text-[#8A8A8A]">{label}</p><p className="text-2xl font-semibold text-[#1F2A30] mt-1">{value}</p>{sub && <p className="text-xs text-[#5A5A5A] mt-1">{sub}</p>}</Card>
);

function OverviewTab({ d, checklistDone, goto }: { d: Overview; checklistDone: number; goto: (t: string) => void }) {
  const t = d.budget.totals;
  const securedPct = t.current ? Math.round((t.secured / t.current) * 100) : 0;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat label="Current budget" value={money(t.current + t.approvedChangeOrders)} sub={`Original line items ${money(t.budgeted)}${t.approvedChangeOrders ? ` · CO ${money(t.approvedChangeOrders)}` : ""}`} />
        <Stat label="Secured by contract" value={money(t.secured)} sub={`${securedPct}% of budget locked at awarded prices`} />
        <Stat label="Paid to date" value={money(t.paid)} sub={`Actual costs recorded ${money(t.actual)}`} />
        <Stat label="Loan checklist" value={`${checklistDone} / ${d.checklist.length}`} sub="items on file" />
      </div>
      <div className="grid md:grid-cols-3 gap-6">
        <Card className="md:col-span-2">
          <h2 className="font-semibold text-[#1F2A30] mb-3">Construction schedule</h2>
          {d.project?.phase && <p className="text-sm mb-3"><span className="text-[#8A8A8A]">Current phase:</span> <b>{d.project.phase}</b></p>}
          {d.project?.timeline.length ? (
            <ol className="space-y-2">{d.project.timeline.map((s, i) => <li key={i} className="flex justify-between text-sm border-b border-[#F0EDE6] pb-2"><span>{s.label}</span><span className="text-[#5A5A5A]">{s.dateLabel}</span></li>)}</ol>
          ) : <p className="text-sm text-[#8A8A8A]">Schedule not posted yet.</p>}
        </Card>
        <Card>
          <h2 className="font-semibold text-[#1F2A30] mb-3">Project contacts</h2>
          {d.project?.contacts.length ? d.project.contacts.map((c, i) => <div key={i} className="text-sm mb-2"><b>{c.name}</b><br /><span className="text-[#5A5A5A]">{c.role} · {c.phone}</span></div>) : <p className="text-sm text-[#8A8A8A]">Owner: Vali Nemetz</p>}
          <div className="mt-4 pt-4 border-t border-[#F0EDE6] text-sm space-y-1">
            <p><span className="text-[#8A8A8A]">Awarded contracts:</span> {d.awardedBids.length}</p>
            <p><span className="text-[#8A8A8A]">Change orders:</span> {d.changeOrders.length}</p>
            <p><span className="text-[#8A8A8A]">Plans & documents:</span> {d.documents.length}</p>
          </div>
          <button onClick={() => goto("checklist")} className="mt-4 text-sm text-[#2D5016] font-semibold hover:underline">View loan checklist →</button>
        </Card>
      </div>
    </div>
  );
}

function BudgetTab({ d }: { d: Overview }) {
  const groups = useMemo(() => {
    const g: Record<string, Budget[]> = {};
    for (const b of d.budget.items) (g[b.trade?.name || b.category || "Other"] ||= []).push(b);
    return Object.entries(g).sort(([a], [b]) => a.localeCompare(b));
  }, [d.budget.items]);
  const t = d.budget.totals;
  if (!d.budget.items.length) return <Card><p className="text-sm text-[#8A8A8A]">The construction budget has not been posted yet.</p></Card>;
  return (
    <Card className="overflow-x-auto">
      <div className="flex flex-wrap gap-6 mb-4 text-sm">
        <p><span className="text-[#8A8A8A]">Current budget</span> <b className="text-lg text-[#1F2A30]">{money(t.current + t.approvedChangeOrders)}</b></p>
        <p><span className="text-[#8A8A8A]">Secured by contract</span> <b className="text-[#2D5016]">{money(t.secured)}</b></p>
        <p><span className="text-[#8A8A8A]">Approved change orders</span> <b>{money(t.approvedChangeOrders)}</b></p>
        <p className="text-xs text-[#8A8A8A] self-center">Current budget = awarded price where secured; otherwise the highest bid received (competing bids are never added together); otherwise the budget/estimate. Updated live.</p>
      </div>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs uppercase text-[#8A8A8A] border-b"><th className="py-2">Line item</th><th>Vendor / sub</th><th className="text-right">Budget</th><th className="text-right">Bids (low–high)</th><th className="text-right">Current</th><th className="text-right">Secured</th><th className="text-right">Actual</th><th className="pl-4">Status</th></tr></thead>
        <tbody>
          {groups.map(([g, rows]) => (
            <Fragment key={g}>
              <tr className="bg-[#F5F3EE]"><td colSpan={8} className="py-1.5 px-2 font-semibold text-[#2D5016]">{g}</td></tr>
              {rows.map((b) => (
                <tr key={b.id} className="border-b border-[#F0EDE6]">
                  <td className="py-2 pr-2">{b.description}</td><td className="text-[#5A5A5A]">{b.vendor || "—"}</td>
                  <td className="text-right">{money(b.budgetedAmount)}</td>
                  <td className="text-right text-[#5A5A5A]">{b.bidsReceived ? `${b.bidsReceived} · ${b.bidsReceived > 1 ? money(b.lowBid) + "–" + money(b.highBid) : money(b.lowBid)}` : "—"}</td>
                  <td className="text-right font-semibold">{money(b.currentAmount ?? b.securedAmount ?? b.budgetedAmount)}<div className="text-[10px] font-normal text-[#8A8A8A]">{b.currentBasis || ""}</div></td>
                  <td className="text-right">{b.securedAmount != null ? <span className="text-[#2D5016] font-semibold">{money(b.securedAmount)}</span> : "—"}</td>
                  <td className="text-right">{b.actualAmount != null ? money(b.actualAmount) : "—"}</td>
                  <td className="pl-4">{b.lockedAt ? <span className="text-xs px-2 py-0.5 rounded bg-[#2D5016]/10 text-[#2D5016]">Secured</span> : <span className="text-xs text-[#5A5A5A] capitalize">{b.status}</span>}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
        <tfoot><tr className="font-semibold border-t-2"><td className="py-2">Total</td><td /><td className="text-right">{money(t.budgeted)}</td><td /><td className="text-right">{money(t.secured)}</td><td className="text-right">{money(t.actual)}</td><td /></tr></tfoot>
      </table>
      {d.changeOrders.length > 0 && (
        <div className="mt-6"><h3 className="font-semibold mb-2">Change orders</h3>
          {d.changeOrders.map((c) => <p key={c.id} className="text-sm">CO #{c.number} – {c.title} ({c.contract.contractor.companyName}) · {money(c.adjustmentAmount)} · <span className="capitalize">{c.status}</span>{c.scheduleImpact ? ` · ${c.scheduleImpact} days` : ""}</p>)}
        </div>
      )}
    </Card>
  );
}

function BidsTab({ d }: { d: Overview }) {
  if (!d.awardedBids.length) return <Card><p className="text-sm text-[#8A8A8A]">No contracts have been awarded yet. Awarded bids appear here automatically with the sub's license, insurance and contract status.</p></Card>;
  const total = d.awardedBids.reduce((s, b) => s + b.amount, 0);
  return (
    <div className="space-y-3">
      <p className="text-sm text-[#5A5A5A]">{d.awardedBids.length} awarded · total {money(total)}</p>
      {d.awardedBids.map((b) => {
        const insOk = b.contractor.insuranceDocument && (!b.contractor.insuranceExpiry || new Date(b.contractor.insuranceExpiry) > new Date());
        return (
          <Card key={b.id} className="grid md:grid-cols-4 gap-4 items-start">
            <div><p className="text-xs uppercase text-[#8A8A8A]">{b.trade?.name || "Trade"}</p><p className="font-semibold">{b.contractor.companyName}</p><p className="text-xs text-[#5A5A5A]">{b.contractor.contactName} · {b.contractor.phone || b.contractor.email}</p></div>
            <div><p className="text-xs uppercase text-[#8A8A8A]">Contract amount</p><p className="text-lg font-semibold text-[#2D5016]">{money(b.amount)}</p><p className="text-xs text-[#5A5A5A]">Awarded {date(b.updatedAt)}</p></div>
            <div className="text-sm"><p><span className="text-[#8A8A8A]">CSLB #</span> {b.contractor.licenseNumber || "—"} {b.contractor.licenseStatus && `(${b.contractor.licenseStatus})`}</p>
              <p className="flex items-center gap-1 mt-1">{insOk ? <ShieldCheck size={14} className="text-[#2D5016]" /> : <ShieldAlert size={14} className="text-[#8B3A3A]" />} Insurance {b.contractor.insuranceExpiry ? `exp. ${date(b.contractor.insuranceExpiry)}` : ""}
                {b.contractor.insuranceDocument && <a className="ml-1 text-[#2D5016] underline" href={getAccessibleBlobUrl(b.contractor.insuranceDocument)} target="_blank">COI</a>}</p></div>
            <div className="text-sm"><p className="text-xs uppercase text-[#8A8A8A]">Subcontract</p><p className="capitalize">{b.contract?.status || "not sent"}</p>
              {b.contract?.signedAt && <p className="text-xs text-[#5A5A5A]">Signed {date(b.contract.signedAt)}</p>}
              {b.contract?.documentUrl && <a className="text-[#2D5016] underline text-xs" href={getAccessibleBlobUrl(b.contract.documentUrl)} target="_blank">View signed agreement</a>}</div>
          </Card>
        );
      })}
    </div>
  );
}

const TYPE_LABEL: Record<string, string> = { plan: "Plans", permit: "Permits", report: "Reports & engineering", other: "Specifications & other" };
function DocsTab({ docs }: { docs: Doc[] }) {
  const groups = useMemo(() => {
    const g: Record<string, Doc[]> = {};
    for (const x of docs) (g[x.lenderCategory ? "Loan documents" : TYPE_LABEL[x.type] || "Other"] ||= []).push(x);
    return Object.entries(g);
  }, [docs]);
  if (!docs.length) return <Card><p className="text-sm text-[#8A8A8A]">No documents posted yet.</p></Card>;
  return (
    <div className="grid md:grid-cols-2 gap-6">
      {groups.map(([g, rows]) => (
        <Card key={g}><h2 className="font-semibold mb-3">{g}</h2>
          <ul className="space-y-2">{rows.map((x) => (
            <li key={x.id}><a href={getAccessibleBlobUrl(x.fileUrl)} target="_blank" className="flex items-start gap-2 text-sm hover:text-[#2D5016]">
              <FileText size={16} className="mt-0.5 shrink-0 text-[#8B6F47]" /><span className="flex-1">{x.name}<span className="block text-xs text-[#8A8A8A]">Rev {x.versionNumber} · {date(x.revisionDate)}</span></span><ExternalLink size={14} className="text-[#8A8A8A]" />
            </a></li>))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

function ChecklistTab({ d, reload }: { d: Overview; reload: () => Promise<void> }) {
  const byId = useMemo(() => Object.fromEntries(d.documents.map((x) => [x.id, x])), [d.documents]);
  const groups = useMemo(() => {
    const g: Record<string, Item[]> = {};
    for (const i of d.checklist) (g[i.group] ||= []).push(i);
    return Object.entries(g);
  }, [d.checklist]);
  return (
    <div className="space-y-6">
      <p className="text-sm text-[#5A5A5A]">Standard construction-loan documentation. Items marked automatic are filled from the site (plans, permits, budget, awarded contracts). {d.viewer.canManage ? "Use Upload to add a document to any item – it will be visible to your lender." : "Contact the owner for anything still outstanding."}</p>
      {groups.map(([g, items]) => (
        <Card key={g}><h2 className="font-semibold mb-3">{g}</h2>
          <ul className="divide-y divide-[#F0EDE6]">
            {items.map((i) => (
              <li key={i.key} className="py-3 flex items-start gap-3">
                {i.done ? <CheckCircle2 className="text-[#2D5016] shrink-0" size={20} /> : <Circle className="text-[#C9C2B3] shrink-0" size={20} />}
                <div className="flex-1">
                  <p className="text-sm font-medium">{i.label} {i.auto && <span className="text-[10px] uppercase ml-1 px-1.5 py-0.5 rounded bg-[#F5F3EE] text-[#8A8A8A]">automatic</span>}</p>
                  <p className="text-xs text-[#8A8A8A]">{i.help}</p>
                  {i.documents.map((id) => byId[id] && <a key={id} href={getAccessibleBlobUrl(byId[id].fileUrl)} target="_blank" className="block text-xs text-[#2D5016] underline mt-1">{byId[id].name}</a>)}
                </div>
                {d.viewer.canManage && <UploadButton category={i.key} label={i.label} onDone={reload} />}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

function UploadButton({ category, label, onDone }: { category: string; label: string; onDone: () => Promise<void> }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (f: File) => {
    setBusy(true);
    try {
      const blob = await upload(`uploads/document/owner/lender/${Date.now()}-${f.name.replace(/[^\w.\- ]/g, "")}`, f, { access: "private", handleUploadUrl: "/api/upload/client", multipart: f.size > 8e6, contentType: f.type || undefined });
      const res = await authFetch("/api/documents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        name: `${label} – ${f.name}`, type: "other", fileUrl: blob.url, fileName: f.name, fileSize: f.size, fileType: f.type, lenderCategory: category,
        description: "Lender portal document (owner-only; visible to lender logins)." }) });
      if (!res.ok) throw new Error("Could not save document");
      await onDone();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <input ref={ref} type="file" hidden onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
      <button onClick={() => ref.current?.click()} disabled={busy} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg border border-[#D4D9CE] hover:bg-[#F5F3EE] disabled:opacity-50">
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload
      </button>
    </>
  );
}

function PhotosTab({ d }: { d: Overview }) {
  if (!d.photos.length) return <Card><p className="text-sm text-[#8A8A8A]">Progress photos will appear here as construction begins.</p></Card>;
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {d.photos.map((p) => (
        <a key={p.id} href={getAccessibleBlobUrl(p.url)} target="_blank" className="block bg-white rounded-lg overflow-hidden border border-[#E5E1D8]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={getAccessibleBlobUrl(p.url)} alt={p.caption || "Progress photo"} loading="lazy" className="w-full aspect-[4/3] object-cover" />
          <p className="text-xs p-2 text-[#5A5A5A]">{p.constructionPhase ? `${p.constructionPhase} · ` : ""}{date(p.takeDate)}</p>
        </a>
      ))}
    </div>
  );
}

function AccessTab() {
  const [users, setUsers] = useState<LenderUser[]>([]);
  const [form, setForm] = useState({ name: "", company: "", email: "", password: "" });
  const [msg, setMsg] = useState("");
  const load = async () => { const r = await authFetch("/api/lender/users"); const j = await r.json(); if (r.ok) setUsers(j.data); };
  useEffect(() => { load(); }, []);
  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg("");
    const r = await authFetch("/api/lender/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const j = await r.json();
    if (!r.ok) { setMsg(j.message); return; }
    setMsg(`Login created. Send ${form.email} the link 1330paseodecaballo.com/lender and the password you set.`);
    setForm({ name: "", company: "", email: "", password: "" }); load();
  };
  const toggle = async (u: LenderUser) => { await authFetch(`/api/lender/users/${u.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: !u.isActive }) }); load(); };
  const input = "w-full px-3 py-2 rounded-lg border border-[#D4D9CE] text-sm";
  return (
    <div className="grid md:grid-cols-2 gap-6">
      <Card>
        <h2 className="font-semibold mb-1">Add a lender login</h2>
        <p className="text-xs text-[#8A8A8A] mb-4">Lenders get read-only access to this portal only – no editing, no owner pages.</p>
        <form onSubmit={create} className="space-y-3">
          <input className={input} placeholder="Name (loan officer)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input className={input} placeholder="Bank / company" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
          <input className={input} type="email" required placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input className={input} type="text" required minLength={8} placeholder="Temporary password (8+ characters)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <button className="bg-[#2D5016] text-white text-sm font-semibold px-4 py-2 rounded-lg">Create login</button>
          {msg && <p className="text-xs text-[#5A5A5A]">{msg}</p>}
        </form>
      </Card>
      <Card>
        <h2 className="font-semibold mb-3">Lender logins</h2>
        {users.length ? users.map((u) => (
          <div key={u.id} className="flex items-center justify-between text-sm border-b border-[#F0EDE6] py-2">
            <div><b>{u.name || u.email}</b> {u.company && <span className="text-[#5A5A5A]">· {u.company}</span>}<br /><span className="text-xs text-[#8A8A8A]">{u.email} · last login {u.lastLoginAt ? date(u.lastLoginAt) : "never"}</span></div>
            <button onClick={() => toggle(u)} className={`text-xs px-2 py-1 rounded ${u.isActive ? "text-[#8B3A3A] border border-[#8B3A3A]/40" : "text-[#2D5016] border border-[#2D5016]/40"}`}>{u.isActive ? "Disable" : "Enable"}</button>
          </div>
        )) : <p className="text-sm text-[#8A8A8A]">No lender logins yet.</p>}
      </Card>
    </div>
  );
}
