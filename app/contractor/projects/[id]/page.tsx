"use client";

import { useParams } from "next/navigation";
import BidWorkspace from "@/app/components/contractor/BidWorkspace";

export default function ProjectDetailsPage() {
  const params = useParams();
  return <BidWorkspace projectId={params.id as string} />;
}
