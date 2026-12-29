export const dynamic = "force-dynamic";

import { Suspense } from "react";
import { getOrCreateHouseProject } from "@/lib/houseProject";
import { PortalHeader } from "@/app/components/portal/PortalHeader";
import Mailbox from "@/app/components/Mailbox";

export default async function MessagesPage() {
  const house = await getOrCreateHouseProject();
  return (
    <div className="classical">
      <PortalHeader projectName={house.name} pageTitle="Messages" phase={house.phase} />
      <Suspense fallback={null}>
        <Mailbox projectId={house.id} viewer="owner" />
      </Suspense>
    </div>
  );
}
