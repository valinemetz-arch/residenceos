"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { classicalFontVariables } from "@/lib/classicalFonts";
import { PortalSidebar } from "./PortalSidebar";

interface PortalShellProps {
  role: "contractor" | "homeowner";
  identityName: string;
  trade?: string | null;
  children: React.ReactNode;
}

// Desktop: fixed sidebar. Phone/tablet (< 900px): top bar with a menu button that opens the sidebar as a drawer.
export function PortalShell({ role, identityName, trade, children }: PortalShellProps) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className={`classical portal-shell ${classicalFontVariables}`} style={{ display: "flex", minHeight: "100vh" }}>
      <style>{`
        .portal-topbar { display: none; }
        @media (max-width: 899px) {
          .portal-shell { flex-direction: column; }
          .portal-topbar { display: flex; position: sticky; top: 0; z-index: 40; align-items: center; justify-content: space-between;
            padding: 12px 16px; background: var(--color-surface, #FAFAF8); border-bottom: 1px solid var(--color-divider); }
          .portal-side { position: fixed; inset: 0 auto 0 0; z-index: 60; transform: translateX(-100%); transition: transform .2s ease;
            background: var(--color-surface, #FAFAF8); box-shadow: 0 0 40px rgba(0,0,0,.2); height: 100dvh; overflow-y: auto; }
          .portal-side.open { transform: translateX(0); }
          .portal-scrim { position: fixed; inset: 0; z-index: 50; background: rgba(0,0,0,.35); }
          .portal-main { padding: 18px 16px 32px !important; }
          .portal-main table { display: block; overflow-x: auto; }
        }
      `}</style>

      <div className="portal-topbar">
        <div>
          <div style={{ fontFamily: "var(--font-heading)", fontSize: 17, fontWeight: 600 }}>Nemetz Residence</div>
          <div style={{ fontSize: 10, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--color-accent-700)" }}>
            {role === "contractor" ? "Contractor Portal" : "Owner Dashboard"}
          </div>
        </div>
        <button type="button" onClick={() => setOpen(true)} aria-label="Open menu"
          style={{ border: "1px solid var(--color-divider)", borderRadius: 8, padding: 8, background: "transparent", color: "inherit", display: "flex" }}>
          <Menu size={20} />
        </button>
      </div>

      {open && <div className="portal-scrim" onClick={() => setOpen(false)} />}
      <div className={`portal-side ${open ? "open" : ""}`}>
        {open && (
          <button type="button" onClick={() => setOpen(false)} aria-label="Close menu"
            style={{ position: "absolute", top: 14, right: 12, border: 0, background: "transparent", color: "inherit", padding: 6, display: "flex" }}>
            <X size={20} />
          </button>
        )}
        <PortalSidebar role={role} identityName={identityName} trade={trade} />
      </div>

      <div className="portal-main" style={{ flex: 1, minWidth: 0, overflow: "auto", padding: "36px 44px 40px", boxSizing: "border-box" }}>
        {children}
      </div>
    </div>
  );
}
