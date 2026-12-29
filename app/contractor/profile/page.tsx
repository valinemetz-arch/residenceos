"use client";

import { useEffect, useState } from "react";
import { Loader2, Wand2, ShieldCheck, ShieldAlert, Globe, Phone, MapPin } from "lucide-react";
import { toast } from "@/lib/toast";
import { getAccessibleBlobUrl } from "@/lib/blob-url";
import { upload } from "@vercel/blob/client";
import TradeSelector from "@/app/components/admin/TradeSelector";
import CslbCard from "@/app/components/contractor/CslbCard";
import { PortalShell } from "@/app/components/portal/PortalShell";
import { PortalHeader } from "@/app/components/portal/PortalHeader";
import { useContractorAuth } from "@/app/components/portal/useContractorAuth";

interface ContractorProfile {
  id: string;
  email: string;
  companyName: string;
  contactName?: string;
  phone?: string;
  address?: string;
  website?: string;
  logo?: string;
  licenseNumber?: string;
  licenseExpiry?: string;
  licenseDocument?: string;
  insuranceExpiry?: string;
  insuranceDocument?: string;
  description?: string;
  licenseStatus?: string;
  licenseClassifications?: string;
  licenseVerifiedAt?: string;
  enrichedAt?: string;
  profileData?: {
    website?: { services?: string[]; serviceArea?: string; yearsInBusiness?: string; social?: Record<string, string>; email?: string } | null;
    license?: { businessName?: string; status?: string; expirationDate?: string; workersComp?: string; bond?: string; entityType?: string; source?: string } | null;
  } | null;
}

interface ExtractedInfo {
  email?: string;
  phone?: string;
  website?: string;
  logo?: string;
  address?: string;
  confidence: "high" | "medium" | "low";
  details: string;
}

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: 13,
  fontWeight: 600,
  marginBottom: 6,
  color: "var(--color-neutral-700)",
};

