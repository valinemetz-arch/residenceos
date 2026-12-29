"use client";

import { Suspense, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { PortalShell } from "@/app/components/portal/PortalShell";
import { PortalHeader } from "@/app/components/portal/PortalHeader";
import { useContractorAuth } from "@/app/components/portal/useContractorAuth";
import Mailbox from "@/app/components/Mailbox";

export default function ContractorMessagesPage() {
  const { loading: authLoading, contractor, tradeNames } = useContractorAuth();
  const [houseId, setHouseId] = useState<string | null>(null);
  const [houseName, setHouseName] = useState("Nemetz Residence");

  useEffect(() => {
    if (authLoading || !contractor) return;
    fetch("/api/projects/house").then((r) => r.json()).then((d) => {
      if (d.success) { setHouseId(d.data.id); setHouseName(d.data.name); }
    });
  }, [authLoading, contractor]);

  if (authLoading || !contractor) return <div className="flex items-center justify-center min-h-screen"><Loader2 className="h-8 w-8 animate-spin" /></div>;

  return (
    <PortalShell role="contractor" identityName={contractor.companyName} trade={tradeNames.join(", ")}>
      <PortalHeader projectName={houseName} pageTitle="Messages" />
      {houseId ? (
        <Suspense fallback={null}><Mailbox projectId={houseId} viewer="contractor" myId={contractor.id} /></Suspense>
      ) : (
        <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>
      )}
    </PortalShell>
  );
}
