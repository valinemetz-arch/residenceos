"use client";

import { useEffect, useState } from "react";
import { Plus, Edit2, Trash2, Loader2, FileText, AlertCircle, ExternalLink, CheckCircle2, RefreshCw } from "lucide-react";
import { getAccessibleBlobUrl } from "@/lib/blob-url";
import { authFetch } from "@/lib/authFetch";
import { WarrantyForm } from "./WarrantyForm";
import { toast } from "@/lib/toast";

interface Asset {
  id: string;
  name: string;
}

interface Space {
  id: string;
  name: string;
}

interface Warranty {
  [key: string]: unknown;
  id: string;
  title: string;
  description: string | null;
  coverageScope: string | null;
  startDate: string | null;
  endDate: string | null;
  months: number | null;
  modelNumber?: string | null;
  registrationUrl?: string | null;
  registrationRequired?: boolean | null;
  registrationDeadline?: string | null;
  registrationStatus?: string;
  registeredAt?: string | null;
  warrantyDocUrl?: string | null;
  asset?: { id: string; name: string; model: string | null; installDate: string | null; manualUrl: string | null } | null;
  space?: { id: string; name: string } | null;
  documents?: { id: string; name: string; fileUrl: string; type: string }[];
  assetId: string | null;
  spaceId: string | null;
  provider: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  claimProcess: string | null;
  serialNumber: string | null;
  status: string;
  createdAt: string;
}

