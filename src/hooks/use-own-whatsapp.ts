"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";

/**
 * The agent's own WhatsApp, for messages the API cannot deliver: no number
 * connected, or a customer who has not written in the last 24 hours.
 * `send` opens the chat with the text typed in; the agent presses send there.
 */
export function useOwnWhatsApp(phone: string | null | undefined) {
  const { accountId } = useAuth();
  // Null until known, so a connected account never flashes as disconnected.
  const [connected, setConnected] = useState<boolean | null>(null);

  useEffect(() => {
    if (!accountId) return;
    let stale = false;
    void createClient()
      .from("whatsapp_config")
      .select("status")
      .eq("account_id", accountId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) console.error("[own-whatsapp]", error);
        else if (!stale) setConnected(data?.status === "connected");
      });
    return () => {
      stale = true;
    };
  }, [accountId]);

  const digits = phone?.replace(/\D/g, "");
  return {
    disconnected: connected === false,
    send: digits
      ? (text: string) =>
          void window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, "_blank", "noopener")
      : undefined,
  };
}