export default function ContractorProfile() {
  const { loading: authLoading, contractor: authContractor, tradeNames } = useContractorAuth();
  const [profile, setProfile] = useState<ContractorProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [extracted, setExtracted] = useState<ExtractedInfo | null>(null);

  const [formData, setFormData] = useState({
    contactName: "",
    phone: "",
    address: "",
    website: "",
    licenseNumber: "",
    licenseExpiry: "",
    insuranceExpiry: "",
  });

  const [uploads, setUploads] = useState({
    logo: null as File | null,
    licenseDocument: null as File | null,
    insuranceDocument: null as File | null,
  });

  const [tradeIds, setTradeIds] = useState<string[]>([]);
  const [savingTrades, setSavingTrades] = useState(false);

  const loadProfile = async () => {
    try {
      const response = await fetch("/api/auth/contractor/me");
      if (!response.ok) return;
      const data = await response.json();
      const contractorData = data.data as ContractorProfile;
      setProfile(contractorData);
      setFormData({
        contactName: contractorData.contactName || "",
        phone: contractorData.phone || "",
        address: contractorData.address || "",
        website: contractorData.website || "",
        licenseNumber: contractorData.licenseNumber || "",
        licenseExpiry: contractorData.licenseExpiry ? contractorData.licenseExpiry.split("T")[0] : "",
        insuranceExpiry: contractorData.insuranceExpiry
          ? contractorData.insuranceExpiry.split("T")[0]
          : "",
      });
    } catch (error) {
      toast.error("Error", "Failed to load profile");
    } finally {
      setLoading(false);
    }
  };

  const loadTrades = async () => {
    try {
      const response = await fetch("/api/contractor/trades");
      if (!response.ok) return;
      const data = await response.json();
      setTradeIds((data.trades || []).map((t: { id: string }) => t.id));
    } catch (error) {
      // Non-fatal - trades section will just start empty
    }
  };

  useEffect(() => {
    if (authLoading || !authContractor) return;
    loadProfile();
    loadTrades();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, authContractor]);

  const saveTrades = async () => {
    try {
      setSavingTrades(true);
      const response = await fetch("/api/contractor/trades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tradeIds }),
      });
      if (!response.ok) throw new Error("Failed to save trades");
      toast.success("Trades saved", "Your scope now includes the plans and specs for these trades.");
      setTimeout(() => window.location.reload(), 700);
    } catch (error) {
      toast.error("Error", "Failed to save trades");
    } finally {
      setSavingTrades(false);
    }
  };

  const extractFromWebsite = async () => {
    try {
      setExtracting(true);
      const response = await fetch("/api/contractor/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ website: websiteUrl || formData.website, licenseNumber: formData.licenseNumber }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not build profile");
      await loadProfile();
      const d = data.data;
      toast.success(
        "Profile updated",
        [d.foundWebsite ? "website read" : "website not reachable", d.foundLicense ? "license verified" : null, d.logoStored ? "logo added" : null].filter(Boolean).join(", ")
      );
    } catch (error) {
      toast.error("Error", error instanceof Error ? error.message : "Failed to build profile");
    } finally {
      setExtracting(false);
    }
  };

  const applyExtracted = () => {
    if (!extracted) return;
    setFormData((prev) => ({
      ...prev,
      email: extracted.email || prev.contactName,
      phone: extracted.phone || prev.phone,
      address: extracted.address || prev.address,
      website: extracted.website || prev.website,
    }));
    toast.success("Success", "Extracted information applied to form");
  };

  const handleUpload = (field: keyof typeof uploads, file: File | null) => {
    if (file && file.size > 10 * 1024 * 1024) {
      toast.error("Error", "File size must be less than 10MB");
      return;
    }
    setUploads((prev) => ({ ...prev, [field]: file }));
  };

  const saveProfile = async () => {
    if (!profile) return;

    try {
      setSaving(true);

      // Upload files straight to private Blob storage (owner-only path), then
      // save the resulting URLs on the profile.
      const uploadedDocs: Record<string, string> = {};
      for (const [field, file] of Object.entries(uploads)) {
        if (file) {
          const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, "-");
          const blob = await upload(`uploads/document/owner/credentials/${authContractor?.id || "contractor"}/${field}-${Date.now()}-${safe}`, file, {
            access: "private",
            handleUploadUrl: "/api/upload/client",
          });
          uploadedDocs[field] = blob.url;
        }
      }

      // Update contractor profile
      const response = await fetch(`/api/contractor/profile`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          ...uploadedDocs,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to save profile");
      }

      toast.success("Success", "Profile updated successfully");
      setUploads({ logo: null, licenseDocument: null, insuranceDocument: null });
      loadProfile();
    } catch (error) {
      toast.error("Error", error instanceof Error ? error.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || !authContractor) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <PortalShell role="contractor" identityName={authContractor.companyName} trade={tradeNames.join(", ")}>
      <PortalHeader projectName="Nemetz Residence" pageTitle="Profile" />

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          {/* Company Profile - auto-built from website + CSLB */}
          <div className="card">
            <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
              {profile?.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={getAccessibleBlobUrl(profile.logo)} alt={`${profile.companyName} logo`} style={{ width: 88, height: 88, objectFit: "contain", borderRadius: 8, background: "#fff", border: "1px solid var(--color-neutral-200)", padding: 6 }} />
              ) : (
                <div style={{ width: 88, height: 88, borderRadius: 8, border: "1px dashed var(--color-neutral-300)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, fontWeight: 600, color: "var(--color-neutral-500)" }}>
                  {(profile?.companyName || "?").slice(0, 1)}
                </div>
              )}
              <div style={{ flex: 1, minWidth: 220 }}>
                <h2 style={{ margin: "0 0 4px" }}>{profile?.companyName}</h2>
                {profile?.description && <p className="card-meta" style={{ margin: "0 0 8px" }}>{profile.description}</p>}
                <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
                  {profile?.address && <span style={{ display: "flex", gap: 6, alignItems: "center" }}><MapPin size={14} /> {profile.address}</span>}
                  {profile?.phone && <span style={{ display: "flex", gap: 6, alignItems: "center" }}><Phone size={14} /> {profile.phone}</span>}
                  {profile?.website && <a href={/^https?:/.test(profile.website) ? profile.website : `https://${profile.website}`} target="_blank" rel="noreferrer" style={{ display: "flex", gap: 6, alignItems: "center" }}><Globe size={14} /> {profile.website}</a>}
                </div>
              </div>
            </div>

            <div style={{ marginTop: 16, padding: 12, borderRadius: 8, background: "var(--color-neutral-50, #f7f7f5)" }}>
              {profile?.licenseNumber ? (
                <>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 600 }}>
                    {/active/i.test(profile.licenseStatus || "") ? <ShieldCheck size={18} color="#3a7d44" /> : <ShieldAlert size={18} color="#b8742a" />}
                    CSLB License #{profile.licenseNumber}{profile.licenseStatus ? ` – ${profile.licenseStatus}` : " – pending verification"}
                  </div>
                  <div style={{ fontSize: 13, marginTop: 6, display: "flex", flexDirection: "column", gap: 3 }}>
                    {profile.licenseClassifications && <span>Classifications: {profile.licenseClassifications}</span>}
                    {profile.licenseExpiry && <span>Expires: {new Date(profile.licenseExpiry).toLocaleDateString()}</span>}
                    {profile.profileData?.license?.workersComp && <span>Workers&apos; comp: {profile.profileData.license.workersComp}</span>}
                    {profile.profileData?.license?.bond && <span>Bond: {profile.profileData.license.bond}</span>}
                    {profile.profileData?.license?.source && <a href={profile.profileData.license.source} target="_blank" rel="noreferrer">Look up this license on the CSLB site</a>}
                  </div>
                </>
              ) : (
                <span style={{ fontSize: 13 }}>No license number yet. Add it below so the owner can verify it with the CSLB.</span>
              )}
            </div>

            {(profile?.profileData?.website?.services?.length || profile?.profileData?.website?.serviceArea || profile?.profileData?.website?.yearsInBusiness) && (
              <div style={{ marginTop: 12, fontSize: 13, display: "flex", flexDirection: "column", gap: 3 }}>
                {!!profile?.profileData?.website?.services?.length && <span>Services: {profile.profileData.website.services.join(", ")}</span>}
                {profile?.profileData?.website?.serviceArea && <span>Service area: {profile.profileData.website.serviceArea}</span>}
                {profile?.profileData?.website?.yearsInBusiness && <span>In business: {profile.profileData.website.yearsInBusiness}</span>}
              </div>
            )}

            <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
              <input
                type="text"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder={profile?.website || "yourcompany.com"}
                style={{ flex: 1, minWidth: 200 }}
              />
              <button onClick={extractFromWebsite} disabled={extracting} className="btn btn-primary">
                {extracting ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />}
                {extracting ? "Building profile..." : "Refresh from website"}
              </button>
            </div>
            {profile?.enrichedAt && <p className="card-meta" style={{ marginTop: 8 }}>Last updated {new Date(profile.enrichedAt).toLocaleString()}</p>}
          </div>

          {/* My Trades Section */}
          <div className="card">
            <h2 style={{ marginBottom: 8 }}>My Trades</h2>
            <p className="card-meta" style={{ marginBottom: 14 }}>
              Pick the trades you bid. This controls which projects you see and which assets, takeoffs, and selections show up in each project&apos;s scope.
            </p>
            <TradeSelector selectedTradeIds={tradeIds} onTradesChange={setTradeIds} />
            <button
              onClick={saveTrades}
              disabled={savingTrades}
              className="btn btn-primary"
              style={{ marginTop: 16 }}
            >
              {savingTrades && <Loader2 size={16} className="animate-spin" />}
              {savingTrades ? "Saving..." : "Save Trades"}
            </button>
          </div>

          <CslbCard />

          {/* Contact Information Form */}
          <div className="card">
            <h2 style={{ marginBottom: 14 }}>Contact Information</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <label style={labelStyle}>Contact Name</label>
                  <input
                    type="text"
                    value={formData.contactName}
                    onChange={(e) =>
                      setFormData({ ...formData, contactName: e.target.value })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label style={labelStyle}>Phone</label>
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full"
                  />
                </div>
              </div>

              <div>
                <label style={labelStyle}>Website</label>
                <input
                  type="url"
                  value={formData.website}
                  onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                  placeholder="https://yourcompany.com"
                  className="w-full"
                />
              </div>

              <div>
                <label style={labelStyle}>Address</label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="w-full"
                />
              </div>
            </div>
          </div>

          {/* Credentials Section */}
          <div className="card">
            <h2 style={{ marginBottom: 14 }}>Credentials &amp; Documents</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <label style={labelStyle}>License Number</label>
                  <input
                    type="text"
                    value={formData.licenseNumber}
                    onChange={(e) =>
                      setFormData({ ...formData, licenseNumber: e.target.value })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label style={labelStyle}>License Expiry</label>
                  <input
                    type="date"
                    value={formData.licenseExpiry}
                    onChange={(e) =>
                      setFormData({ ...formData, licenseExpiry: e.target.value })
                    }
                    className="w-full"
                  />
                </div>
              </div>

              <div>
                <label style={labelStyle}>Upload License Document (PDF/Image)</label>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  onChange={(e) =>
                    handleUpload("licenseDocument", e.target.files?.[0] || null)
                  }
                  className="w-full"
                />
                {profile?.licenseDocument && (
                  <p className="card-meta" style={{ marginTop: 4 }}>
                    <a href={getAccessibleBlobUrl(profile.licenseDocument)} target="_blank" rel="noreferrer">View current file</a>
                  </p>
                )}
              </div>

              <div>
                <label style={labelStyle}>Insurance Expiry</label>
                <input
                  type="date"
                  value={formData.insuranceExpiry}
                  onChange={(e) =>
                    setFormData({ ...formData, insuranceExpiry: e.target.value })
                  }
                  className="w-full"
                />
              </div>

              <div>
                <label style={labelStyle}>Certificate of Insurance (PDF/image) – required before you can bid</label>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  onChange={(e) =>
                    handleUpload("insuranceDocument", e.target.files?.[0] || null)
                  }
                  className="w-full"
                />
                {profile?.insuranceDocument && (
                  <p className="card-meta" style={{ marginTop: 4 }}>
                    <a href={getAccessibleBlobUrl(profile.insuranceDocument)} target="_blank" rel="noreferrer">View current file</a>
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Save Button */}
          <button
            onClick={saveProfile}
            disabled={saving}
            className="btn btn-primary"
            style={{ width: "100%", padding: "12px 16px" }}
          >
            {saving && <Loader2 size={18} className="animate-spin" />}
            {saving ? "Saving..." : "Save Profile"}
          </button>
        </div>
      )}
    </PortalShell>
  );
}