export function WarrantyListWithForms() {
  const [warranties, setWarranties] = useState<Warranty[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [selectedWarranty, setSelectedWarranty] = useState<Warranty | undefined>();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      const [warrantiesRes, assetsRes, spacesRes] = await Promise.all([
        fetch("/api/warranties"),
        fetch("/api/assets"),
        fetch("/api/spaces"),
      ]);

      const warrantiesData = await warrantiesRes.json();
      const assetsData = await assetsRes.json();
      const spacesData = await spacesRes.json();

      if (warrantiesData.success) setWarranties(warrantiesData.data);
      if (assetsData.success) setAssets(assetsData.data);
      if (spacesData.success) setSpaces(spacesData.data);
    } catch (error) {
      toast.error("Error", "Failed to load data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddClick = () => {
    setSelectedWarranty(undefined);
    setShowForm(true);
  };

  const handleEditClick = (warranty: Warranty) => {
    setSelectedWarranty(warranty);
    setShowForm(true);
  };

  const handleDeleteClick = async (warrantyId: string) => {
    if (!confirm("Are you sure you want to delete this warranty?")) {
      return;
    }

    setDeletingId(warrantyId);
    try {
      const response = await fetch(`/api/warranties/${warrantyId}`, {
        method: "DELETE",
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Failed to delete warranty");
      }

      toast.success("Warranty deleted", "Warranty has been removed successfully");
      await loadData();
    } catch (error) {
      toast.error(
        "Error",
        error instanceof Error ? error.message : "Failed to delete warranty"
      );
    } finally {
      setDeletingId(null);
    }
  };

  const getStatusClass = (status: string) => {
    switch (status) {
      case "active":
        return "tag tag-outline";
      case "expired":
      case "claimed":
        return "tag tag-accent";
      case "voided":
        return "tag tag-neutral";
      default:
        return "tag tag-neutral";
    }
  };

  const [filter, setFilter] = useState<"all" | "register" | "pending" | "active" | "expiring" | "expired">("all");
  const [pulling, setPulling] = useState(false);

  const now = new Date();
  const in90 = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  const isExpired = (w: Warranty) => !!w.endDate && new Date(w.endDate) < now;
  const isExpiring = (w: Warranty) => !!w.endDate && new Date(w.endDate) >= now && new Date(w.endDate) < in90;
  const needsRegistration = (w: Warranty) => w.registrationStatus !== "registered" && w.registrationStatus !== "not_required" && !isExpired(w);
  const counts = {
    all: warranties.length,
    register: warranties.filter(needsRegistration).length,
    pending: warranties.filter((w) => !w.startDate).length,
    active: warranties.filter((w) => w.startDate && !isExpired(w)).length,
    expiring: warranties.filter(isExpiring).length,
    expired: warranties.filter(isExpired).length,
  };
  const shown = warranties.filter((w) =>
    filter === "all" ? true : filter === "register" ? needsRegistration(w) : filter === "pending" ? !w.startDate : filter === "active" ? !!w.startDate && !isExpired(w) : filter === "expiring" ? isExpiring(w) : isExpired(w)
  );
  const expiring = warranties.filter(isExpiring);

  const markRegistered = async (w: Warranty, status: string) => {
    const res = await fetch(`/api/warranties/${w.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ registrationStatus: status }) });
    if (res.ok) { toast.success("Saved", status === "registered" ? "Marked as registered" : "Updated"); loadData(); } else toast.error("Error", "Could not update");
  };

  const pullFromSpecs = async () => {
    setPulling(true);
    let total = 0;
    try {
      for (let i = 0; i < 15; i++) {
        const res = await authFetch("/api/warranties/intake", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ all: true, limit: 2 }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Failed");
        total += data.data.length;
        await loadData();
        if (!data.remaining || !data.data.length) break;
      }
      toast.success("Done", `Checked ${total} spec sheet(s) for warranties`);
    } catch (e) {
      toast.error("Error", e instanceof Error ? e.message : "Failed to pull warranties");
    } finally {
      setPulling(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  const chip = (key: typeof filter, label: string) => (
    <button key={key} className={filter === key ? "btn btn-primary" : "btn btn-secondary"} style={{ padding: "4px 10px", fontSize: 13 }} onClick={() => setFilter(key)}>
      {label} ({counts[key]})
    </button>
  );

  return (
    <div className="classical">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 18, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {chip("all", "All")}
          {chip("register", "Needs registration")}
          {chip("pending", "Starts at install")}
          {chip("active", "Active")}
          {chip("expiring", "Expiring in 90 days")}
          {chip("expired", "Expired")}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-secondary" onClick={pullFromSpecs} disabled={pulling} title="Read uploaded spec sheets and pull each product's manufacturer warranty">
            {pulling ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />} {pulling ? "Pulling warranties..." : "Pull from spec sheets"}
          </button>
          <button className="btn btn-primary" onClick={handleAddClick}>
            <Plus size={16} strokeWidth={1.8} /> Add Warranty
          </button>
        </div>
      </div>

      {expiring.length > 0 && (
        <div className="card" style={{ marginBottom: 18 }}>
          <div style={{ display: "flex", gap: 12 }}>
            <AlertCircle size={18} strokeWidth={1.8} style={{ flexShrink: 0, color: "var(--color-accent-700)" }} />
            <div>
              <span className="tag tag-accent">{expiring.length} Warrant{expiring.length === 1 ? "y" : "ies"} expiring in the next 90 days</span>
              <p className="card-meta" style={{ margin: "4px 0 0" }}>{expiring.map((w) => w.title).join(", ")}</p>
            </div>
          </div>
        </div>
      )}

      {warranties.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: 32 }}>
          <p className="card-meta">No warranties yet. Upload product spec sheets and they&apos;ll be pulled in automatically, or click &quot;Pull from spec sheets&quot;.</p>
        </div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Product &amp; coverage</th>
              <th>Term</th>
              <th>Registration</th>
              <th>Documents</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((w) => {
              const warrantyDocs = (w.documents || []).filter((d) => d.type === "warranty");
              return (
                <tr key={w.id}>
                  <td style={{ maxWidth: 360 }}>
                    <div style={{ fontWeight: 600 }}>{w.title}</div>
                    <div className="card-meta">
                      {[w.provider, w.modelNumber ? `Model ${w.modelNumber}` : null, w.space?.name].filter(Boolean).join(" · ")}
                    </div>
                    {w.coverageScope && <div className="card-meta">{w.coverageScope}</div>}
                    {w.description && <div className="card-meta" style={{ fontSize: 12 }}>{w.description}</div>}
                    {(w.phone || w.website) && (
                      <div className="card-meta" style={{ fontSize: 12 }}>
                        Claims: {w.phone}{w.phone && w.website ? " · " : ""}{w.website && <a href={w.website} target="_blank" rel="noreferrer">support site</a>}
                      </div>
                    )}
                  </td>
                  <td>
                    {w.months ? <div>{w.months % 12 === 0 ? `${w.months / 12} yr` : `${w.months} mo`}</div> : null}
                    {w.startDate ? (
                      <div className="card-meta" style={{ fontSize: 12 }}>
                        {new Date(w.startDate).toLocaleDateString()} – {w.endDate ? new Date(w.endDate).toLocaleDateString() : "?"}
                        {isExpired(w) && <span className="tag tag-accent" style={{ marginLeft: 6 }}>Expired</span>}
                        {isExpiring(w) && <span className="tag tag-accent" style={{ marginLeft: 6 }}>Expiring</span>}
                      </div>
                    ) : (
                      <div className="card-meta" style={{ fontSize: 12 }}>Starts at install — add the install date on the asset</div>
                    )}
                  </td>
                  <td style={{ fontSize: 13 }}>
                    {w.registrationStatus === "registered" ? (
                      <span style={{ display: "inline-flex", gap: 4, alignItems: "center", color: "#3a7d44" }}>
                        <CheckCircle2 size={14} /> Registered{w.registeredAt ? ` ${new Date(w.registeredAt).toLocaleDateString()}` : ""}
                      </span>
                    ) : w.registrationStatus === "not_required" ? (
                      <span className="card-meta">Not required</span>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <span className="tag tag-accent" style={{ alignSelf: "flex-start" }}>Not registered</span>
                        {w.registrationDeadline && <span className="card-meta" style={{ fontSize: 12 }}>{w.registrationDeadline}</span>}
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {w.registrationUrl && (
                            <a className="btn btn-secondary" style={{ padding: "2px 8px", fontSize: 12 }} href={w.registrationUrl} target="_blank" rel="noreferrer">
                              Register <ExternalLink size={12} />
                            </a>
                          )}
                          <button className="btn btn-secondary" style={{ padding: "2px 8px", fontSize: 12 }} onClick={() => markRegistered(w, "registered")}>Mark registered</button>
                        </div>
                      </div>
                    )}
                  </td>
                  <td style={{ fontSize: 13 }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      {warrantyDocs.map((d) => (
                        <a key={d.id} href={getAccessibleBlobUrl(d.fileUrl)} target="_blank" rel="noreferrer" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                          <FileText size={12} /> Warranty document
                        </a>
                      ))}
                      {!warrantyDocs.length && w.warrantyDocUrl && (
                        <a href={w.warrantyDocUrl} target="_blank" rel="noreferrer" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                          <ExternalLink size={12} /> Manufacturer warranty
                        </a>
                      )}
                      {w.asset?.manualUrl && (
                        <a href={getAccessibleBlobUrl(w.asset.manualUrl)} target="_blank" rel="noreferrer" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                          <FileText size={12} /> Spec / manual
                        </a>
                      )}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
                      <button className="btn btn-icon" onClick={() => handleEditClick(w)} aria-label="Edit warranty">
                        <Edit2 size={14} strokeWidth={1.8} />
                      </button>
                      <button className="btn btn-icon" onClick={() => handleDeleteClick(w.id)} disabled={deletingId === w.id} aria-label="Delete warranty">
                        {deletingId === w.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} strokeWidth={1.8} />}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {/* Form Modal */}
      {showForm && (
        <WarrantyForm
          warranty={selectedWarranty}
          assets={assets}
          spaces={spaces}
          onClose={() => {
            setShowForm(false);
            setSelectedWarranty(undefined);
          }}
          onSuccess={loadData}
        />
      )}
    </div>
  );
}
