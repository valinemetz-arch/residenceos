export const dynamic = "force-dynamic";

import { Suspense } from "react";
import { getOrCreateHouseProject } from "@/lib/houseProject";
import { PortalHeader } from "@/app/components/portal/PortalHeader";
import OwnerMessages from "@/app/components/OwnerMessages";

export default async function MessagesPage() {
  const house = await getOrCreateHouseProject();
  return (
    <div className="classical" style={{ display: "flex", flexDirection: "column", minHeight: "calc(100vh - 76px)" }}>
      <PortalHeader projectName={house.name} pageTitle="Messages" phase={house.phase} />
      <div style={{ flex: 1, minHeight: 0 }}>
        <Suspense fallback={null}>
          <OwnerMessages projectId={house.id} />
        </Suspense>
      </div>
    </div>
  );
}
