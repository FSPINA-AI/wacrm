"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { LeadView } from "@/components/leads/lead-view";

export default function LeadPage() {
  const { id } = useParams<{ id: string }>();
  // A new key reloads everything after the full editor saves.
  const [version, setVersion] = useState(0);
  return <LeadView key={`${id}-${version}`} id={id} onReload={() => setVersion((v) => v + 1)} />;
}
